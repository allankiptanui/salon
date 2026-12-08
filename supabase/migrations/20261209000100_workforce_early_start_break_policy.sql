-- Workforce early-start authorisation and planned break durations.
-- This migration is committed to the feature branch only; it is NOT applied to Supabase.
begin;

alter table public.staff_time_breaks
  add column if not exists planned_minutes smallint,
  add column if not exists expected_end_at timestamptz,
  add column if not exists overrun_minutes integer not null default 0,
  add column if not exists overrun_flagged_at timestamptz;

update public.staff_time_breaks
   set planned_minutes = 20,
       expected_end_at = started_at + interval '20 minutes'
 where planned_minutes is null;

alter table public.staff_time_breaks
  alter column planned_minutes set default 20,
  alter column planned_minutes set not null,
  add constraint staff_time_breaks_planned_minutes_check
    check (planned_minutes in (20, 40)),
  add constraint staff_time_breaks_overrun_minutes_check
    check (overrun_minutes >= 0);

create table if not exists public.staff_early_start_requests (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  branch_id uuid not null references public.salon_branches(id),
  staff_id uuid not null references public.profiles(id),
  scheduled_start_at timestamptz not null,
  requested_at timestamptz not null default now(),
  status text not null default 'pending'
    check (status in ('pending','approved','rejected','transitioned','needs_review')),
  reason text not null,
  reviewed_by uuid references public.profiles(id),
  reviewed_at timestamptz,
  review_note text,
  early_started_at timestamptz,
  transitioned_at timestamptz,
  actual_minutes integer,
  time_entry_id uuid references public.staff_time_entries(id),
  created_at timestamptz not null default now(),
  constraint staff_early_start_reason_check check (length(trim(reason)) >= 8),
  constraint staff_early_start_actual_minutes_check check (actual_minutes is null or actual_minutes >= 0),
  constraint staff_early_start_review_check check (
    (status = 'pending' and reviewed_by is null and reviewed_at is null)
    or status <> 'pending'
  )
);

create index if not exists staff_early_start_branch_pending_idx
  on public.staff_early_start_requests(salon_id, branch_id, requested_at desc)
  where status = 'pending';
create index if not exists staff_early_start_due_idx
  on public.staff_early_start_requests(scheduled_start_at)
  where status = 'approved' and transitioned_at is null;
create unique index if not exists staff_early_start_one_active_per_staff_start
  on public.staff_early_start_requests(salon_id, staff_id, scheduled_start_at)
  where status in ('pending','approved','needs_review','transitioned');

alter table public.staff_early_start_requests enable row level security;
revoke all on public.staff_early_start_requests from anon, authenticated;
revoke all on public.staff_time_breaks from anon, authenticated;

create or replace function public.submit_staff_early_start_for_salon(
  p_actor uuid, p_salon uuid, p_branch uuid, p_reason text
) returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  v_start time;
  v_scheduled_start timestamptz;
  v_id uuid;
begin
  if not exists (
    select 1 from public.salon_memberships
     where salon_id = p_salon and user_id = p_actor and active and role = 'staff'
  ) then raise exception 'forbidden'; end if;
  if length(trim(coalesce(p_reason,''))) < 8 then raise exception 'invalid_reason'; end if;
  if not exists (
    select 1 from public.staff_profiles
     where salon_id = p_salon and user_id = p_actor and branch_id = p_branch and active
  ) then raise exception 'staff_branch_mismatch'; end if;

  select h.start_time into v_start
    from public.staff_hours h
   where h.salon_id = p_salon and h.staff_id = p_actor
     and h.branch_id = p_branch
     and h.weekday = extract(dow from (now() at time zone 'Africa/Nairobi'))::integer
   limit 1;
  if v_start is null then raise exception 'scheduled_hours_missing'; end if;

  v_scheduled_start := ((now() at time zone 'Africa/Nairobi')::date + v_start)
    at time zone 'Africa/Nairobi';
  if now() >= v_scheduled_start then raise exception 'early_start_window_closed'; end if;
  if exists (
    select 1 from public.staff_time_entries
     where salon_id = p_salon and staff_id = p_actor and clock_out_at is null
  ) then raise exception 'shift_already_open'; end if;

  insert into public.staff_early_start_requests(
    salon_id, branch_id, staff_id, scheduled_start_at, reason
  ) values (p_salon, p_branch, p_actor, v_scheduled_start, trim(p_reason))
  returning id into v_id;

  insert into public.notifications(user_id, salon_id, title, body)
  select distinct a.user_id, p_salon, 'Early-start approval requested',
    'A stylist has requested permission to begin work before their scheduled shift.'
    from public.salon_branch_assignments a
    join public.salon_memberships m
      on m.salon_id = a.salon_id and m.user_id = a.user_id
   where a.salon_id = p_salon and a.branch_id = p_branch
     and a.active and m.active and m.role = 'receptionist'
     and a.user_id <> p_actor;

  insert into public.audit_logs(actor_id, salon_id, action, entity, entity_id, meta)
  values (p_actor, p_salon, 'workforce.early_start_requested',
    'staff_early_start_request', v_id::text,
    jsonb_build_object('branch_id', p_branch, 'scheduled_start_at', v_scheduled_start));
  return v_id;
