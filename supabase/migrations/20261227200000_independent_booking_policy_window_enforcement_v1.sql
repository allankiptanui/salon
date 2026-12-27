-- Enforce provider-configured minimum notice and advance-booking windows
-- in the shared Marketplace slot engine. Booking holds delegate to this core,
-- so the policy applies at the database boundary rather than only in the UI.
-- Existing defaults match the public booking-options contract: 2 hours / 60 days.
begin;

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
  v_minimum_notice_hours integer := 2;
  v_advance_booking_days integer := 60;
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

  select
    coalesce((
      select bp.minimum_notice_hours
      from public.professional_booking_policies bp
      where bp.professional_profile_id = p_professional_profile_id
    ), 2),
    coalesce((
      select bp.advance_booking_days
      from public.professional_booking_policies bp
      where bp.professional_profile_id = p_professional_profile_id
    ), 60)
  into v_minimum_notice_hours, v_advance_booking_days;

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
  where c.candidate_start >= now() + make_interval(hours => v_minimum_notice_hours)
    and c.candidate_start <= now() + make_interval(days => v_advance_booking_days)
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
$function$;

do $verification$
declare
  v_definition text;
begin
  select pg_get_functiondef(p.oid) into v_definition
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'private'
    and p.proname = 'compute_independent_booking_slots_core'
    and pg_get_function_identity_arguments(p.oid) =
      'p_professional_profile_id uuid, p_independent_service_id uuid, p_date date, p_allow_public_discovery boolean';

  if v_definition is null
     or position('professional_booking_policies' in v_definition) = 0
     or position('minimum_notice_hours' in v_definition) = 0
     or position('advance_booking_days' in v_definition) = 0
     or position('make_interval(hours' in v_definition) = 0
     or position('make_interval(days' in v_definition) = 0
     or position('owner_profile.suspended_at' in v_definition) = 0
     or position('owner_profile.deleted_at' in v_definition) = 0 then
    raise exception 'marketplace_booking_policy_window_guard_missing';
  end if;
end;
$verification$;

comment on function private.compute_independent_booking_slots_core(uuid, uuid, date, boolean) is
  'Shared Marketplace slot engine enforcing active provider owner, service eligibility, availability conflicts, configured minimum notice and maximum advance-booking window.';

commit;
