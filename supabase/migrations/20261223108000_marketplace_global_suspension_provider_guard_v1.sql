-- A globally suspended independent professional must disappear from
-- public discovery, public profile/media endpoints, slot previews, and booking
-- confirmation. Salon membership and Marketplace provider records remain intact.

CREATE OR REPLACE FUNCTION private.get_independent_professional_public_profile(p_professional_profile_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with eligible as (
    select
      pp.id,
      pp.display_name,
      pp.headline,
      pp.bio,
      pp.years_experience,
      pp.languages,
      pp.specialties,
      pp.timezone,
      pp.avatar_path,
      pp.cover_path,
      pp.provider_account_id
    from public.professional_profiles pp
    join public.provider_accounts pa
      on pa.id = pp.provider_account_id
    join public.profiles owner_profile
      on owner_profile.id = pp.user_id
     and owner_profile.suspended_at is null
     and owner_profile.deleted_at is null
    where pp.id = p_professional_profile_id
      and pp.discoverable = true
      and pp.publication_status = 'published'
      and pa.provider_type = 'independent'
      and pa.status = 'active'
      and exists (
        select 1
        from public.independent_services s
        where s.professional_profile_id = pp.id
          and s.provider_account_id = pp.provider_account_id
          and s.active = true
          and s.publication_status = 'published'
      )
  )
  select jsonb_build_object(
    'professional_id', e.id,
    'display_name', e.display_name,
    'headline', e.headline,
    'bio', e.bio,
    'years_experience', e.years_experience,
    'languages', e.languages,
    'specialties', e.specialties,
    'timezone', e.timezone,
    'has_avatar', e.avatar_path is not null,
    'has_cover', e.cover_path is not null,
    'services', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'service_id', s.id,
          'name', s.name,
          'description', s.description,
          'category', s.category,
          'duration_minutes', s.duration_minutes,
          'price_minor', s.price_minor,
          'promotional_price_minor', s.promotional_price_minor,
          'currency_code', s.currency_code::text,
          'delivery_modes', s.delivery_modes
        )
        order by s.category, s.name, s.id
      )
      from public.independent_services s
      where s.professional_profile_id = e.id
        and s.provider_account_id = e.provider_account_id
        and s.active = true
        and s.publication_status = 'published'
    ), '[]'::jsonb),
    'portfolio', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'portfolio_item_id', pi.id,
          'title', pi.title,
          'description', pi.description,
          'media_kind', pi.media_kind,
          'display_order', pi.display_order
        )
        order by pi.display_order, pi.created_at, pi.id
      )
      from public.professional_portfolio_items pi
      where pi.professional_profile_id = e.id
        and pi.provider_account_id = e.provider_account_id
        and pi.visibility = 'public'
        and pi.moderation_status = 'approved'
        and pi.consent_confirmed = true
    ), '[]'::jsonb),
    'studio_locations', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'location_type', pl.location_type,
          'label', pl.label,
          'region', gr.name,
          'public_address',
            case
              when pl.exact_address_visibility = 'public'
               and pl.is_public
               and pl.location_type <> 'mobile_base'
              then pl.public_address
              else null
            end
        )
        order by pl.created_at, pl.id
      )
      from public.provider_locations pl
      left join public.geo_regions gr on gr.id = pl.region_id
      where pl.provider_account_id = e.provider_account_id
        and pl.active = true
        and pl.is_public = true
        and pl.location_type in ('independent_studio', 'meeting_point')
    ), '[]'::jsonb),
    'mobile_service_areas', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'area_type', psa.area_type,
          'region', gr.name,
          'radius_km',
            case when psa.area_type = 'radius'
              then round(psa.radius_meters::numeric / 1000, 1)
              else null
            end,
          'travel_fee_minor', psa.travel_fee_minor,
          'currency_code', psa.currency_code
        )
        order by psa.created_at, psa.id
      )
      from public.provider_service_areas psa
      left join public.geo_regions gr on gr.id = psa.region_id
      where psa.provider_account_id = e.provider_account_id
        and psa.active = true
    ), '[]'::jsonb)
  )
  from eligible e;