end;
$$;

create or replace function public.review_staff_early_start_for_salon(
  p_actor uuid, p_salon uuid, p_request uuid, p_decision text, p_note text default null
) returns text
language plpgsql security definer set search_path = public
as $$
declare
  v_request public.staff_early_start_requests%rowtype;
  v_role text;
  v_status text;
begin
  if p_decision not in ('approved','rejected') then raise exception 'invalid_decision'; end if;
  if p_decision = 'rejected' and length(trim(coalesce(p_note,''))) < 8 then
    raise exception 'review_note_required';
  end if;

  select role into v_role from public.salon_memberships
   where salon_id = p_salon and user_id = p_actor and active;
  if coalesce(v_role,'') <> 'receptionist' then raise exception 'forbidden'; end if;

  select * into v_request from public.staff_early_start_requests
   where id = p_request and salon_id = p_salon for update;
  if not found then raise exception 'not_found'; end if;
  if v_request.status <> 'pending' then raise exception 'invalid_transition'; end if;
  if not exists (
    select 1 from public.salon_branch_assignments
     where salon_id = p_salon and user_id = p_actor
       and branch_id = v_request.branch_id and active
  ) then raise exception 'forbidden'; end if;
  if p_decision = 'approved' and now() >= v_request.scheduled_start_at then
    raise exception 'early_start_window_closed';
  end if;

  v_status := p_decision;
  update public.staff_early_start_requests
     set status = v_status,
         reviewed_by = p_actor,
         reviewed_at = now(),
         review_note = nullif(trim(coalesce(p_note,'')),''),
         early_started_at = case when p_decision = 'approved' then now() else null end,
         actual_minutes = case when p_decision = 'rejected' then 0 else null end
   where id = p_request;

  insert into public.audit_logs(actor_id, salon_id, action, entity, entity_id, meta)
  values (p_actor, p_salon, 'workforce.early_start_reviewed',
    'staff_early_start_request', p_request::text,
    jsonb_build_object('branch_id', v_request.branch_id, 'staff_id', v_request.staff_id,
      'decision', p_decision, 'scheduled_start_at', v_request.scheduled_start_at));

  insert into public.notifications(user_id, salon_id, title, body)
  values (v_request.staff_id, p_salon, 'Early-start request ' || p_decision,
    case when p_decision = 'approved'
      then 'Your early start is authorised. Your overtime timer has started.'
      else 'Your early-start request was declined. Do not begin work before your scheduled shift.'
    end);
  return v_status;
end;
$$;

create or replace function public.transition_approved_staff_early_starts()
returns integer
language plpgsql security definer set search_path = public
as $$
declare
  v_request public.staff_early_start_requests%rowtype;
  v_entry uuid;
  v_count integer := 0;
begin
  for v_request in
    select * from public.staff_early_start_requests
     where status = 'approved' and transitioned_at is null
       and scheduled_start_at <= now()
     order by scheduled_start_at
     for update skip locked
  loop
    if exists (
      select 1 from public.staff_time_entries
       where salon_id = v_request.salon_id and staff_id = v_request.staff_id
         and clock_out_at is null
    ) then
      update public.staff_early_start_requests
         set status = 'needs_review', actual_minutes = greatest(0,
           floor(extract(epoch from (scheduled_start_at - early_started_at))/60)::integer)
       where id = v_request.id;
      insert into public.notifications(user_id, salon_id, title, body)
      values (v_request.staff_id, v_request.salon_id, 'Early-start transition needs review',
        'Your scheduled shift could not be opened automatically because another shift is already open. Reception must review your attendance.');
      continue;
    end if;

    insert into public.staff_time_entries(
      salon_id, branch_id, staff_id, clock_in_at, recorded_by
    ) values (
      v_request.salon_id, v_request.branch_id, v_request.staff_id,
      v_request.scheduled_start_at, v_request.staff_id
    ) returning id into v_entry;

    update public.staff_early_start_requests
       set status = 'transitioned',
           transitioned_at = now(),
           actual_minutes = greatest(0,
             floor(extract(epoch from (scheduled_start_at - early_started_at))/60)::integer),
           time_entry_id = v_entry
     where id = v_request.id;

    insert into public.audit_logs(actor_id, salon_id, action, entity, entity_id, meta)
    values (v_request.staff_id, v_request.salon_id, 'workforce.early_start_transitioned',
      'staff_early_start_request', v_request.id::text,
      jsonb_build_object('branch_id', v_request.branch_id, 'time_entry_id', v_entry,
        'early_started_at', v_request.early_started_at,
        'scheduled_start_at', v_request.scheduled_start_at,
        'early_overtime_minutes', greatest(0,
          floor(extract(epoch from (v_request.scheduled_start_at - v_request.early_started_at))/60)::integer)));
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

