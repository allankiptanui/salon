begin;

-- Notify assigned branch managers, because they are the only authorised
-- reviewers for early-start requests.
create or replace function public.submit_staff_early_start_for_salon(
  p_actor uuid, p_salon uuid, p_branch uuid, p_reason text
) returns uuid
language plpgsql security definer
set search_path = ''
as $function$
declare
  v_start time;
  v_scheduled_start timestamptz;
  v_id uuid;
begin
  if not exists (
    select 1
      from public.salon_memberships m
      join public.profiles p on p.id=m.user_id
     where m.salon_id=p_salon and m.user_id=p_actor
       and m.active and m.role='staff'
       and p.suspended_at is null and p.deleted_at is null
  ) then raise exception 'forbidden'; end if;
  if length(trim(coalesce(p_reason,'')))<8 then raise exception 'invalid_reason'; end if;
  if not exists (
    select 1 from public.staff_profiles
     where salon_id=p_salon and user_id=p_actor
       and branch_id=p_branch and active
  ) then raise exception 'staff_branch_mismatch'; end if;

  select h.start_time into v_start
    from public.staff_hours h
   where h.salon_id=p_salon and h.staff_id=p_actor
     and h.branch_id=p_branch
     and h.weekday=extract(dow from (now() at time zone 'Africa/Nairobi'))::integer
   order by h.start_time
   limit 1;
  if v_start is null then raise exception 'scheduled_hours_missing'; end if;

  v_scheduled_start :=
    ((now() at time zone 'Africa/Nairobi')::date + v_start)
    at time zone 'Africa/Nairobi';
  if now()>=v_scheduled_start then raise exception 'early_start_window_closed'; end if;

  if not exists (
    select 1
      from public.salon_branch_assignments a
      join public.salon_memberships m
        on m.salon_id=a.salon_id and m.user_id=a.user_id
      join public.profiles p on p.id=a.user_id
     where a.salon_id=p_salon and a.branch_id=p_branch
       and a.active and m.active and m.role='manager'
       and p.suspended_at is null and p.deleted_at is null
  ) then raise exception 'manager_unavailable'; end if;

  if exists (
    select 1 from public.staff_time_entries
     where salon_id=p_salon and staff_id=p_actor and clock_out_at is null
  ) then raise exception 'shift_already_open'; end if;

  insert into public.staff_early_start_requests(
    salon_id,branch_id,staff_id,scheduled_start_at,reason
  ) values(p_salon,p_branch,p_actor,v_scheduled_start,trim(p_reason))
  returning id into v_id;

  insert into public.notifications(user_id,salon_id,title,body)
  select distinct a.user_id,p_salon,'Early-start approval requested',
    'A stylist has requested permission to begin work before their scheduled shift. Review the request and record a reason for your decision.'
    from public.salon_branch_assignments a
    join public.salon_memberships m
      on m.salon_id=a.salon_id and m.user_id=a.user_id
    join public.profiles p on p.id=a.user_id
   where a.salon_id=p_salon and a.branch_id=p_branch
     and a.active and m.active and m.role='manager'
     and p.suspended_at is null and p.deleted_at is null
     and a.user_id<>p_actor;

  insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id,meta)
  values(p_actor,p_salon,'workforce.early_start_requested',
    'staff_early_start_request',v_id::text,
    jsonb_build_object('branch_id',p_branch,'scheduled_start_at',v_scheduled_start));
  return v_id;
end;
$function$;

revoke all on function public.submit_staff_early_start_for_salon(uuid,uuid,uuid,text)
  from public, anon, authenticated;
grant execute on function public.submit_staff_early_start_for_salon(uuid,uuid,uuid,text)
  to service_role;

-- Early starts are manager-authorised only. Approval records the real clock-in
-- immediately, so the attendance ledger and service-start gate share one source
-- of truth. The approval itself is immutable audit evidence for the exception.
create or replace function public.review_staff_early_start_for_salon(
  p_actor uuid, p_salon uuid, p_request uuid, p_decision text, p_note text default null
) returns text
language plpgsql security definer
set search_path = ''
as $function$
declare
  v_request public.staff_early_start_requests%rowtype;
  v_entry uuid;