$function$


CREATE OR REPLACE FUNCTION public.filter_independent_marketplace_available_services(p_date date, p_service_ids uuid[])
 RETURNS TABLE(service_id uuid)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  IF p_date IS NULL THEN
    RAISE EXCEPTION 'availability_date_required';
  END IF;
  IF p_service_ids IS NULL OR cardinality(p_service_ids) > 50 THEN
    RAISE EXCEPTION 'invalid_service_id_list';
  END IF;
  IF p_date > current_date + 366 THEN
    RAISE EXCEPTION 'availability_date_too_far';
  END IF;

  RETURN QUERY
  SELECT DISTINCT s.id
  FROM unnest(p_service_ids) requested(service_id)
  JOIN public.independent_services s ON s.id = requested.service_id
  JOIN public.professional_profiles p
    ON p.id = s.professional_profile_id
   AND p.provider_account_id = s.provider_account_id
   AND p.publication_status = 'published'
   AND p.discoverable = true
  JOIN public.profiles owner_profile
    ON owner_profile.id = p.user_id
   AND owner_profile.suspended_at IS NULL
   AND owner_profile.deleted_at IS NULL
  JOIN public.provider_accounts a
    ON a.id = s.provider_account_id
   AND a.provider_type = 'independent'
   AND a.status = 'active'
  WHERE s.active
    AND s.publication_status = 'published'
    AND EXISTS (
      SELECT 1
      FROM private.compute_independent_booking_slots_core(p.id, s.id, p_date, true) slots
    )
  ORDER BY s.id;
END;
$function$


CREATE OR REPLACE FUNCTION public.preview_independent_marketplace_service_slots(p_date date, p_service_ids uuid[])
 RETURNS TABLE(service_id uuid, slots timestamp with time zone[])
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if p_date is null then raise exception 'availability_date_required'; end if;
  if p_service_ids is null or cardinality(p_service_ids)>30 then
    raise exception 'invalid_service_id_list';
  end if;
  if p_date > current_date + 366 then
    raise exception 'availability_date_too_far';
  end if;

  return query
  select s.id, preview.slots
  from (
    select distinct requested.service_id
    from unnest(p_service_ids) requested(service_id)
  ) requested
  join public.independent_services s on s.id=requested.service_id
  join public.professional_profiles p
    on p.id=s.professional_profile_id
   and p.provider_account_id=s.provider_account_id
   and p.publication_status='published'
   and p.discoverable=true
  join public.profiles owner_profile
    on owner_profile.id=p.user_id
   and owner_profile.suspended_at is null
   and owner_profile.deleted_at is null
  join public.provider_accounts a
    on a.id=s.provider_account_id
   and a.provider_type='independent'
   and a.status='active'
  cross join lateral (
    select coalesce(array_agg(c.slot order by c.slot),'{}'::timestamptz[]) as slots
    from (
      select candidate.slot
      from private.compute_independent_booking_slots_core(p.id,s.id,p_date,true) candidate
      order by candidate.slot
      limit 3
    ) c
  ) preview
  where s.active and s.publication_status='published'
    and cardinality(preview.slots)>0
  order by s.id;
end;
$function$


CREATE OR REPLACE FUNCTION private.compute_independent_booking_slots_core(p_professional_profile_id uuid, p_independent_service_id uuid, p_date date, p_allow_public_discovery boolean DEFAULT false)
 RETURNS TABLE(slot timestamp with time zone)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_provider_id uuid;
  v_timezone text;
  v_duration integer;
  v_before integer;
  v_after integer;
