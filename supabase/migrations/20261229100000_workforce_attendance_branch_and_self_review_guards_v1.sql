-- Workforce authorization corrections: branch-bound attendance and non-self review.
-- Forward-only replacement of the current RPC bodies. No live application is performed here.
begin;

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

  elsif p_action in ('clock_out','break_start','break_end') then
    select * into v_entry from public.staff_time_entries
     where salon_id=p_salon and staff_id=p_staff and clock_out_at is null for update;
    if not found then
      if p_action='break_end' then raise exception 'no_open_break'; else raise exception 'no_open_shift'; end if;
    end if;
    if v_entry.branch_id <> p_branch then raise exception 'attendance_branch_mismatch'; end if;

    -- A break row must remain attached to the same tenant, branch and staff identity
    -- as its parent attendance entry. Reject inconsistent legacy rows before mutation.
    if exists (
      select 1 from public.staff_time_breaks b
       where b.time_entry_id=v_entry.id
         and (b.salon_id<>v_entry.salon_id
           or b.branch_id<>v_entry.branch_id
           or b.staff_id<>v_entry.staff_id)
    ) then
      raise exception 'break_entry_mismatch';
    end if;

    if p_action = 'clock_out' then
      if v_entry.break_started_at is not null or exists(select 1 from public.staff_time_breaks where time_entry_id=v_entry.id and ended_at is null) then
        raise exception 'break_still_open';
      end if;
      update public.staff_time_entries set clock_out_at=now() where id=v_entry.id returning * into v_entry;
      v_id:=v_entry.id;

    elsif p_action = 'break_start' then
      if p_break_minutes not in (20,40) then raise exception 'invalid_break_duration'; end if;
      if v_entry.break_started_at is not null then raise exception 'break_already_open'; end if;
      select count(*), coalesce(sum(planned_minutes),0)
        into v_break_count, v_planned_total
        from public.staff_time_breaks where time_entry_id=v_entry.id;
      if v_break_count >= 2 or v_planned_total + p_break_minutes > 40 then raise exception 'break_allowance_exhausted'; end if;

      update public.staff_time_entries set break_started_at=now() where id=v_entry.id;
      insert into public.staff_time_breaks(
        salon_id,branch_id,staff_id,time_entry_id,started_at,started_by,planned_minutes,expected_end_at
      ) values (
        v_entry.salon_id,v_entry.branch_id,v_entry.staff_id,v_entry.id,now(),p_actor,p_break_minutes,now()+make_interval(mins=>p_break_minutes)
      );
      v_id:=v_entry.id;

    else
      if v_entry.break_started_at is null then raise exception 'no_open_break'; end if;
      select * into v_break from public.staff_time_breaks
       where time_entry_id=v_entry.id and ended_at is null for update;
      if not found then raise exception 'no_open_break'; end if;
      if v_break.time_entry_id<>v_entry.id
        or v_break.salon_id<>v_entry.salon_id
        or v_break.branch_id<>v_entry.branch_id
        or v_break.staff_id<>v_entry.staff_id then
        raise exception 'break_entry_mismatch';
      end if;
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

create or replace function public.review_staff_break_extension_for_salon(
  p_actor uuid,p_salon uuid,p_request uuid,p_decision text,p_note text default null
) returns text
language plpgsql security definer set search_path = public
as $$
declare
  v_request public.staff_break_extension_requests%rowtype;
  v_role text;
begin
  if p_decision not in ('approved','rejected') then raise exception 'invalid_decision'; end if;
  if p_decision='rejected' and length(trim(coalesce(p_note,'')))<8 then raise exception 'review_note_required'; end if;
  select role into v_role from public.salon_memberships
   where salon_id=p_salon and user_id=p_actor and active;
  select * into v_request from public.staff_break_extension_requests
   where id=p_request and salon_id=p_salon for update;
  if not found then raise exception 'request_not_found'; end if;
  if v_request.status<>'pending' then raise exception 'invalid_transition'; end if;
  if p_actor=v_request.staff_id then raise exception 'self_review_forbidden'; end if;
  if coalesce(v_role,'')<>v_request.reviewer_role then raise exception 'wrong_reviewer_role'; end if;
  if not exists(select 1 from public.salon_branch_assignments
    where salon_id=p_salon and user_id=p_actor and branch_id=v_request.branch_id and active) then
    raise exception 'forbidden';
  end if;
  if p_decision='approved' and v_request.request_kind='extension' then
    update public.staff_time_breaks
       set planned_minutes=planned_minutes+v_request.request_minutes,
           expected_end_at=greatest(coalesce(expected_end_at,now()),now())
             + make_interval(mins=>v_request.request_minutes)
     where id=v_request.break_id and ended_at is null;
    if not found then raise exception 'break_not_active'; end if;
  end if;
  update public.staff_break_extension_requests set status=p_decision,reviewed_by=p_actor,
    reviewed_at=now(),review_note=nullif(trim(coalesce(p_note,'')),'') where id=p_request;
  insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id,meta)
  values(p_actor,p_salon,'workforce.break_extension_reviewed','staff_break_extension_request',
    p_request::text,jsonb_build_object('branch_id',v_request.branch_id,'staff_id',v_request.staff_id,
      'break_id',v_request.break_id,'decision',p_decision,'request_kind',v_request.request_kind,
      'request_minutes',v_request.request_minutes,'reviewer_role',v_request.reviewer_role));
  insert into public.notifications(user_id,salon_id,title,body)
  values(v_request.staff_id,p_salon,
    case when v_request.request_kind='emergency_exception' then 'Emergency break exception reviewed'
      else 'Break extension '||p_decision end,
    case when v_request.request_kind='emergency_exception' and p_decision='approved'
      then 'Your emergency exception was approved and recorded for audit. Actual break time above 40 minutes remains unpaid.'
      when v_request.request_kind='emergency_exception'
      then 'Your emergency exception was not approved. The recorded break duration remains unchanged.'
      when p_decision='approved' then 'Your additional break time is approved. The break timer has been extended.'
      else 'Your additional break time was declined. End your break when ready.' end);
  return p_decision;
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
  if p_actor=v_request.staff_id then raise exception 'self_review_forbidden'; end if;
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

commit;