create or replace function public.auto_clock_out_scheduled_staff_shifts()
returns integer
language plpgsql security definer set search_path = public
as $$
declare
  v_entry record;
  v_scheduled_end timestamptz;
  v_break_started timestamptz;
  v_break_planned integer;
  v_break_minutes integer;
  v_break_overrun integer;
  v_closed integer := 0;
begin
  for v_entry in
    select e.id,e.salon_id,e.branch_id,e.staff_id,e.clock_in_at,e.break_started_at,e.break_minutes,h.end_time
      from public.staff_time_entries e
      join lateral (
        select sh.end_time from public.staff_hours sh
         where sh.salon_id=e.salon_id and sh.staff_id=e.staff_id and sh.branch_id=e.branch_id
           and sh.weekday=extract(dow from (e.clock_in_at at time zone 'Africa/Nairobi'))::integer
         order by sh.end_time limit 1
      ) h on true
     where e.clock_out_at is null
     order by e.clock_in_at
     for update of e
  loop
    v_scheduled_end := ((v_entry.clock_in_at at time zone 'Africa/Nairobi')::date + v_entry.end_time)
      at time zone 'Africa/Nairobi';
    if v_scheduled_end <= now() and v_scheduled_end > v_entry.clock_in_at then
      v_break_started := null;
      v_break_planned := null;
      update public.staff_time_breaks
         set ended_at = v_scheduled_end,
             overrun_minutes = greatest(0,
               floor(extract(epoch from (v_scheduled_end - started_at))/60)::integer - planned_minutes),
             overrun_flagged_at = case
               when floor(extract(epoch from (v_scheduled_end - started_at))/60)::integer > planned_minutes
               then v_scheduled_end else null end
       where time_entry_id = v_entry.id and ended_at is null
      returning started_at, planned_minutes into v_break_started, v_break_planned;

      if v_break_started is null then v_break_started := v_entry.break_started_at; end if;
      v_break_minutes := case when v_break_started is null then 0
        else greatest(0,floor(extract(epoch from (v_scheduled_end-v_break_started))/60)::integer) end;
      v_break_overrun := case when v_break_planned is null then 0
        else greatest(0,v_break_minutes-v_break_planned) end;

      update public.staff_time_entries
         set clock_out_at=v_scheduled_end, break_minutes=break_minutes+v_break_minutes, break_started_at=null
       where id=v_entry.id and clock_out_at is null;

      if v_break_overrun > 0 then
        insert into public.notifications(user_id,salon_id,title,body)
        select distinct a.user_id,v_entry.salon_id,'Break overrun flagged',
          'A break remained open when the scheduled shift ended. The recorded overrun requires review.'
          from public.salon_branch_assignments a
          join public.salon_memberships m on m.salon_id=a.salon_id and m.user_id=a.user_id
         where a.salon_id=v_entry.salon_id and a.branch_id=v_entry.branch_id
           and a.active and m.active and m.role in ('receptionist','manager')
           and a.user_id<>v_entry.staff_id;
      end if;

      insert into public.notifications(user_id,salon_id,title,body)
      values(v_entry.staff_id,v_entry.salon_id,'Scheduled shift completed',
        'Your shift was automatically closed at the branch manager’s scheduled end time. Submit an overtime request from Workforce if additional work is required.');

      insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id,meta)
      values(v_entry.staff_id,v_entry.salon_id,'workforce.scheduled_clock_out','staff_time_entry',v_entry.id::text,
        jsonb_build_object('branch_id',v_entry.branch_id,'scheduled_end_at',v_scheduled_end,
          'automatic',true,'break_overrun_minutes',v_break_overrun));
      v_closed := v_closed + 1;
    end if;
  end loop;
  return v_closed;
