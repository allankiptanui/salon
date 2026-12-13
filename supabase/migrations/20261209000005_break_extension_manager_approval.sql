begin;

-- Breaks may be extended after their original 20/40-minute timer.
-- The paid allowance remains 40 actual minutes per shift; only actual excess is unpaid.
alter table public.staff_time_breaks
  drop constraint if exists staff_time_breaks_planned_minutes_check;
alter table public.staff_time_breaks
  add constraint staff_time_breaks_planned_minutes_check
  check (planned_minutes between 1 and 240);

create table if not exists public.staff_break_extension_requests (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  branch_id uuid not null references public.salon_branches(id),
  staff_id uuid not null references public.profiles(id),
  time_entry_id uuid not null references public.staff_time_entries(id) on delete cascade,
  break_id uuid not null references public.staff_time_breaks(id) on delete cascade,
  request_kind text not null check (request_kind in ('extension','emergency_exception')),
  request_minutes integer not null default 0 check (request_minutes between 0 and 240),
  reviewer_role text not null check (reviewer_role in ('receptionist','manager')),
  reason text not null,
  emergency_impossibility_reason text,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  requested_at timestamptz not null default now(),
  reviewed_by uuid references public.profiles(id),
  reviewed_at timestamptz,
  review_note text,
  constraint staff_break_extension_reason_check check (length(trim(reason)) >= 8),
  constraint staff_break_extension_emergency_reason_check check (
    (request_kind <> 'emergency_exception' and emergency_impossibility_reason is null)
    or (request_kind = 'emergency_exception' and length(trim(coalesce(emergency_impossibility_reason,''))) >= 30)
  ),
  constraint staff_break_extension_minutes_check check (
    (request_kind = 'extension' and request_minutes in (20,40))
    or (request_kind = 'emergency_exception' and request_minutes = 0)
  ),
  constraint staff_break_extension_review_fields_check check (
    (status = 'pending' and reviewed_by is null and reviewed_at is null)
    or (status <> 'pending' and reviewed_by is not null and reviewed_at is not null)
  )
);

create index if not exists staff_break_extension_review_queue_idx
  on public.staff_break_extension_requests(salon_id, branch_id, reviewer_role, requested_at)
  where status = 'pending';
create unique index if not exists staff_break_extension_one_pending_per_break
  on public.staff_break_extension_requests(break_id)
  where status = 'pending';

alter table public.staff_break_extension_requests enable row level security;
revoke all on public.staff_break_extension_requests from anon, authenticated;
grant all on public.staff_break_extension_requests to service_role;

