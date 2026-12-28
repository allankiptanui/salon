-- Scheduled shift completion and separately tracked approved overtime.
begin;

alter table public.staff_overtime_requests
  add column if not exists overtime_started_at timestamptz,
  add column if not exists overtime_ended_at timestamptz,
  add column if not exists approved_at timestamptz;

update public.staff_overtime_requests
set overtime_started_at = coalesce(overtime_started_at, created_at),
    overtime_ended_at = case
      when overtime_ended_at is not null then overtime_ended_at
      when actual_minutes is not null then created_at + make_interval(mins => actual_minutes)
      else null
    end,
    approved_at = case when status = 'approved' then coalesce(approved_at, reviewed_at) else approved_at end;

alter table public.staff_overtime_requests
  alter column overtime_started_at set default now(),
  alter column overtime_started_at set not null,
  add constraint staff_overtime_requests_overtime_range_check
    check (overtime_ended_at is null or overtime_ended_at >= overtime_started_at);

-- Actual overtime is measured from request submission to the stylist's explicit End OVT action.
create or replace function public.reconcile_staff_overtime_actuals_for_entry(p_entry uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.staff_overtime_requests r
     set actual_minutes = case
       when r.overtime_ended_at is null then null
       else greatest(0, floor(extract(epoch from (r.overtime_ended_at - r.overtime_started_at)) / 60)::integer)
     end
   where r.time_entry_id = p_entry;
end;
$$;

create or replace function public.auto_clock_out_scheduled_staff_shifts()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_entry record;
  v_scheduled_end timestamptz;
  v_break_started timestamptz;
  v_break_minutes integer;
  v_closed integer := 0;
begin
  for v_entry in
    select e.id, e.salon_id, e.branch_id, e.staff_id, e.clock_in_at, e.break_started_at,
           e.break_minutes, h.end_time
      from public.staff_time_entries e
      join lateral (
        select sh.end_time
          from public.staff_hours sh
         where sh.salon_id = e.salon_id
           and sh.staff_id = e.staff_id
           and sh.branch_id = e.branch_id
           and sh.weekday = extract(dow from (e.clock_in_at at time zone 'Africa/Nairobi'))::integer
         order by sh.end_time
         limit 1
      ) h on true
     where e.clock_out_at is null
     order by e.clock_in_at
     for update of e
  loop
    v_scheduled_end := ((v_entry.clock_in_at at time zone 'Africa/Nairobi')::date + v_entry.end_time)
      at time zone 'Africa/Nairobi';

    if v_scheduled_end <= now() and v_scheduled_end > v_entry.clock_in_at then
      v_break_started := null;
      update public.staff_time_breaks
         set ended_at = v_scheduled_end
       where time_entry_id = v_entry.id and ended_at is null
      returning started_at into v_break_started;

      if v_break_started is null then
        v_break_started := v_entry.break_started_at;
      end if;

      v_break_minutes := case
        when v_break_started is null then 0
        else greatest(0, floor(extract(epoch from (v_scheduled_end - v_break_started)) / 60)::integer)
      end;

      update public.staff_time_entries
         set clock_out_at = v_scheduled_end,
             break_minutes = break_minutes + v_break_minutes,
             break_started_at = null
       where id = v_entry.id and clock_out_at is null;

      insert into public.notifications(user_id, salon_id, title, body)
      values (
        v_entry.staff_id, v_entry.salon_id, 'Scheduled shift completed',
        'Your shift was automatically closed at the branch manager’s scheduled end time. Submit an overtime request from Workforce if additional work is required.'
      );

      insert into public.audit_logs(actor_id, salon_id, action, entity, entity_id, meta)
      values (
        v_entry.staff_id, v_entry.salon_id, 'workforce.scheduled_clock_out',
        'staff_time_entry', v_entry.id::text,
        jsonb_build_object('branch_id', v_entry.branch_id, 'scheduled_end_at', v_scheduled_end, 'automatic', true)
      );

      v_closed := v_closed + 1;
    end if;
  end loop;

  return v_closed;
end;
$$;

revoke all on function public.auto_clock_out_scheduled_staff_shifts() from public, anon, authenticated;
grant execute on function public.auto_clock_out_scheduled_staff_shifts() to postgres, service_role;

-- Enable the database scheduler and run scheduled shift closure once per minute.
create extension if not exists pg_cron with schema pg_catalog;
select cron.schedule(
  'lilland-scheduled-shift-auto-clockout',
  '* * * * *',
  'select public.auto_clock_out_scheduled_staff_shifts();'
);

create or replace function public.submit_staff_overtime_for_salon(
  p_actor uuid,
  p_salon uuid,
  p_branch uuid,
  p_minutes integer,
  p_reason text,
  p_time_entry uuid default null
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text;
  v_entry public.staff_time_entries%rowtype;
  v_end_time time;
  v_scheduled_end timestamptz;
  v_break_started timestamptz;
  v_break_minutes integer := 0;
  v_id uuid;
begin
  select role into v_role
    from public.salon_memberships
   where salon_id = p_salon and user_id = p_actor and active;

  if coalesce(v_role, '') <> 'staff' then raise exception 'forbidden'; end if;
  if p_minutes not between 1 and 720 or length(trim(coalesce(p_reason, ''))) < 8 then
    raise exception 'invalid_request';
  end if;
  if p_time_entry is null then raise exception 'scheduled_shift_required'; end if;

  perform pg_advisory_xact_lock(hashtextextended(p_salon::text || ':' || p_actor::text || ':' || p_time_entry::text, 0));

  select * into v_entry
    from public.staff_time_entries
   where id = p_time_entry and salon_id = p_salon and staff_id = p_actor and branch_id = p_branch
   for update;
  if not found then raise exception 'invalid_time_entry'; end if;

  select end_time into v_end_time
    from public.staff_hours
   where salon_id = p_salon and staff_id = p_actor and branch_id = p_branch
     and weekday = extract(dow from (v_entry.clock_in_at at time zone 'Africa/Nairobi'))::integer
   order by end_time
   limit 1;
  if v_end_time is null then raise exception 'scheduled_hours_missing'; end if;

  v_scheduled_end := ((v_entry.clock_in_at at time zone 'Africa/Nairobi')::date + v_end_time)
    at time zone 'Africa/Nairobi';
  if now() < v_scheduled_end then raise exception 'scheduled_shift_not_ended'; end if;

  if v_entry.clock_out_at is null then
    v_break_started := null;
    update public.staff_time_breaks
       set ended_at = v_scheduled_end
     where time_entry_id = v_entry.id and ended_at is null
    returning started_at into v_break_started;
    if v_break_started is null then v_break_started := v_entry.break_started_at; end if;
    if v_break_started is not null then
      v_break_minutes := greatest(0, floor(extract(epoch from (v_scheduled_end - v_break_started)) / 60)::integer);
    end if;

    update public.staff_time_entries
       set clock_out_at = v_scheduled_end,
           break_minutes = break_minutes + v_break_minutes,
           break_started_at = null
     where id = v_entry.id and clock_out_at is null
    returning * into v_entry;
  elsif abs(extract(epoch from (v_entry.clock_out_at - v_scheduled_end))) > 120 then
    raise exception 'shift_not_closed_at_schedule';
  end if;

  if exists (
    select 1 from public.staff_overtime_requests
     where salon_id = p_salon and staff_id = p_actor and time_entry_id = p_time_entry
       and status in ('pending', 'approved', 'needs_admin_approval')
  ) then raise exception 'overtime_request_exists'; end if;

  insert into public.staff_overtime_requests(
    salon_id, branch_id, staff_id, time_entry_id, requested_minutes, reason, overtime_started_at
  )
  values(p_salon, p_branch, p_actor, p_time_entry, p_minutes, trim(p_reason), now())
  returning id into v_id;

  insert into public.notifications(user_id, salon_id, title, body)
  select distinct a.user_id, p_salon, 'Overtime approval requested',
         'A stylist submitted an overtime request for your branch. Review it in Workforce.'
    from public.salon_branch_assignments a
    join public.salon_memberships m
      on m.salon_id = a.salon_id and m.user_id = a.user_id and m.active and m.role = 'receptionist'
   where a.salon_id = p_salon and a.branch_id = p_branch and a.active and a.user_id <> p_actor;

  insert into public.audit_logs(actor_id, salon_id, action, entity, entity_id, meta)
  values(p_actor, p_salon, 'staff.overtime_requested', 'staff_overtime_request', v_id::text,
    jsonb_build_object('branch_id', p_branch, 'time_entry_id', p_time_entry, 'requested_minutes', p_minutes));

  return v_id;
end;
$$;

create or replace function public.review_staff_overtime_with_status_for_salon(
  p_actor uuid,
  p_salon uuid,
  p_request uuid,
  p_decision text,
  p_note text
) returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_request public.staff_overtime_requests%rowtype;
  v_role text;
  v_final text;
begin
  if p_decision is null or p_decision not in ('approved', 'rejected', 'needs_admin_approval') then
    raise exception 'invalid_decision';
  end if;

  select m.role into v_role
    from public.salon_memberships m
   where m.salon_id = p_salon and m.user_id = p_actor and m.active;

  if v_role not in ('receptionist', 'manager', 'admin', 'owner') or v_role is null then
    raise exception 'forbidden';
  end if;

  select * into v_request
    from public.staff_overtime_requests
   where id = p_request and salon_id = p_salon
   for update;
  if not found then raise exception 'not_found'; end if;

  if v_role in ('receptionist', 'manager') then
    if not exists (
      select 1 from public.salon_branch_assignments a
       where a.salon_id = p_salon and a.user_id = p_actor
         and a.branch_id = v_request.branch_id and a.active
    ) then raise exception 'forbidden'; end if;
    if v_request.status <> 'pending' then raise exception 'invalid_decision'; end if;
    if p_decision = 'needs_admin_approval' then raise exception 'invalid_decision'; end if;
  elsif v_request.status not in ('pending', 'needs_admin_approval') then
    raise exception 'invalid_decision';
  end if;

  v_final := p_decision;
  if v_role in ('receptionist', 'manager') and p_decision = 'approved'
     and v_request.requested_minutes > 120 then
    v_final := 'needs_admin_approval';
  elsif v_role in ('admin', 'owner') and p_decision = 'needs_admin_approval' then
    raise exception 'invalid_decision';
  end if;

  update public.staff_overtime_requests
     set status = v_final,
         reviewed_by = p_actor,
         review_note = nullif(trim(coalesce(p_note, '')), ''),
         reviewed_at = now(),
         approved_at = case when v_final = 'approved' then now() else approved_at end,
         overtime_ended_at = case when v_final = 'rejected' then coalesce(overtime_ended_at, now()) else overtime_ended_at end,
         actual_minutes = case when v_final = 'rejected' then 0 else actual_minutes end
   where id = p_request and salon_id = p_salon;

  insert into public.audit_logs(actor_id, salon_id, action, entity, entity_id, meta)
  values(p_actor, p_salon, 'staff.overtime_reviewed', 'staff_overtime_request', p_request::text,
    jsonb_build_object('branch_id', v_request.branch_id, 'staff_id', v_request.staff_id,
      'from', v_request.status, 'to', v_final, 'requested_minutes', v_request.requested_minutes));

  insert into public.notifications(user_id, salon_id, title, body)
  values(v_request.staff_id, p_salon, 'Overtime request updated',
    case when v_final = 'needs_admin_approval'
      then 'Your overtime request has been escalated for admin approval.'
      else 'Your overtime request was ' || v_final || '.'
    end);

  if v_final = 'needs_admin_approval' then
    insert into public.notifications(user_id, salon_id, title, body)
    select m.user_id, p_salon, 'Overtime requires admin approval',
      'A branch overtime request requires admin review. Review it in Workforce.'
      from public.salon_memberships m
     where m.salon_id = p_salon and m.active and m.role in ('admin', 'owner') and m.user_id <> p_actor;
  end if;

  return v_final;
end;
$$;

create or replace function public.finish_staff_overtime_for_salon(
  p_actor uuid,
  p_salon uuid,
  p_request uuid
) returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_request public.staff_overtime_requests%rowtype;
  v_role text;
  v_actual integer;
begin
  select role into v_role
    from public.salon_memberships
   where salon_id = p_salon and user_id = p_actor and active;
  if coalesce(v_role, '') <> 'staff' then raise exception 'forbidden'; end if;

  select * into v_request
    from public.staff_overtime_requests
   where id = p_request and salon_id = p_salon and staff_id = p_actor
   for update;
  if not found then raise exception 'not_found'; end if;
  if v_request.status <> 'approved' then raise exception 'overtime_not_approved'; end if;
  if v_request.overtime_ended_at is not null then raise exception 'overtime_already_ended'; end if;

  v_actual := greatest(0, floor(extract(epoch from (now() - v_request.overtime_started_at)) / 60)::integer);

  update public.staff_overtime_requests
     set overtime_ended_at = now(),
         actual_minutes = v_actual,
         status = case when v_actual > requested_minutes then 'needs_admin_approval' else 'approved' end,
         reviewed_by = case when v_actual > requested_minutes then null else reviewed_by end,
         reviewed_at = case when v_actual > requested_minutes then null else reviewed_at end,
         review_note = case when v_actual > requested_minutes
           then concat_ws(' ', nullif(review_note, ''), 'Actual overtime exceeded the requested minutes; admin review required.')
           else review_note end
   where id = p_request;

  insert into public.audit_logs(actor_id, salon_id, action, entity, entity_id, meta)
  values(p_actor, p_salon, 'staff.overtime_ended', 'staff_overtime_request', p_request::text,
    jsonb_build_object('branch_id', v_request.branch_id, 'actual_minutes', v_actual));

  if v_actual > v_request.requested_minutes then
    insert into public.notifications(user_id, salon_id, title, body)
    select m.user_id, p_salon, 'Overtime requires admin review',
      'Actual overtime exceeded the approved duration. Review the Workforce record.'
      from public.salon_memberships m
     where m.salon_id = p_salon and m.active and m.role in ('admin', 'owner');
  end if;

  return v_actual;
end;
$$;

revoke all on function public.submit_staff_overtime_for_salon(uuid,uuid,uuid,integer,text,uuid) from public, anon, authenticated;
grant execute on function public.submit_staff_overtime_for_salon(uuid,uuid,uuid,integer,text,uuid) to service_role;
revoke all on function public.review_staff_overtime_with_status_for_salon(uuid,uuid,uuid,text,text) from public, anon, authenticated;
grant execute on function public.review_staff_overtime_with_status_for_salon(uuid,uuid,uuid,text,text) to service_role;
revoke all on function public.finish_staff_overtime_for_salon(uuid,uuid,uuid) from public, anon, authenticated;
grant execute on function public.finish_staff_overtime_for_salon(uuid,uuid,uuid) to service_role;
revoke all on function public.reconcile_staff_overtime_actuals_for_entry(uuid) from public, anon, authenticated;
grant execute on function public.reconcile_staff_overtime_actuals_for_entry(uuid) to service_role;

commit;