end;
$$;

-- Schedule the automatic early-start-to-regular-shift transition.
select cron.schedule('lilland-early-start-transition','* * * * *','select public.transition_approved_staff_early_starts();');

-- Keep the six-argument RPC contract for existing callers. The seven-argument
-- implementation records the stylist's selected break duration.
create or replace function public.record_workforce_time_for_salon(
  p_actor uuid, p_salon uuid, p_staff uuid, p_branch uuid, p_action text,
  p_reason text, p_break_minutes integer
) returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  v_role text;
  v_id uuid;
  v_entry public.staff_time_entries%rowtype;
  v_break public.staff_time_breaks%rowtype;
  v_break_count integer;
  v_planned_total integer;
  v_break_duration integer;
  v_scheduled_start time;
  v_scheduled_start_at timestamptz;
  v_early_request public.staff_early_start_requests%rowtype;
begin
  select role into v_role from public.salon_memberships
   where salon_id = p_salon and user_id = p_actor and active;
  if not found or p_actor <> p_staff then raise exception 'forbidden'; end if;
  if v_role not in ('staff','receptionist','manager','admin','owner') then raise exception 'forbidden'; end if;
  if not exists(select 1 from public.salon_branches where id = p_branch and salon_id = p_salon and active) then
    raise exception 'staff_branch_mismatch';
  end if;

  if v_role = 'staff' then
    if not exists(select 1 from public.staff_profiles where salon_id=p_salon and user_id=p_staff and branch_id=p_branch and active) then
      raise exception 'staff_branch_mismatch';
    end if;
  elsif v_role in ('manager','receptionist') then
    if not exists(select 1 from public.salon_branch_assignments where salon_id=p_salon and user_id=p_staff and branch_id=p_branch and active) then
      raise exception 'staff_branch_mismatch';
    end if;
  end if;

  if p_action = 'clock_in' then
    select start_time into v_scheduled_start from public.staff_hours
     where salon_id=p_salon and staff_id=p_staff and branch_id=p_branch
       and weekday=extract(dow from (now() at time zone 'Africa/Nairobi'))::integer
     limit 1;
    if v_scheduled_start is not null then
      v_scheduled_start_at := ((now() at time zone 'Africa/Nairobi')::date + v_scheduled_start) at time zone 'Africa/Nairobi';
      if now() < v_scheduled_start_at then raise exception 'early_start_authorization_required'; end if;
    end if;
    if exists(select 1 from public.staff_time_entries where salon_id=p_salon and staff_id=p_staff and clock_out_at is null) then
      raise exception 'shift_already_open';
    end if;
    select * into v_early_request from public.staff_early_start_requests
     where salon_id=p_salon and branch_id=p_branch and staff_id=p_staff
       and status='approved' and transitioned_at is null and scheduled_start_at<=now()
     order by scheduled_start_at desc limit 1 for update;
    insert into public.staff_time_entries(salon_id,branch_id,staff_id,clock_in_at,recorded_by)
    values(p_salon,p_branch,p_staff,coalesce(v_early_request.scheduled_start_at,now()),p_actor)
    returning id into v_id;
    if v_early_request.id is not null then
      update public.staff_early_start_requests
         set status='transitioned',transitioned_at=now(),
             actual_minutes=greatest(0,floor(extract(epoch from (scheduled_start_at-early_started_at))/60)::integer),
             time_entry_id=v_id
       where id=v_early_request.id;
      insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id,meta)
      values(p_actor,p_salon,'workforce.early_start_transitioned','staff_early_start_request',v_early_request.id::text,
        jsonb_build_object('branch_id',p_branch,'time_entry_id',v_id,'scheduled_start_at',v_early_request.scheduled_start_at,
          'early_overtime_minutes',greatest(0,floor(extract(epoch from (v_early_request.scheduled_start_at-v_early_request.early_started_at))/60)::integer),
          'transitioned_by_clock_in',true));
    end if;

  elsif p_action = 'clock_out' then
    select * into v_entry from public.staff_time_entries
     where salon_id=p_salon and staff_id=p_staff and clock_out_at is null for update;
    if not found then raise exception 'no_open_shift'; end if;
    if v_entry.break_started_at is not null or exists(select 1 from public.staff_time_breaks where time_entry_id=v_entry.id and ended_at is null) then
      raise exception 'break_still_open';
    end if;
    update public.staff_time_entries set clock_out_at=now() where id=v_entry.id returning * into v_entry;
    v_id:=v_entry.id;

  elsif p_action = 'break_start' then
    if p_break_minutes not in (20,40) then raise exception 'invalid_break_duration'; end if;
    select * into v_entry from public.staff_time_entries
     where salon_id=p_salon and staff_id=p_staff and clock_out_at is null for update;
    if not found then raise exception 'no_open_shift'; end if;
    if v_entry.break_started_at is not null then raise exception 'break_already_open'; end if;
    select count(*), coalesce(sum(planned_minutes),0)
      into v_break_count, v_planned_total
      from public.staff_time_breaks where time_entry_id=v_entry.id;
    if v_break_count >= 2 or v_planned_total + p_break_minutes > 40 then raise exception 'break_allowance_exhausted'; end if;

    update public.staff_time_entries set break_started_at=now() where id=v_entry.id;
    insert into public.staff_time_breaks(
      salon_id,branch_id,staff_id,time_entry_id,started_at,started_by,planned_minutes,expected_end_at
    ) values (
      p_salon,p_branch,p_staff,v_entry.id,now(),p_actor,p_break_minutes,now()+make_interval(mins=>p_break_minutes)
    );
    v_id:=v_entry.id;

  elsif p_action = 'break_end' then
    select * into v_entry from public.staff_time_entries
     where salon_id=p_salon and staff_id=p_staff and clock_out_at is null for update;
    if not found or v_entry.break_started_at is null then raise exception 'no_open_break'; end if;
    select * into v_break from public.staff_time_breaks
     where time_entry_id=v_entry.id and ended_at is null for update;
    if not found then raise exception 'no_open_break'; end if;
    v_break_duration:=greatest(0,round(extract(epoch from (now()-v_break.started_at))/60)::integer);
    update public.staff_time_breaks
       set ended_at=now(), ended_by=p_actor,
           overrun_minutes=greatest(0,v_break_duration-planned_minutes),
           overrun_flagged_at=case when v_break_duration>planned_minutes then now() else null end
     where id=v_break.id;
    update public.staff_time_entries set break_minutes=break_minutes+v_break_duration,break_started_at=null
     where id=v_entry.id;
    v_id:=v_entry.id;

    if v_break_duration > v_break.planned_minutes then
      insert into public.notifications(user_id,salon_id,title,body)
      select distinct a.user_id,p_salon,'Break overrun flagged',
        'A stylist returned after the selected break duration. Review the recorded attendance.'
        from public.salon_branch_assignments a
        join public.salon_memberships m on m.salon_id=a.salon_id and m.user_id=a.user_id
       where a.salon_id=p_salon and a.branch_id=p_branch and a.active and m.active
         and m.role in ('receptionist','manager') and a.user_id<>p_staff;
    end if;
  else
    raise exception 'invalid_action';
  end if;

  insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id,meta)
  values(p_actor,p_salon,'workforce.'||p_action,'staff_time_entry',v_id::text,
    jsonb_build_object('workforce_role',v_role,'staff_id',p_staff,'branch_id',p_branch,
      'reason',p_reason,'planned_break_minutes',case when p_action='break_start' then p_break_minutes else null end));
  return v_id;
