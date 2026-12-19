
create table private.independent_booking_destinations (
  id uuid primary key default gen_random_uuid(),
  independent_appointment_id uuid not null unique references public.independent_appointments(id) on delete cascade,
  customer_id uuid not null references public.profiles(id) on delete restrict,
  provider_account_id uuid not null references public.provider_accounts(id) on delete restrict,
  region_id uuid not null references public.geo_regions(id) on delete restrict,
  address_text text not null check (length(btrim(address_text)) between 5 and 500),
  latitude numeric(10,7) not null check (latitude between -90 and 90),
  longitude numeric(10,7) not null check (longitude between -180 and 180),
  access_instructions text check (access_instructions is null or length(access_instructions)<=500),
  created_at timestamptz not null default now()
);

revoke all on table private.independent_booking_destinations from public, anon, authenticated;

alter table public.independent_services
  add column delivery_modes text[] not null default array['studio']::text[];
alter table public.independent_services
  add constraint independent_services_delivery_modes_check
  check (
    cardinality(delivery_modes) between 1 and 2
    and delivery_modes <@ array['studio','mobile']::text[]
  );

alter table public.independent_appointments
  add column delivery_mode text not null default 'studio',
  add column customer_destination_id uuid,
  add column travel_fee_minor_snapshot bigint not null default 0,
  add column location_label_snapshot text,
  add constraint independent_appointments_delivery_mode_check
    check (delivery_mode in ('studio','mobile')),
  add constraint independent_appointments_travel_fee_nonnegative
    check (travel_fee_minor_snapshot >= 0),
  add constraint independent_appointments_destination_mode_check
    check (
      (delivery_mode='studio' and customer_destination_id is null)
      or (delivery_mode='mobile' and customer_destination_id is not null and provider_location_id is null)
    );

alter table public.independent_appointments
  add constraint independent_appointments_customer_destination_fk
  foreign key (customer_destination_id)
  references private.independent_booking_destinations(id)
  on delete restrict;

