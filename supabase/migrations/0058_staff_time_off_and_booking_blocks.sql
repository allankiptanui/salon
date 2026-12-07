-- 0058: staff time-off requests with appointment-safe approval and booking availability blocks.
begin;

create table if not exists public.staff_time_off_requests (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  branch_id uuid not null references public.salon_branches(id),
  staff_id uuid not null references public.staff_profiles(user_id),
  start_at timestamptz not null,
  end_at timestamptz not null,
  reason text not null check (char_length(trim(reason)) between 8 and 500),
  status text not null default 'pending'
    check (status in ('pending','approved','rejected','cancelled')),
  reviewed_by uuid references public.profiles(id),
  reviewed_at timestamptz,
  review_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint staff_time_off_valid_range check (end_at > start_at)
);

create index if not exists staff_time_off_scope_dates_idx
  on public.staff_time_off_requests(salon_id,branch_id,staff_id,start_at,end_at);
create index if not exists staff_time_off_pending_review_idx
  on public.staff_time_off_requests(salon_id,branch_id,created_at desc)
  where status='pending';

alter table public.staff_time_off_requests enable row level security;
revoke all on public.staff_time_off_requests from anon,authenticated;

create or replace function public.request_staff_time_off_for_salon(
  p_actor uuid,p_salon uuid,p_branch uuid,p_start_date date,p_end_date date,p_reason text
) returns uuid
language plpgsql security definer set search_path=public
as $$
declare
  v_role text;
  v_staff_branch uuid;
  v_start timestamptz;
  v_end timestamptz;
  v_id uuid;
begin
  select role into v_role from public.salon_memberships
   where salon_id=p_salon and user_id=p_actor and active;
  if coalesce(v_role,'')<>'staff' then raise exception 'forbidden'; end if;
  select branch_id into v_staff_branch from public.staff_profiles
   where salon_id=p_salon and user_id=p_actor and active for update;
  if not found or v_staff_branch is distinct from p_branch then raise exception 'staff_branch_mismatch'; end if;
  if p_start_date is null or p_end_date is null or p_start_date<(now() at time zone 'Africa/Nairobi')::date
     or p_end_date<p_start_date or p_end_date>p_start_date+90 then
    raise exception 'invalid_time_off_dates';
  end if;
  if p_reason is null or char_length(trim(p_reason))<8 then raise exception 'invalid_time_off_reason'; end if;

  v_start:=p_start_date::timestamp at time zone 'Africa/Nairobi';
  v_end:=(p_end_date+1)::timestamp at time zone 'Africa/Nairobi';

  if exists(select 1 from public.staff_time_off_requests r
    where r.salon_id=p_salon and r.staff_id=p_actor and r.status in ('pending','approved')
      and tstzrange(r.start_at,r.end_at,'[)') && tstzrange(v_start,v_end,'[)')) then
    raise exception 'time_off_overlap';
  end if;

  insert into public.staff_time_off_requests(salon_id,branch_id,staff_id,start_at,end_at,reason)
  values(p_salon,p_branch,p_actor,v_start,v_end,trim(p_reason)) returning id into v_id;

  insert into public.notifications(user_id,salon_id,title,body)
  select a.user_id,p_salon,'Staff time-off request','A stylist submitted a time-off request for your branch.'
    from public.salon_branch_assignments a
   where a.salon_id=p_salon and a.branch_id=p_branch and a.active and a.user_id<>p_actor;

  insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id,meta)
  values(p_actor,p_salon,'staff.time_off_requested','staff_time_off_request',v_id::text,
    jsonb_build_object('branch_id',p_branch,'start_at',v_start,'end_at',v_end));
  return v_id;
end $$;

create or replace function public.review_staff_time_off_for_salon(
  p_actor uuid,p_salon uuid,p_request uuid,p_decision text,p_note text default null
) returns uuid
language plpgsql security definer set search_path=public
as $$
declare
  v_role text;
  v_request public.staff_time_off_requests%rowtype;
  v_staff_branch uuid;