begin
  if not coalesce(p_allow_public_discovery,false) then
    if (select auth.uid()) is null or not exists (
      select 1 from public.profiles p
      where p.id=(select auth.uid()) and p.role='customer'
        and p.suspended_at is null and p.deleted_at is null
    ) then
      raise exception 'active_customer_account_required';
    end if;
  end if;

  select p.provider_account_id,p.timezone
  into v_provider_id,v_timezone
  from public.professional_profiles p
  join public.provider_accounts a on a.id=p.provider_account_id
    and a.status='active' and a.provider_type='independent'
  join public.profiles owner_profile on owner_profile.id=p.user_id
    and owner_profile.suspended_at is null and owner_profile.deleted_at is null
  where p.id=p_professional_profile_id
    and p.publication_status='published';
  if not found then return; end if;
  if not exists(select 1 from pg_catalog.pg_timezone_names where name=v_timezone) then
    raise exception 'professional_timezone_invalid';
  end if;

  select s.duration_minutes,s.buffer_before_minutes,s.buffer_after_minutes
  into v_duration,v_before,v_after
  from public.independent_services s
  where s.id=p_independent_service_id
    and s.professional_profile_id=p_professional_profile_id
    and s.provider_account_id=v_provider_id
    and s.active and s.publication_status='published';
  if not found then return; end if;
  if p_date < (now() at time zone v_timezone)::date then return; end if;

  return query
  with windows as (
    select (p_date+e.start_time) at time zone v_timezone as window_start,
           (p_date+e.end_time) at time zone v_timezone as window_end
    from public.professional_availability_exceptions e
    where e.professional_profile_id=p_professional_profile_id
      and e.exception_date=p_date and e.exception_type='custom_hours'
    union all
    select (p_date+r.start_time) at time zone v_timezone,
           (p_date+r.end_time) at time zone v_timezone
    from public.professional_availability_rules r
    where r.professional_profile_id=p_professional_profile_id
      and r.weekday=extract(dow from p_date)::integer and r.active
      and not exists (
        select 1 from public.professional_availability_exceptions e
        where e.professional_profile_id=p_professional_profile_id
          and e.exception_date=p_date
      )
  ),
  candidates as (
    select g as candidate_start,
           g+(v_duration*interval '1 minute') as candidate_end,
           w.window_start,w.window_end
    from windows w
    cross join lateral generate_series(
      w.window_start+(v_before*interval '1 minute'),
      w.window_end-(v_duration*interval '1 minute')-(v_after*interval '1 minute'),
      interval '30 minutes'
    ) g
  )
  select c.candidate_start
  from candidates c
  where c.candidate_start>now()
    and c.candidate_start-(v_before*interval '1 minute')>=c.window_start
    and c.candidate_end+(v_after*interval '1 minute')<=c.window_end
    and not exists (
      select 1 from public.professional_time_off t
      where t.professional_profile_id=p_professional_profile_id
        and t.status='approved'
        and tstzrange(t.starts_at,t.ends_at,'[)') &&
            tstzrange(c.candidate_start-(v_before*interval '1 minute'),
                      c.candidate_end+(v_after*interval '1 minute'),'[)')
    )
    and not exists (
      select 1 from public.independent_appointments a
      where a.professional_profile_id=p_professional_profile_id
        and a.status in ('pending','confirmed','in_service')
        and tstzrange(a.busy_starts_at,a.busy_ends_at,'[)') &&
            tstzrange(c.candidate_start-(v_before*interval '1 minute'),
                      c.candidate_end+(v_after*interval '1 minute'),'[)')
    )
    and not exists (
      select 1 from public.independent_appointment_slot_holds h
      where h.professional_profile_id=p_professional_profile_id
        and h.status='held' and h.expires_at>now()
        and tstzrange(h.busy_starts_at,h.busy_ends_at,'[)') &&
            tstzrange(c.candidate_start-(v_before*interval '1 minute'),
                      c.candidate_end+(v_after*interval '1 minute'),'[)')
    )
  order by c.candidate_start;
end;
$function$


-- Reassert the active customer and active professional checks on both legacy and
-- current confirmation implementations, preserving the previously added
-- customer-side suspension guard.
-- Ensure global suspension is enforced at Marketplace booking confirmation.
-- Existing holds must not be confirmable after the customer account is globally
-- suspended or deleted. This is a forward-only security correction.

