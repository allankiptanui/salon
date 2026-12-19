-- Phase 2B sequence 2: public date-specific availability filtering.
-- Refactor the existing slot engine into one private core so booking and public
-- discovery evaluate the same windows, exceptions, time off, appointments,
-- active holds and service buffers.
create or replace function private.compute_independent_booking_slots_core(
  p_professional_profile_id uuid,
  p_independent_service_id uuid,
  p_date date,
  p_allow_public_discovery boolean default false
)
returns table(slot timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $function$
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
$function$;

-- Preserve the existing authenticated booking RPC contract; it delegates to
-- the same core with public discovery explicitly disabled.
create or replace function private.compute_independent_booking_slots(
  p_professional_profile_id uuid,
  p_independent_service_id uuid,
  p_date date
)
returns table(slot timestamptz)
language sql
stable
security definer
set search_path = ''
as $function$
  select * from private.compute_independent_booking_slots_core(
    p_professional_profile_id,p_independent_service_id,p_date,false
  );
$function$;

revoke all on function private.compute_independent_booking_slots_core(uuid,uuid,date,boolean) from public, anon, authenticated;
revoke all on function private.compute_independent_booking_slots(uuid,uuid,date) from public, anon, authenticated;
grant execute on function private.compute_independent_booking_slots(uuid,uuid,date) to authenticated;

-- Only service identifiers are returned. No schedules, appointments, customer
-- records, hold identifiers or time-off details leave the database.
create or replace function public.filter_independent_marketplace_available_services(
  p_date date,
  p_service_ids uuid[]
)
returns table(service_id uuid)
language plpgsql
stable
security definer
set search_path = ''
as $function$
begin
  if p_date is null then raise exception 'availability_date_required'; end if;
  if p_service_ids is null or cardinality(p_service_ids)>50 then
    raise exception 'invalid_service_id_list';
  end if;
  if p_date > current_date + 366 then
    raise exception 'availability_date_too_far';
  end if;

  return query
  select distinct s.id
  from unnest(p_service_ids) requested(service_id)
  join public.independent_services s on s.id=requested.service_id
  join public.professional_profiles p
    on p.id=s.professional_profile_id
   and p.provider_account_id=s.provider_account_id
   and p.publication_status='published'
  join public.provider_accounts a
    on a.id=s.provider_account_id
   and a.provider_type='independent'
   and a.status='active'
  where s.active and s.publication_status='published'
    and exists (
      select 1
      from private.compute_independent_booking_slots_core(p.id,s.id,p_date,true) slots
    )
  order by s.id;
end;
$function$;

revoke all on function public.filter_independent_marketplace_available_services(date,uuid[]) from public;
revoke all on function public.filter_independent_marketplace_available_services(date,uuid[]) from anon, authenticated;
grant execute on function public.filter_independent_marketplace_available_services(date,uuid[]) to anon, authenticated;