begin
  if p_decision not in ('approved','rejected') then
    raise exception 'invalid_decision';
  end if;
  if length(trim(coalesce(p_note,''))) < 8 then
    raise exception 'review_note_required';
  end if;

  select * into v_request
    from public.staff_early_start_requests
   where id=p_request and salon_id=p_salon
   for update;
  if not found then raise exception 'not_found'; end if;
  if v_request.status <> 'pending' then raise exception 'invalid_transition'; end if;
  if p_actor=v_request.staff_id then raise exception 'self_review_forbidden'; end if;

  if not exists (
    select 1
      from public.salon_memberships m
      join public.profiles p on p.id=m.user_id
      join public.salon_branch_assignments a
        on a.salon_id=m.salon_id and a.user_id=m.user_id and a.active
     where m.salon_id=p_salon and m.user_id=p_actor
       and m.active and m.role='manager'
       and p.suspended_at is null and p.deleted_at is null
       and a.branch_id=v_request.branch_id
  ) then
    raise exception 'forbidden';
  end if;

  -- Lock the stylist's profile row to serialize approvals against concurrent
  -- attendance creation; then verify the active staff/branch authority.
  perform 1
    from public.staff_profiles sp
    join public.profiles p on p.id=sp.user_id
    join public.salon_memberships m
      on m.salon_id=sp.salon_id and m.user_id=sp.user_id
    join public.salon_branches b
      on b.id=v_request.branch_id and b.salon_id=v_request.salon_id
   where sp.salon_id=v_request.salon_id
     and sp.user_id=v_request.staff_id
     and sp.branch_id=v_request.branch_id and sp.active
     and p.suspended_at is null and p.deleted_at is null
     and m.active and m.role='staff' and b.active
   for update of sp, p, m, b;
  if not found then raise exception 'staff_branch_mismatch'; end if;

  if exists (
    select 1 from public.staff_time_entries e
     where e.salon_id=v_request.salon_id
       and e.staff_id=v_request.staff_id
       and e.clock_out_at is null
  ) then
    raise exception 'shift_already_open';
  end if;

  if p_decision='approved' then
    if now() >= v_request.scheduled_start_at then
      raise exception 'early_start_window_closed';
    end if;

    insert into public.staff_time_entries(
      salon_id, branch_id, staff_id, clock_in_at, recorded_by
    ) values (
      v_request.salon_id, v_request.branch_id, v_request.staff_id, now(), p_actor
    ) returning id into v_entry;

    update public.staff_early_start_requests
       set status='approved',
           reviewed_by=p_actor,
           reviewed_at=now(),
           review_note=trim(p_note),
           early_started_at=now(),
           transitioned_at=now(),
           actual_minutes=null,
           time_entry_id=v_entry
     where id=p_request;
  else
    update public.staff_early_start_requests
       set status='rejected',
           reviewed_by=p_actor,
           reviewed_at=now(),
           review_note=trim(p_note),
           actual_minutes=0
     where id=p_request;
  end if;

  insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id,meta)
  values(p_actor,p_salon,'workforce.early_start_reviewed',
    'staff_early_start_request',p_request::text,
    jsonb_build_object(
      'branch_id',v_request.branch_id,
      'staff_id',v_request.staff_id,
      'decision',p_decision,
      'review_note',trim(p_note),
      'scheduled_start_at',v_request.scheduled_start_at,
      'time_entry_id',v_entry,
      'clock_in_at',case when p_decision='approved' then now() else null end
    ));

  insert into public.notifications(user_id,salon_id,title,body)
  values(v_request.staff_id,p_salon,'Early-start request '||p_decision,
    case when p_decision='approved'
      then 'Your manager approved the early start. Your attendance clock-in has been recorded; you may begin services subject to the normal booking checks.'
      else 'Your manager rejected the early-start request. Do not begin work before your scheduled shift.'
    end);
  return p_decision;