create or replace function private.confirm_independent_booking_v2(
  p_hold_id uuid,
  p_notes text,
  p_delivery_mode text,
  p_provider_location_id uuid,
  p_destination_region_id uuid,
  p_destination_address text,
  p_destination_latitude numeric,
  p_destination_longitude numeric,
  p_access_instructions text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_customer uuid := (select auth.uid());
  v_hold public.independent_appointment_slot_holds%rowtype;
  v_service public.independent_services%rowtype;
  v_appointment_id uuid;
  v_destination_id uuid;
  v_base_price bigint;
  v_travel_fee bigint := 0;
  v_travel_currency text;
  v_location_label text;
  v_destination_geog extensions.geography;
begin
  if v_customer is null then raise exception 'authentication_required'; end if;
  if p_notes is not null and length(p_notes)>1000 then raise exception 'notes_too_long'; end if;
  if p_delivery_mode not in ('studio','mobile') then raise exception 'invalid_delivery_mode'; end if;

  select * into v_hold
  from public.independent_appointment_slot_holds
  where id=p_hold_id
  for update;
  if not found or v_hold.customer_id<>v_customer then raise exception 'slot_hold_not_found'; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_hold.professional_profile_id::text,0));

  if v_hold.status='claimed' then
    select id into v_appointment_id
    from public.independent_appointments
    where customer_id=v_customer and idempotency_key=v_hold.idempotency_key;
    if v_appointment_id is not null then return v_appointment_id; end if;
  end if;
  if v_hold.status<>'held' or v_hold.expires_at<=now() then
    update public.independent_appointment_slot_holds set status='expired',updated_at=now()
    where id=v_hold.id and status='held';
    raise exception 'slot_hold_expired';
  end if;

  select * into v_service
  from public.independent_services
  where id=v_hold.independent_service_id
    and provider_account_id=v_hold.provider_account_id
    and professional_profile_id=v_hold.professional_profile_id
    and active and publication_status='published';
  if not found then raise exception 'service_unavailable'; end if;

  if not exists (
    select 1 from public.professional_profiles p
    join public.provider_accounts a on a.id=p.provider_account_id
    where p.id=v_hold.professional_profile_id
      and p.provider_account_id=v_hold.provider_account_id
      and p.publication_status='published'
      and a.status='active'
  ) then raise exception 'professional_unavailable'; end if;

  if not (p_delivery_mode = any(v_service.delivery_modes)) then
    raise exception 'delivery_mode_unavailable';
  end if;

  if p_delivery_mode='studio' then
    if p_provider_location_id is null
      or p_destination_region_id is not null
      or p_destination_address is not null
      or p_destination_latitude is not null
      or p_destination_longitude is not null
    then raise exception 'studio_location_required'; end if;

    select l.label into v_location_label
    from public.provider_locations l
    where l.id=p_provider_location_id
      and l.provider_account_id=v_hold.provider_account_id
      and l.active
      and l.location_type in ('independent_studio','meeting_point');
    if not found then raise exception 'provider_location_unavailable'; end if;

  else
    if p_provider_location_id is not null
      or p_destination_region_id is null
      or p_destination_address is null
      or p_destination_latitude is null
      or p_destination_longitude is null
    then raise exception 'mobile_destination_required'; end if;
    if length(btrim(p_destination_address)) not between 5 and 500
      or (p_access_instructions is not null and length(p_access_instructions)>500)
    then raise exception 'invalid_destination_details'; end if;
    if not exists (select 1 from public.geo_regions r where r.id=p_destination_region_id and r.active)
    then raise exception 'destination_region_unavailable'; end if;

    v_destination_geog := extensions.ST_SetSRID(
      extensions.ST_MakePoint(p_destination_longitude,p_destination_latitude),4326
    )::extensions.geography;

    select psa.travel_fee_minor, psa.currency_code
      into v_travel_fee, v_travel_currency
    from public.provider_service_areas psa
    where psa.provider_account_id=v_hold.provider_account_id
      and psa.active
      and (
        (psa.area_type='region' and psa.region_id=p_destination_region_id)
        or (
          psa.area_type='radius'
          and exists (
            select 1 from public.provider_locations origin
            where origin.id=psa.origin_location_id
              and origin.provider_account_id=psa.provider_account_id
              and origin.active
              and origin.geog is not null
              and extensions.ST_DWithin(origin.geog,v_destination_geog,psa.radius_meters)
          )
        )
      )
    order by case when psa.area_type='region' then 0 else 1 end,
      psa.radius_meters nulls last
    limit 1;

    if not found then raise exception 'destination_outside_service_area'; end if;
    if v_travel_currency is not null and v_travel_currency<>v_service.currency_code::text then
      raise exception 'travel_fee_currency_mismatch';
    end if;
    v_travel_fee := coalesce(v_travel_fee,0);
  end if;

  if exists (
    select 1 from public.independent_appointments a
    where a.professional_profile_id=v_hold.professional_profile_id
      and a.status in ('pending','confirmed','in_service')
      and tstzrange(a.busy_starts_at,a.busy_ends_at,'[)') &&
          tstzrange(v_hold.busy_starts_at,v_hold.busy_ends_at,'[)')
  ) then raise exception 'slot_unavailable'; end if;

  v_base_price:=coalesce(v_service.promotional_price_minor,v_service.price_minor);
  insert into public.independent_appointments(
    provider_account_id,professional_profile_id,independent_service_id,customer_id,
    provider_location_id,starts_at,ends_at,buffer_before_snapshot,buffer_after_snapshot,
    duration_minutes_snapshot,service_name_snapshot,price_minor,currency_code,
    status,idempotency_key,notes,delivery_mode,travel_fee_minor_snapshot,location_label_snapshot
  ) values (
    v_hold.provider_account_id,v_hold.professional_profile_id,v_hold.independent_service_id,v_customer,
    p_provider_location_id,v_hold.starts_at,v_hold.ends_at,
    v_hold.buffer_before_snapshot,v_hold.buffer_after_snapshot,
    v_hold.duration_minutes_snapshot,v_service.name,v_base_price,v_service.currency_code,
    'pending',v_hold.idempotency_key,nullif(btrim(p_notes),''),
    p_delivery_mode,v_travel_fee,v_location_label
  ) returning id into v_appointment_id;

  if p_delivery_mode='mobile' then
    insert into private.independent_booking_destinations(
      independent_appointment_id,customer_id,provider_account_id,region_id,
      address_text,latitude,longitude,access_instructions
    ) values (
      v_appointment_id,v_customer,v_hold.provider_account_id,p_destination_region_id,
      btrim(p_destination_address),p_destination_latitude,p_destination_longitude,
      nullif(btrim(p_access_instructions),'')
    ) returning id into v_destination_id;

    update public.independent_appointments
    set customer_destination_id=v_destination_id
    where id=v_appointment_id;
  end if;

  update public.independent_appointment_slot_holds
  set status='claimed',updated_at=now()
  where id=v_hold.id and status='held';

  insert into public.independent_appointment_events(
    independent_appointment_id,provider_account_id,professional_profile_id,
    actor_id,event_type,to_status,metadata
  ) values (
    v_appointment_id,v_hold.provider_account_id,v_hold.professional_profile_id,
    v_customer,'booking.created','pending',
    jsonb_build_object(
      'slot_hold_id',v_hold.id,
      'delivery_mode',p_delivery_mode,
      'provider_location_id',p_provider_location_id,
      'travel_fee_minor_snapshot',v_travel_fee
    )
  );
  return v_appointment_id;