CREATE OR REPLACE FUNCTION private.confirm_independent_booking(p_hold_id uuid, p_notes text DEFAULT NULL::text, p_provider_location_id uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 v_customer uuid := (select auth.uid());
 v_hold public.independent_appointment_slot_holds%rowtype;
 v_service public.independent_services%rowtype;
 v_appointment_id uuid;
 v_price bigint;
begin
 if v_customer is null or not exists (
   select 1 from public.profiles profile_record
   where profile_record.id = v_customer
     and profile_record.suspended_at is null
     and profile_record.deleted_at is null
 ) then raise exception 'active_customer_account_required'; end if;
 if p_notes is not null and length(p_notes)>1000 then raise exception 'notes_too_long'; end if;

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
   join public.profiles owner_profile on owner_profile.id=p.user_id
     and owner_profile.suspended_at is null and owner_profile.deleted_at is null
   where p.id=v_hold.professional_profile_id
     and p.provider_account_id=v_hold.provider_account_id
     and p.publication_status='published'
     and a.status='active'
 ) then raise exception 'professional_unavailable'; end if;

 if p_provider_location_id is not null and not exists (
   select 1 from public.provider_locations l
   where l.id=p_provider_location_id
     and l.provider_account_id=v_hold.provider_account_id
     and l.active
     and l.location_type in ('independent_studio','meeting_point')
 ) then raise exception 'provider_location_unavailable'; end if;

 if exists (
   select 1 from public.independent_appointments a
   where a.professional_profile_id=v_hold.professional_profile_id
     and a.status in ('pending','confirmed','in_service')
     and tstzrange(a.busy_starts_at,a.busy_ends_at,'[)') &&
         tstzrange(v_hold.busy_starts_at,v_hold.busy_ends_at,'[)')
 ) then raise exception 'slot_unavailable'; end if;

 v_price:=coalesce(v_service.promotional_price_minor,v_service.price_minor);
 insert into public.independent_appointments(
   provider_account_id,professional_profile_id,independent_service_id,customer_id,
   provider_location_id,starts_at,ends_at,buffer_before_snapshot,buffer_after_snapshot,
   duration_minutes_snapshot,service_name_snapshot,price_minor,currency_code,
   status,idempotency_key,notes
 )
 values(
   v_hold.provider_account_id,v_hold.professional_profile_id,v_hold.independent_service_id,v_customer,
   p_provider_location_id,v_hold.starts_at,v_hold.ends_at,
   v_hold.buffer_before_snapshot,v_hold.buffer_after_snapshot,
   v_hold.duration_minutes_snapshot,v_service.name,v_price,v_service.currency_code,
   'pending',v_hold.idempotency_key,nullif(btrim(p_notes),'')
 )
 returning id into v_appointment_id;

 update public.independent_appointment_slot_holds
 set status='claimed',updated_at=now()
 where id=v_hold.id and status='held';

 insert into public.independent_appointment_events(
   independent_appointment_id,provider_account_id,professional_profile_id,
   actor_id,event_type,to_status,metadata
 )
 values(
   v_appointment_id,v_hold.provider_account_id,v_hold.professional_profile_id,
   v_customer,'booking.created','pending',
   jsonb_build_object('slot_hold_id',v_hold.id,'provider_location_id',p_provider_location_id)
 );
 return v_appointment_id;
exception
 when exclusion_violation then raise exception 'slot_unavailable';
end;
$function$


CREATE OR REPLACE FUNCTION private.confirm_independent_booking_v2(p_hold_id uuid, p_notes text, p_delivery_mode text, p_provider_location_id uuid, p_destination_region_id uuid, p_destination_address text, p_destination_latitude numeric, p_destination_longitude numeric, p_access_instructions text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  if v_customer is null or not exists (
   select 1 from public.profiles profile_record
   where profile_record.id = v_customer
     and profile_record.suspended_at is null
     and profile_record.deleted_at is null
 ) then raise exception 'active_customer_account_required'; end if;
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
    join public.profiles owner_profile on owner_profile.id=p.user_id
      and owner_profile.suspended_at is null and owner_profile.deleted_at is null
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
$function$