end;
$function$;

revoke all on function public.review_staff_early_start_for_salon(uuid,uuid,uuid,text,text)
  from public, anon, authenticated;
grant execute on function public.review_staff_early_start_for_salon(uuid,uuid,uuid,text,text)
  to service_role;

-- Keep the existing appointment transition contract and its role/payment/audit
-- behaviour. The database, not the browser/API, is the final attendance gate.
create or replace function public.set_appointment_status_for_salon(
  p_actor uuid,p_salon uuid,p_id uuid,p_status text
) returns void
language plpgsql security definer
set search_path = ''
as $function$
declare
  a public.appointments%rowtype;
  m_role text;
  is_customer boolean;
  v_entry public.staff_time_entries%rowtype;
  v_scheduled_start time;
  v_scheduled_start_at timestamptz;
begin
  select role into m_role
    from public.salon_memberships
   where salon_id=p_salon and user_id=p_actor and active;

  select exists(
    select 1 from public.salon_customers
     where salon_id=p_salon and customer_id=p_actor and active
  ) into is_customer;

  if not exists(
    select 1 from public.profiles
     where id=p_actor and suspended_at is null and deleted_at is null
  ) then raise exception 'forbidden'; end if;

  select * into a from public.appointments
   where id=p_id and salon_id=p_salon
   for update;
  if not found then raise exception 'not_found'; end if;

  if is_customer and m_role is null then
    if a.customer_id<>p_actor or p_status<>'cancelled' then raise exception 'forbidden'; end if;
    if a.status not in ('pending','confirmed') then raise exception 'invalid_transition'; end if;
    if a.starts_at<now()+make_interval(hours=>public.setting_int_for_salon(p_salon,'cancel_hours',2)) then
      raise exception 'too_late_to_cancel';
    end if;
  elsif m_role='staff' then
    if a.staff_id<>p_actor then raise exception 'forbidden'; end if;
    if not ((a.status='pending' and p_status in ('confirmed','cancelled'))
      or (a.status='confirmed' and p_status in ('arrived','cancelled','no_show'))
      or (a.status='arrived' and p_status='waiting')
      or (a.status='waiting' and p_status='in_service')
      or (a.status='in_service' and p_status='completed')) then raise exception 'invalid_transition'; end if;
  elsif m_role='manager' then
    if not exists(
      select 1 from public.salon_branch_assignments
       where salon_id=p_salon and user_id=p_actor and branch_id=a.branch_id and active
    ) then raise exception 'forbidden'; end if;
    if not ((a.status='pending' and p_status in ('confirmed','cancelled'))
      or (a.status='confirmed' and p_status in ('arrived','cancelled','no_show'))
      or (a.status='arrived' and p_status in ('waiting','cancelled'))
      or (a.status='waiting' and p_status in ('in_service','cancelled'))
      or (a.status='in_service' and p_status='completed')) then raise exception 'invalid_transition'; end if;
  elsif coalesce(m_role,'') in ('owner','admin') then
    if not ((a.status='pending' and p_status in ('confirmed','cancelled'))
      or (a.status='confirmed' and p_status in ('arrived','cancelled','no_show'))
      or (a.status='arrived' and p_status in ('waiting','cancelled'))
      or (a.status='waiting' and p_status in ('in_service','cancelled'))
      or (a.status='in_service' and p_status='completed')) then raise exception 'invalid_transition'; end if;
  else
    raise exception 'forbidden';
  end if;

  if p_status='in_service' then
    if not exists (
      select 1
        from public.profiles p
        join public.salon_memberships m
          on m.salon_id=p_salon and m.user_id=p.id and m.active and m.role='staff'
        join public.staff_profiles sp
          on sp.salon_id=p_salon and sp.user_id=p.id and sp.active
        join public.salon_branches b
          on b.id=a.branch_id and b.salon_id=p_salon and b.active
       where p.id=a.staff_id and p.suspended_at is null and p.deleted_at is null
         and sp.branch_id=a.branch_id
    ) then raise exception 'stylist_not_active'; end if;

    -- Attendance must belong to the assigned stylist and the appointment branch.
    select * into v_entry
      from public.staff_time_entries e
     where e.salon_id=p_salon
       and e.staff_id=a.staff_id
       and e.branch_id=a.branch_id
       and e.clock_out_at is null
     order by e.clock_in_at desc
     limit 1
     for update;
    if not found then raise exception 'stylist_not_clocked_in'; end if;

    if v_entry.break_started_at is not null or exists(
      select 1 from public.staff_time_breaks br
       where br.time_entry_id=v_entry.id and br.ended_at is null
    ) then raise exception 'stylist_on_break'; end if;

    select sh.start_time into v_scheduled_start
      from public.staff_hours sh
     where sh.salon_id=p_salon and sh.staff_id=a.staff_id
       and sh.branch_id=a.branch_id
       and sh.weekday=extract(dow from (now() at time zone 'Africa/Nairobi'))::integer
     order by sh.start_time
     limit 1;

    if v_scheduled_start is null then raise exception 'stylist_schedule_missing'; end if;
    v_scheduled_start_at :=
      ((now() at time zone 'Africa/Nairobi')::date + v_scheduled_start)
      at time zone 'Africa/Nairobi';

    if now() < v_scheduled_start_at then
      if not exists(
        select 1
          from public.staff_early_start_requests r
         where r.salon_id=p_salon
           and r.branch_id=a.branch_id
           and r.staff_id=a.staff_id
           and r.status='approved'
           and r.time_entry_id=v_entry.id
           and r.reviewed_by is not null
           and r.review_note is not null
           and length(trim(r.review_note))>=8
           and r.early_started_at is not null
           and r.early_started_at<=now()
           and r.scheduled_start_at=v_scheduled_start_at
      ) then raise exception 'scheduled_start_not_reached'; end if;
    end if;
    if v_entry.clock_in_at>now() then raise exception 'stylist_not_clocked_in'; end if;
  end if;

  if p_status='confirmed' and a.payment_status='unpaid' then raise exception 'deposit_required'; end if;
  if p_status='no_show' and a.starts_at>now() then raise exception 'too_early'; end if;
  if p_status='completed' then
    if a.status<>'in_service' or a.service_started_at is null then raise exception 'invalid_transition'; end if;
    if a.payment_status<>'paid' then raise exception 'full_payment_required'; end if;
  end if;

  update public.appointments set status=p_status,
    arrived_at=case when p_status='arrived' then coalesce(arrived_at,now()) else arrived_at end,
    service_started_at=case when p_status='in_service' then coalesce(service_started_at,now()) else service_started_at end,
    service_ended_at=case when p_status='completed' then coalesce(service_ended_at,now()) else service_ended_at end,
    updated_at=now()
  where id=p_id and salon_id=p_salon;

  insert into public.notifications(user_id,salon_id,title,body)
  values(a.customer_id,p_salon,'Appointment '||replace(p_status,'_',' '),
    'Your appointment status is now '||replace(p_status,'_',' ')||'.');

  insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id,meta)
  values(p_actor,p_salon,'appointment.'||p_status,'appointment',p_id::text,
    jsonb_build_object('from',a.status,'to',p_status,'branch_id',a.branch_id,
      'staff_id',a.staff_id,
      'service_started_at',case when p_status='in_service' then coalesce(a.service_started_at,now()) else a.service_started_at end,
      'service_ended_at',case when p_status='completed' then coalesce(a.service_ended_at,now()) else a.service_ended_at end));
end;
$function$;

revoke all on function public.set_appointment_status_for_salon(uuid,uuid,uuid,text)
  from public,anon,authenticated;
grant execute on function public.set_appointment_status_for_salon(uuid,uuid,uuid,text)
  to service_role;

commit;
