-- Restrict independent-provider customer disclosures until a booking is accepted.
-- Salon-employed stylists remain on the salon RBAC/booking path; this migration
-- only changes the independent-provider marketplace RPCs.
-- Independent studio bookings do not use private customer destinations.

create or replace function private.get_independent_provider_bookings(
  p_provider_account_id uuid,
  p_status text default null,
  p_from timestamptz default null,
  p_to timestamptz default null,
  p_professional_profile_id uuid default null,
  p_limit integer default 50,
  p_offset integer default 0
) returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := (select auth.uid());
  v_result jsonb;
begin
  if v_actor is null or not exists (
    select 1 from public.profiles p
    where p.id=v_actor and p.suspended_at is null and p.deleted_at is null
  ) then raise exception 'active_account_required'; end if;

  if not public.provider_account_has_access(p_provider_account_id) then
    raise exception 'forbidden';
  end if;
  if not exists (
    select 1 from public.provider_accounts pa
    where pa.id=p_provider_account_id and pa.provider_type='independent' and pa.status='active'
  ) then raise exception 'independent_provider_account_not_found'; end if;
  if p_status is not null and p_status not in ('pending','confirmed','in_service','completed','cancelled','no_show') then
    raise exception 'invalid_booking_status_filter';
  end if;
  if p_from is not null and p_to is not null and p_from >= p_to then
    raise exception 'invalid_booking_date_range';
  end if;
  if p_professional_profile_id is not null and not exists (
    select 1 from public.professional_profiles pp
    where pp.id=p_professional_profile_id and pp.provider_account_id=p_provider_account_id
  ) then raise exception 'professional_not_in_provider_account'; end if;

  select coalesce(jsonb_agg(to_jsonb(x) order by x.starts_at, x.id),'[]'::jsonb)
  into v_result
  from (
    select
      a.id, a.professional_profile_id, pp.display_name as professional_name,
      a.independent_service_id, a.service_name_snapshot, a.starts_at, a.ends_at,
      a.status, a.price_minor, a.currency_code, a.delivery_mode,
      a.location_label_snapshot, a.travel_fee_minor_snapshot,
      a.cancellation_reason, a.service_started_at, a.service_ended_at,
      a.created_at, a.updated_at,
      jsonb_build_object(
        'id',c.id,
        'full_name',case when a.status in ('confirmed','in_service')
          then c.full_name else nullif(split_part(btrim(coalesce(c.full_name,'')),' ',1),'') end
      ) as customer
    from public.independent_appointments a
    join public.professional_profiles pp
      on pp.id=a.professional_profile_id and pp.provider_account_id=a.provider_account_id
    join public.profiles c on c.id=a.customer_id
    where a.provider_account_id=p_provider_account_id
      and (p_status is null or a.status=p_status)
      and (p_from is null or a.starts_at>=p_from)
      and (p_to is null or a.starts_at<p_to)
      and (p_professional_profile_id is null or a.professional_profile_id=p_professional_profile_id)
    order by a.starts_at, a.id
    limit least(greatest(coalesce(p_limit,50),1),100)
    offset greatest(coalesce(p_offset,0),0)
  ) x;
  return v_result;
end;
$function$;

create or replace function private.get_independent_provider_booking_detail(
  p_provider_account_id uuid,
  p_appointment_id uuid
) returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := (select auth.uid());
  v_result jsonb;
  v_appointment public.independent_appointments%rowtype;
  v_contact_visible boolean;
begin
  if v_actor is null or not exists (
    select 1 from public.profiles p
    where p.id=v_actor and p.suspended_at is null and p.deleted_at is null
  ) then raise exception 'active_account_required'; end if;

  if not exists (
    select 1 from public.provider_accounts pa
    where pa.id=p_provider_account_id and pa.provider_type='independent' and pa.status='active'
  ) then raise exception 'independent_provider_account_not_found'; end if;
  if not public.provider_account_has_access(p_provider_account_id) then
    raise exception 'forbidden';
  end if;

  select * into v_appointment
  from public.independent_appointments a
  where a.id=p_appointment_id and a.provider_account_id=p_provider_account_id;
  if not found then raise exception 'appointment_not_found'; end if;

  -- Pending requests and terminal records never expose direct contact, notes,
  -- or the customer's full name. Disclosure starts only after provider acceptance.
  v_contact_visible := v_appointment.status in ('confirmed','in_service');

  select jsonb_build_object(
    'booking',jsonb_build_object(
      'id',a.id,'provider_account_id',a.provider_account_id,
      'professional_profile_id',a.professional_profile_id,'professional_name',pp.display_name,
      'service_id',a.independent_service_id,'service_name',a.service_name_snapshot,
      'starts_at',a.starts_at,'ends_at',a.ends_at,'status',a.status,
      'duration_minutes',a.duration_minutes_snapshot,'price_minor',a.price_minor,
      'currency_code',a.currency_code,
      'notes',case when v_contact_visible then a.notes else null end,
      'delivery_mode',a.delivery_mode,
      'location_label',a.location_label_snapshot,'travel_fee_minor',a.travel_fee_minor_snapshot,
      'cancellation_reason',a.cancellation_reason,'service_started_at',a.service_started_at,
      'service_ended_at',a.service_ended_at,'created_at',a.created_at,'updated_at',a.updated_at,
      'customer',jsonb_build_object(
        'id',c.id,
        'full_name',case when v_contact_visible then c.full_name
          else nullif(split_part(btrim(coalesce(c.full_name,'')),' ',1),'') end,
        'phone',case when v_contact_visible then c.phone else null end,
        'email',case when v_contact_visible then c.email else null end
      )
    ),
    'events',coalesce((
      select jsonb_agg(jsonb_build_object(
        'id',e.id,'event_type',e.event_type,'from_status',e.from_status,
        'to_status',e.to_status,'reason',e.reason,'created_at',e.created_at,
        'actor_name',actor.full_name
      ) order by e.created_at,e.id)
      from public.independent_appointment_events e
      left join public.profiles actor on actor.id=e.actor_id
      where e.independent_appointment_id=a.id
    ),'[]'::jsonb)
  ) into v_result
  from public.independent_appointments a
  join public.professional_profiles pp
    on pp.id=a.professional_profile_id and pp.provider_account_id=a.provider_account_id
  join public.profiles c on c.id=a.customer_id
  where a.id=p_appointment_id and a.provider_account_id=p_provider_account_id;

  if v_result is null then raise exception 'appointment_not_found'; end if;
  return v_result;