exception
  when exclusion_violation then raise exception 'slot_unavailable';
end;
$function$;

revoke all on function private.confirm_independent_booking_v2(uuid,text,text,uuid,uuid,text,numeric,numeric,text) from public,anon,authenticated;
grant execute on function private.confirm_independent_booking_v2(uuid,text,text,uuid,uuid,text,numeric,numeric,text) to authenticated;

create function public.confirm_independent_booking_v2(
  p_hold_id uuid,
  p_notes text default null,
  p_delivery_mode text default 'studio',
  p_provider_location_id uuid default null,
  p_destination_region_id uuid default null,
  p_destination_address text default null,
  p_destination_latitude numeric default null,
  p_destination_longitude numeric default null,
  p_access_instructions text default null
)
returns uuid
language sql
security invoker
set search_path = ''
as $function$
  select private.confirm_independent_booking_v2(
    p_hold_id,p_notes,p_delivery_mode,p_provider_location_id,
    p_destination_region_id,p_destination_address,
    p_destination_latitude,p_destination_longitude,p_access_instructions
  );
$function$;
revoke all on function public.confirm_independent_booking_v2(uuid,text,text,uuid,uuid,text,numeric,numeric,text) from public;
grant execute on function public.confirm_independent_booking_v2(uuid,text,text,uuid,uuid,text,numeric,numeric,text) to authenticated;

create or replace function private.get_independent_booking_destination(p_appointment_id uuid)
returns table (
  address_text text,
  region_name text,
  latitude numeric,
  longitude numeric,
  access_instructions text
)
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_uid uuid := (select auth.uid());
  v_appointment public.independent_appointments%rowtype;
begin
  if v_uid is null then raise exception 'authentication_required'; end if;
  select * into v_appointment
  from public.independent_appointments a
  where a.id=p_appointment_id
  for share;
  if not found then raise exception 'appointment_not_found'; end if;

  if v_appointment.customer_id<>v_uid
     and not public.provider_account_has_access(v_appointment.provider_account_id)
  then raise exception 'not_authorized'; end if;

  if v_appointment.status not in ('pending','confirmed','in_service','completed')
  then raise exception 'destination_not_available'; end if;

  return query
  select d.address_text,r.name,d.latitude,d.longitude,d.access_instructions
  from private.independent_booking_destinations d
  join public.geo_regions r on r.id=d.region_id
  where d.id=v_appointment.customer_destination_id
    and d.independent_appointment_id=p_appointment_id;
end;
$function$;

revoke all on function private.get_independent_booking_destination(uuid) from public,anon,authenticated;
grant execute on function private.get_independent_booking_destination(uuid) to authenticated;

create function public.get_independent_booking_destination(p_appointment_id uuid)
returns table(address_text text,region_name text,latitude numeric,longitude numeric,access_instructions text)
language sql
stable
security invoker
set search_path = ''
as $function$
  select * from private.get_independent_booking_destination(p_appointment_id);
$function$;
revoke all on function public.get_independent_booking_destination(uuid) from public;
grant execute on function public.get_independent_booking_destination(uuid) to authenticated;

comment on table private.independent_booking_destinations is
'Private customer destination details for mobile independent bookings. Access only through authorization-checking RPC.';
