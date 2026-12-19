
create or replace function private.resolve_independent_mobile_service_area(
  p_provider_account_id uuid,
  p_destination_region_id uuid,
  p_destination_geog extensions.geography
)
returns table(travel_fee_minor bigint,currency_code text)
language sql
stable
security definer
set search_path = ''
as $function$
  with recursive destination_ancestors as (
    select r.id,r.parent_id
    from public.geo_regions r
    where r.id=p_destination_region_id and r.active
    union all
    select parent.id,parent.parent_id
    from public.geo_regions parent
    join destination_ancestors child on child.parent_id=parent.id
    where parent.active
  )
  select psa.travel_fee_minor,psa.currency_code
  from public.provider_service_areas psa
  where psa.provider_account_id=p_provider_account_id
    and psa.active
    and (
      (psa.area_type='region' and psa.region_id in (select id from destination_ancestors))
      or (
        psa.area_type='radius'
        and exists (
          select 1
          from public.provider_locations origin
          where origin.id=psa.origin_location_id
            and origin.provider_account_id=psa.provider_account_id
            and origin.active
            and origin.geog is not null
            and extensions.ST_DWithin(origin.geog,p_destination_geog,psa.radius_meters)
        )
      )
    )
  order by case when psa.area_type='region' then 0 else 1 end,
    psa.radius_meters nulls last
  limit 1;
$function$;
revoke all on function private.resolve_independent_mobile_service_area(uuid,uuid,extensions.geography) from public,anon,authenticated;
grant execute on function private.resolve_independent_mobile_service_area(uuid,uuid,extensions.geography) to authenticated;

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

  select * into v_hold from public.independent_appointment_slot_holds where id=p_hold_id for update;
  if not found or v_hold.customer_id<>v_customer then raise exception 'slot_hold_not_found'; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_hold.professional_profile_id::text,0));

  if v_hold.status='claimed' then
    select id into v_appointment_id from public.independent_appointments
    where customer_id=v_customer and idempotency_key=v_hold.idempotency_key;
    if v_appointment_id is not null then return v_appointment_id; end if;
  end if;
  if v_hold.status<>'held' or v_hold.expires_at<=now() then
    update public.independent_appointment_slot_holds set status='expired',updated_at=now()
    where id=v_hold.id and status='held';
    raise exception 'slot_hold_expired';
  end if;

  select * into v_service from public.independent_services
  where id=v_hold.independent_service_id and provider_account_id=v_hold.provider_account_id
    and professional_profile_id=v_hold.professional_profile_id
    and active and publication_status='published';
  if not found then raise exception 'service_unavailable'; end if;
  if not exists (
    select 1 from public.professional_profiles p join public.provider_accounts a on a.id=p.provider_account_id
    where p.id=v_hold.professional_profile_id and p.provider_account_id=v_hold.provider_account_id
      and p.publication_status='published' and a.status='active'
  ) then raise exception 'professional_unavailable'; end if;
  if not (p_delivery_mode = any(v_service.delivery_modes)) then raise exception 'delivery_mode_unavailable'; end if;

  if p_delivery_mode='studio' then
    if p_provider_location_id is null or p_destination_region_id is not null
      or p_destination_address is not null or p_destination_latitude is not null
      or p_destination_longitude is not null
    then raise exception 'studio_location_required'; end if;
    select l.label into v_location_label from public.provider_locations l
    where l.id=p_provider_location_id and l.provider_account_id=v_hold.provider_account_id
      and l.active and l.location_type in ('independent_studio','meeting_point');
    if not found then raise exception 'provider_location_unavailable'; end if;
  else
    if p_provider_location_id is not null or p_destination_region_id is null
      or p_destination_address is null or p_destination_latitude is null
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
    select a.travel_fee_minor,a.currency_code into v_travel_fee,v_travel_currency
    from private.resolve_independent_mobile_service_area(
      v_hold.provider_account_id,p_destination_region_id,v_destination_geog
    ) a;
    if not found then raise exception 'destination_outside_service_area'; end if;
    if v_travel_currency is not null and v_travel_currency<>v_service.currency_code::text
    then raise exception 'travel_fee_currency_mismatch'; end if;
    v_travel_fee:=coalesce(v_travel_fee,0);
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
    duration_minutes_snapshot,service_name_snapshot,price_minor,currency_code,status,
    idempotency_key,notes,delivery_mode,travel_fee_minor_snapshot,location_label_snapshot
  ) values (
    v_hold.provider_account_id,v_hold.professional_profile_id,v_hold.independent_service_id,v_customer,
    p_provider_location_id,v_hold.starts_at,v_hold.ends_at,v_hold.buffer_before_snapshot,
    v_hold.buffer_after_snapshot,v_hold.duration_minutes_snapshot,v_service.name,v_base_price,
    v_service.currency_code,'pending',v_hold.idempotency_key,nullif(btrim(p_notes),''),
    p_delivery_mode,v_travel_fee,v_location_label
  ) returning id into v_appointment_id;

  if p_delivery_mode='mobile' then
    insert into private.independent_booking_destinations(
      independent_appointment_id,customer_id,provider_account_id,region_id,address_text,
      latitude,longitude,access_instructions
    ) values (
      v_appointment_id,v_customer,v_hold.provider_account_id,p_destination_region_id,
      btrim(p_destination_address),p_destination_latitude,p_destination_longitude,
      nullif(btrim(p_access_instructions),'')
    ) returning id into v_destination_id;
    update public.independent_appointments set customer_destination_id=v_destination_id
    where id=v_appointment_id;
  end if;

  update public.independent_appointment_slot_holds set status='claimed',updated_at=now()
  where id=v_hold.id and status='held';
  insert into public.independent_appointment_events(
    independent_appointment_id,provider_account_id,professional_profile_id,actor_id,
    event_type,to_status,metadata
  ) values (
    v_appointment_id,v_hold.provider_account_id,v_hold.professional_profile_id,
    v_customer,'booking.created','pending',
    jsonb_build_object('slot_hold_id',v_hold.id,'delivery_mode',p_delivery_mode,
      'provider_location_id',p_provider_location_id,'travel_fee_minor_snapshot',v_travel_fee)
  );
  return v_appointment_id;
exception when exclusion_violation then raise exception 'slot_unavailable';
end;
$function$;

revoke all on function private.confirm_independent_booking_v2(uuid,text,text,uuid,uuid,text,numeric,numeric,text) from public,anon,authenticated;
grant execute on function private.confirm_independent_booking_v2(uuid,text,text,uuid,uuid,text,numeric,numeric,text) to authenticated;