end;
$function$;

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
  v_profile_active boolean;
  v_is_customer boolean;
  v_is_provider boolean := false;
begin
  if v_uid is null then raise exception 'authentication_required'; end if;

  select exists (
    select 1 from public.profiles p
    where p.id=v_uid and p.suspended_at is null and p.deleted_at is null
  ), exists (
    select 1 from public.profiles p
    where p.id=v_uid and p.role='customer'
      and p.suspended_at is null and p.deleted_at is null
  )
  into v_profile_active, v_is_customer;

  if not v_profile_active then raise exception 'active_account_required'; end if;

  select * into v_appointment
  from public.independent_appointments a
  where a.id=p_appointment_id;
  if not found then raise exception 'appointment_not_found'; end if;

  if v_appointment.customer_id=v_uid then
    if not v_is_customer then raise exception 'not_authorized'; end if;
    -- Customers retain access to their own destination during the active booking.
    if v_appointment.status not in ('pending','confirmed','in_service') then
      raise exception 'destination_not_available';
    end if;
  else
    select exists (
      select 1 from public.provider_accounts pa
      where pa.id=v_appointment.provider_account_id
        and pa.provider_type='independent' and pa.status='active'
    ) and public.provider_account_has_access(v_appointment.provider_account_id)
    into v_is_provider;
    if not coalesce(v_is_provider,false) then raise exception 'not_authorized'; end if;

    -- Provider-side destination disclosure is strictly post-acceptance.
    if v_appointment.status not in ('confirmed','in_service') then
      raise exception 'destination_not_available';
    end if;
  end if;

  if v_appointment.delivery_mode<>'mobile' then
    raise exception 'destination_not_available';
  end if;

  return query
  select d.address_text,r.name,d.latitude,d.longitude,d.access_instructions
  from private.independent_booking_destinations d
  join public.geo_regions r on r.id=d.region_id
  where d.id=v_appointment.customer_destination_id
    and d.independent_appointment_id=p_appointment_id
    and d.customer_id=v_appointment.customer_id
    and d.provider_account_id=v_appointment.provider_account_id;
end;
$function$;

revoke all on function private.get_independent_provider_bookings(uuid,text,timestamptz,timestamptz,uuid,integer,integer) from public,anon,authenticated;
revoke all on function private.get_independent_provider_booking_detail(uuid,uuid) from public,anon,authenticated;
revoke all on function private.get_independent_booking_destination(uuid) from public,anon,authenticated;
grant execute on function private.get_independent_provider_bookings(uuid,text,timestamptz,timestamptz,uuid,integer,integer) to authenticated;
grant execute on function private.get_independent_provider_booking_detail(uuid,uuid) to authenticated;
grant execute on function private.get_independent_booking_destination(uuid) to authenticated;

revoke all on function public.get_independent_provider_bookings(uuid,text,timestamptz,timestamptz,uuid,integer,integer) from public,anon;
revoke all on function public.get_independent_provider_booking_detail(uuid,uuid) from public,anon;
revoke all on function public.get_independent_booking_destination(uuid) from public,anon;
grant execute on function public.get_independent_provider_bookings(uuid,text,timestamptz,timestamptz,uuid,integer,integer) to authenticated;
grant execute on function public.get_independent_provider_booking_detail(uuid,uuid) to authenticated;
grant execute on function public.get_independent_booking_destination(uuid) to authenticated;

comment on function private.get_independent_provider_booking_detail(uuid,uuid) is
'Provider booking detail with customer contact, full name and notes disclosed only after acceptance (confirmed/in_service).';
comment on function private.get_independent_booking_destination(uuid) is
'Private mobile destination: customer can read own active booking destination; provider members only after acceptance (confirmed/in_service).';