begin
  select role into v_role from public.salon_memberships
   where salon_id=p_salon and user_id=p_actor and active;
  if coalesce(v_role,'') not in ('manager','admin','owner') then raise exception 'forbidden'; end if;

  select * into v_request from public.staff_time_off_requests
   where id=p_request and salon_id=p_salon for update;
  if not found then raise exception 'not_found'; end if;
  if v_request.status<>'pending' then raise exception 'invalid_transition'; end if;

  if v_role='manager' and not exists(
    select 1 from public.salon_branch_assignments
     where salon_id=p_salon and user_id=p_actor and branch_id=v_request.branch_id and active
  ) then raise exception 'forbidden'; end if;

  if p_decision not in ('approved','rejected') then raise exception 'invalid_decision'; end if;
  if p_note is not null and char_length(p_note)>500 then raise exception 'invalid_note'; end if;

  if p_decision='approved' then
    select branch_id into v_staff_branch from public.staff_profiles
     where salon_id=p_salon and user_id=v_request.staff_id for update;
    if not found or v_staff_branch is distinct from v_request.branch_id then raise exception 'staff_branch_mismatch'; end if;

    if exists(select 1 from public.appointments a
      where a.salon_id=p_salon and a.branch_id=v_request.branch_id and a.staff_id=v_request.staff_id
        and a.status in ('pending','confirmed','arrived','waiting','in_service')
        and tstzrange(a.starts_at,a.ends_at,'[)') && tstzrange(v_request.start_at,v_request.end_at,'[)')) then
      raise exception 'appointments_conflict';
    end if;

    if exists(select 1 from public.staff_time_off_requests r
      where r.salon_id=p_salon and r.staff_id=v_request.staff_id and r.id<>v_request.id
        and r.status='approved'
        and tstzrange(r.start_at,r.end_at,'[)') && tstzrange(v_request.start_at,v_request.end_at,'[)')) then
      raise exception 'time_off_overlap';
    end if;
  end if;

  update public.staff_time_off_requests set
    status=p_decision,reviewed_by=p_actor,reviewed_at=now(),
    review_note=nullif(trim(coalesce(p_note,'')),''),
    updated_at=now()
   where id=v_request.id and salon_id=p_salon;

  insert into public.notifications(user_id,salon_id,title,body)
  values(v_request.staff_id,p_salon,'Time-off request '||p_decision,
    case when p_decision='approved' then 'Your time-off request was approved. New bookings will be blocked during the approved period.'
    else 'Your time-off request was declined. Contact your manager if you need clarification.' end);

  insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id,meta)
  values(p_actor,p_salon,'staff.time_off_'||p_decision,'staff_time_off_request',v_request.id::text,
    jsonb_build_object('staff_id',v_request.staff_id,'branch_id',v_request.branch_id,'review_note',p_note));
  return v_request.id;
end $$;

create or replace function public.get_slots_for_salon(
  p_salon uuid,p_branch uuid,p_service uuid,p_staff uuid,p_date date
) returns table(slot timestamptz)
language sql stable security definer set search_path=public
as $$
  with svc as (
    select duration_min from public.salon_services
    where id=p_service and salon_id=p_salon and active and deleted_at is null
      and (branch_id is null or branch_id=p_branch)
  ), hrs as (
    select (p_date+h.start_time) at time zone 'Africa/Nairobi' as s,
           (p_date+h.end_time) at time zone 'Africa/Nairobi' as e
    from public.staff_hours h
    join public.staff_profiles sp on sp.user_id=h.staff_id and sp.salon_id=h.salon_id and sp.active
    join public.staff_services ss on ss.salon_id=h.salon_id and ss.staff_id=h.staff_id and ss.service_id=p_service
    where h.salon_id=p_salon and h.branch_id=p_branch and h.staff_id=p_staff
      and h.weekday=extract(dow from p_date)::integer and sp.branch_id=p_branch
  ), grid as (
    select g as slot,g+make_interval(mins=>(select duration_min from svc)) as slot_end,hrs.e
    from hrs,generate_series(hrs.s,hrs.e,interval '30 minutes') g
    where exists(select 1 from svc)
  )
  select grid.slot from grid
  where grid.slot_end<=grid.e
    and grid.slot>now()+make_interval(mins=>public.setting_int_for_salon(p_salon,'lead_minutes',60))
    and not exists (
      select 1 from public.appointments a
      where a.salon_id=p_salon and a.branch_id=p_branch and a.staff_id=p_staff
        and a.status in ('pending','confirmed','arrived','waiting','in_service')
        and tstzrange(a.starts_at,a.ends_at,'[)')&&tstzrange(grid.slot,grid.slot_end,'[)')
    )
    and not exists (
      select 1 from public.staff_time_off_requests r
      where r.salon_id=p_salon and r.branch_id=p_branch and r.staff_id=p_staff
        and r.status='approved'
        and tstzrange(r.start_at,r.end_at,'[)')&&tstzrange(grid.slot,grid.slot_end,'[)')
    )
  order by grid.slot;
$$;

revoke all on function public.request_staff_time_off_for_salon(uuid,uuid,uuid,date,date,text) from public,anon,authenticated;
grant execute on function public.request_staff_time_off_for_salon(uuid,uuid,uuid,date,date,text) to service_role;
revoke all on function public.review_staff_time_off_for_salon(uuid,uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function public.review_staff_time_off_for_salon(uuid,uuid,uuid,text,text) to service_role;

commit;