end;
$$;

create or replace function public.record_workforce_time_for_salon(
  p_actor uuid, p_salon uuid, p_staff uuid, p_branch uuid, p_action text,
  p_reason text default null
) returns uuid
language sql security definer set search_path = public
as $$
  select public.record_workforce_time_for_salon(
    p_actor,p_salon,p_staff,p_branch,p_action,p_reason,null
  );
$$;

revoke all on function public.submit_staff_early_start_for_salon(uuid,uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.submit_staff_early_start_for_salon(uuid,uuid,uuid,text) to service_role;
revoke all on function public.review_staff_early_start_for_salon(uuid,uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function public.review_staff_early_start_for_salon(uuid,uuid,uuid,text,text) to service_role;
revoke all on function public.transition_approved_staff_early_starts() from public,anon,authenticated;
grant execute on function public.transition_approved_staff_early_starts() to postgres,service_role;
revoke all on function public.record_workforce_time_for_salon(uuid,uuid,uuid,uuid,text,text,integer) from public,anon,authenticated;
grant execute on function public.record_workforce_time_for_salon(uuid,uuid,uuid,uuid,text,text,integer) to service_role;
revoke all on function public.record_workforce_time_for_salon(uuid,uuid,uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function public.record_workforce_time_for_salon(uuid,uuid,uuid,uuid,text,text) to service_role;

commit;