create or replace function public.request_staff_break_extension_for_salon(
  p_actor uuid,
  p_salon uuid,
  p_break uuid,
  p_minutes integer,
  p_reason text,
  p_emergency_impossibility_reason text default null
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_break public.staff_time_breaks%rowtype;
  v_role text;
  v_total_planned integer;
  v_reviewer text;
  v_kind text;
  v_id uuid;
begin
  select role into v_role
    from public.salon_memberships
   where salon_id = p_salon and user_id = p_actor and active;
  if coalesce(v_role,'') <> 'staff' then raise exception 'forbidden'; end if;

  select * into v_break
    from public.staff_time_breaks
   where id = p_break and salon_id = p_salon and staff_id = p_actor
   for update;
  if not found then raise exception 'break_not_found'; end if;

  if length(trim(coalesce(p_reason,''))) < 8 then raise exception 'invalid_reason'; end if;

  if p_emergency_impossibility_reason is not null then
    if v_break.ended_at is null then raise exception 'emergency_exception_after_break_only'; end if;
    if length(trim(p_emergency_impossibility_reason)) < 30 then raise exception 'emergency_reason_required'; end if;
    v_kind := 'emergency_exception';
    v_reviewer := 'manager';
    p_minutes := 0;
  else
    if v_break.ended_at is not null then raise exception 'break_not_active'; end if;
    if p_minutes not in (20,40) then raise exception 'invalid_extension_minutes'; end if;
    select coalesce(sum(planned_minutes),0) into v_total_planned
      from public.staff_time_breaks where time_entry_id = v_break.time_entry_id;
    v_reviewer := case when v_total_planned + p_minutes > 60 then 'manager' else 'receptionist' end;
    v_kind := 'extension';
  end if;

  if v_role = 'staff' and not exists (
    select 1 from public.staff_profiles
     where salon_id = p_salon and user_id = p_actor
       and branch_id = v_break.branch_id and active
  ) then raise exception 'staff_branch_mismatch'; end if;

  insert into public.staff_break_extension_requests(
    salon_id, branch_id, staff_id, time_entry_id, break_id,
    request_kind, request_minutes, reviewer_role, reason, emergency_impossibility_reason
  ) values (
    p_salon, v_break.branch_id, p_actor, v_break.time_entry_id, v_break.id,
    v_kind, p_minutes, v_reviewer, trim(p_reason),
    nullif(trim(coalesce(p_emergency_impossibility_reason,'')),'')
  ) returning id into v_id;

  insert into public.notifications(user_id, salon_id, title, body)
  select distinct a.user_id, p_salon,
    case when v_kind = 'emergency_exception' then 'Emergency break exception requires manager review'
      else 'Break extension requires ' || v_reviewer || ' approval' end,
    case when v_kind = 'emergency_exception'
      then 'A stylist has submitted an after-the-fact emergency exception for a break exceeding 60 minutes.'
      else 'A stylist has requested additional break time. Review the request before the extension is taken.' end
    from public.salon_branch_assignments a
    join public.salon_memberships m on m.salon_id = a.salon_id and m.user_id = a.user_id
   where a.salon_id = p_salon and a.branch_id = v_break.branch_id
     and a.active and m.active and m.role = v_reviewer and a.user_id <> p_actor;

  insert into public.audit_logs(actor_id, salon_id, action, entity, entity_id, meta)
  values (p_actor, p_salon, 'workforce.break_extension_requested',
    'staff_break_extension_request', v_id::text,
    jsonb_build_object('branch_id',v_break.branch_id,'break_id',v_break.id,
      'time_entry_id',v_break.time_entry_id,'request_kind',v_kind,
      'request_minutes',p_minutes,'reviewer_role',v_reviewer));
  return v_id;
end;
$$;

create or replace function public.review_staff_break_extension_for_salon(
  p_actor uuid,
  p_salon uuid,
  p_request uuid,
  p_decision text,
  p_note text default null
) returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_request public.staff_break_extension_requests%rowtype;
  v_role text;
begin
  if p_decision not in ('approved','rejected') then raise exception 'invalid_decision'; end if;
  if p_decision = 'rejected' and length(trim(coalesce(p_note,''))) < 8 then
    raise exception 'review_note_required';
  end if;

  select role into v_role from public.salon_memberships
   where salon_id = p_salon and user_id = p_actor and active;
  select * into v_request from public.staff_break_extension_requests
   where id = p_request and salon_id = p_salon for update;
  if not found then raise exception 'request_not_found'; end if;
  if v_request.status <> 'pending' then raise exception 'invalid_transition'; end if;
  if v_role <> v_request.reviewer_role then raise exception 'wrong_reviewer_role'; end if;
  if not exists (
    select 1 from public.salon_branch_assignments
     where salon_id = p_salon and user_id = p_actor
       and branch_id = v_request.branch_id and active
  ) then raise exception 'forbidden'; end if;

  if p_decision = 'approved' and v_request.request_kind = 'extension' then
    update public.staff_time_breaks
       set planned_minutes = planned_minutes + v_request.request_minutes,
           expected_end_at = greatest(coalesce(expected_end_at,now()),now())
             + make_interval(mins => v_request.request_minutes)
     where id = v_request.break_id and ended_at is null;
    if not found then raise exception 'break_not_active'; end if;
  end if;

  update public.staff_break_extension_requests
     set status = p_decision, reviewed_by = p_actor, reviewed_at = now(),
         review_note = nullif(trim(coalesce(p_note,'')),'')
   where id = p_request;

  insert into public.audit_logs(actor_id, salon_id, action, entity, entity_id, meta)
  values (p_actor, p_salon, 'workforce.break_extension_reviewed',
    'staff_break_extension_request', p_request::text,
    jsonb_build_object('branch_id',v_request.branch_id,'staff_id',v_request.staff_id,
      'break_id',v_request.break_id,'decision',p_decision,
      'request_kind',v_request.request_kind,'request_minutes',v_request.request_minutes,
      'reviewer_role',v_request.reviewer_role));

  insert into public.notifications(user_id,salon_id,title,body)
  values (v_request.staff_id,p_salon,
    case when v_request.request_kind='emergency_exception' then 'Emergency break exception reviewed'
      else 'Break extension ' || p_decision end,
    case when v_request.request_kind='emergency_exception' and p_decision='approved'
      then 'Your emergency exception was approved and recorded for audit. Actual break time above 40 minutes remains unpaid.'
      when v_request.request_kind='emergency_exception'
      then 'Your emergency exception was not approved. The recorded break duration remains unchanged.'
      when p_decision='approved'
      then 'Your additional break time is approved. The break timer has been extended.'
      else 'Your additional break time was declined. End your break when ready.' end);

  return p_decision;
end;
$$;

revoke all on function public.request_staff_break_extension_for_salon(uuid,uuid,uuid,integer,text,text) from public, anon, authenticated;
revoke all on function public.review_staff_break_extension_for_salon(uuid,uuid,uuid,text,text) from public, anon, authenticated;
grant execute on function public.request_staff_break_extension_for_salon(uuid,uuid,uuid,integer,text,text) to service_role;
grant execute on function public.review_staff_break_extension_for_salon(uuid,uuid,uuid,text,text) to service_role;

commit;