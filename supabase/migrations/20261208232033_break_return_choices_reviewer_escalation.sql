-- Choice-based break return requests and receptionist-first correction review.
begin;

alter table public.staff_break_return_requests
  add column if not exists reason_code text;

update public.staff_break_return_requests
   set reason_code = 'legacy_other'
 where reason_code is null;

alter table public.staff_break_return_requests
  alter column reason_code set not null;

alter table public.staff_break_return_requests
  drop constraint if exists staff_break_return_reason_code_check;
alter table public.staff_break_return_requests
  add constraint staff_break_return_reason_code_check
  check (reason_code in (
    'customer_waiting','walk_in_waiting','appointment_arrived',
    'queue_backlog','service_recovery','urgent_staffing_need',
    'operational_emergency','legacy_other'
  ));

alter table public.staff_break_correction_requests
  add column if not exists escalated_at timestamptz,
  add column if not exists escalated_by uuid references public.profiles(id),
  add column if not exists escalation_reason_code text;

alter table public.staff_break_correction_requests
  drop constraint if exists staff_break_correction_escalation_reason_check;
alter table public.staff_break_correction_requests
  add constraint staff_break_correction_escalation_reason_check
  check (escalation_reason_code is null or escalation_reason_code in (
    'receptionist_unavailable','evidence_requires_manager',
    'staff_dispute','exceptional_case'
  ));

create or replace function public.request_staff_break_return_choice_for_salon(
  p_actor uuid, p_salon uuid, p_break uuid, p_request_type text, p_reason_code text
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_break public.staff_time_breaks%rowtype;
  v_role text;
  v_entry_id uuid;
  v_id uuid;
  v_reason text;
begin
  if p_request_type not in ('customer','urgent') then raise exception 'invalid_request'; end if;
  v_reason := case p_reason_code
    when 'customer_waiting' then 'Customer is waiting'
    when 'walk_in_waiting' then 'Walk-in customer is waiting'
    when 'appointment_arrived' then 'A booked customer has arrived'
    when 'queue_backlog' then 'Customer queue is building up'
    when 'service_recovery' then 'Service recovery is required'
    when 'urgent_staffing_need' then 'Urgent staffing cover is required'
    when 'operational_emergency' then 'Operational emergency'
    else null
  end;
  if v_reason is null then raise exception 'invalid_request'; end if;

  select role into v_role from public.salon_memberships
   where salon_id = p_salon and user_id = p_actor and active;
  if v_role not in ('receptionist','manager') or v_role is null then raise exception 'forbidden'; end if;
  if p_request_type = 'urgent' and (v_role <> 'manager' or p_reason_code not in ('urgent_staffing_need','operational_emergency')) then
    raise exception 'urgent_manager_only';
  end if;
  if p_request_type = 'customer' and p_reason_code not in (
    'customer_waiting','walk_in_waiting','appointment_arrived','queue_backlog','service_recovery'
  ) then raise exception 'invalid_request'; end if;

  select time_entry_id into v_entry_id
    from public.staff_time_breaks
   where id = p_break and salon_id = p_salon;
  if not found then raise exception 'break_not_active'; end if;
  perform 1 from public.staff_time_entries
   where id = v_entry_id and salon_id = p_salon and clock_out_at is null
   for update;
  if not found then raise exception 'break_not_active'; end if;
  select * into v_break from public.staff_time_breaks
   where id = p_break and salon_id = p_salon and ended_at is null
   for update;
  if not found then raise exception 'break_not_active'; end if;

  if not exists (
    select 1 from public.salon_branch_assignments a
     where a.salon_id = p_salon and a.user_id = p_actor
       and a.branch_id = v_break.branch_id and a.active
  ) then raise exception 'forbidden'; end if;

  insert into public.staff_break_return_requests(
    salon_id, branch_id, staff_id, break_id, requested_by, request_type, reason, reason_code
  ) values (
    p_salon, v_break.branch_id, v_break.staff_id, v_break.id, p_actor,
    p_request_type, v_reason, p_reason_code
  ) returning id into v_id;

  insert into public.notifications(user_id, salon_id, title, body)
  values (
    v_break.staff_id, p_salon,
    case when p_request_type = 'urgent' then 'Urgent return request' else 'Customer return request' end,
    v_reason || '. Respond in Workforce. Your break will not end automatically.'
  );

  insert into public.audit_logs(actor_id, salon_id, action, entity, entity_id, meta)
  values(p_actor, p_salon, 'workforce.break_return_requested',
    'staff_break_return_request', v_id::text,
    jsonb_build_object('branch_id',v_break.branch_id,'staff_id',v_break.staff_id,
      'break_id',v_break.id,'request_type',p_request_type,'reason_code',p_reason_code));
  return v_id;
end;
$$;

create or replace function public.escalate_staff_break_correction_for_salon(
  p_actor uuid, p_salon uuid, p_request uuid, p_reason_code text
) returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_request public.staff_break_correction_requests%rowtype;
  v_role text;
begin
  if p_reason_code not in (
    'receptionist_unavailable','evidence_requires_manager','staff_dispute','exceptional_case'
  ) then raise exception 'invalid_escalation_reason'; end if;

  select role into v_role from public.salon_memberships
   where salon_id=p_salon and user_id=p_actor and active;
  if v_role <> 'receptionist' then raise exception 'receptionist_only'; end if;

  select * into v_request from public.staff_break_correction_requests
   where id=p_request and salon_id=p_salon for update;
  if not found then raise exception 'not_found'; end if;
  if v_request.status <> 'pending' then raise exception 'invalid_transition'; end if;
  if v_request.staff_id=p_actor then raise exception 'self_review_forbidden'; end if;
  if v_request.escalated_at is not null then raise exception 'already_escalated'; end if;
  if not exists (
    select 1 from public.salon_branch_assignments a
     where a.salon_id=p_salon and a.user_id=p_actor
       and a.branch_id=v_request.branch_id and a.active
  ) then raise exception 'forbidden'; end if;
  if not exists (
    select 1
      from public.salon_branch_assignments a
      join public.salon_memberships m on m.salon_id=a.salon_id and m.user_id=a.user_id
     where a.salon_id=p_salon and a.branch_id=v_request.branch_id
       and a.active and m.active and m.role='manager'
  ) then raise exception 'manager_unavailable'; end if;

  update public.staff_break_correction_requests
     set escalated_at=now(), escalated_by=p_actor, escalation_reason_code=p_reason_code
   where id=p_request;

  insert into public.notifications(user_id,salon_id,title,body)
  select distinct a.user_id,p_salon,'Break correction escalated for manager review',
    'A receptionist escalated a break correction. Review is now assigned to the branch manager.'
    from public.salon_branch_assignments a
    join public.salon_memberships m on m.salon_id=a.salon_id and m.user_id=a.user_id
   where a.salon_id=p_salon and a.branch_id=v_request.branch_id
     and a.active and m.active and m.role='manager' and a.user_id<>p_actor;

  insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id,meta)
  values(p_actor,p_salon,'workforce.break_correction_escalated',
    'staff_break_correction_request',p_request::text,
    jsonb_build_object('branch_id',v_request.branch_id,'staff_id',v_request.staff_id,
      'escalation_reason_code',p_reason_code));
  return 'escalated';
end;
$$;

create or replace function public.enforce_staff_break_correction_reviewer_order()
returns trigger
language plpgsql
security definer
set search_path=public
as $$
declare
  v_role text;
begin
  if new.status is distinct from old.status and new.status in ('approved','rejected') then
    select role into v_role from public.salon_memberships
     where salon_id=new.salon_id and user_id=new.reviewed_by and active;
    if v_role='receptionist' and new.escalated_at is not null then
      raise exception 'manager_escalation_required';
    end if;
    if v_role='manager' and new.escalated_at is null then
      raise exception 'receptionist_review_required';
    end if;
    if v_role not in ('receptionist','manager') or v_role is null then
      raise exception 'forbidden';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists staff_break_correction_reviewer_order on public.staff_break_correction_requests;
create trigger staff_break_correction_reviewer_order
before update of status on public.staff_break_correction_requests
for each row execute function public.enforce_staff_break_correction_reviewer_order();

grant execute on function public.request_staff_break_return_choice_for_salon(uuid,uuid,uuid,text,text) to service_role;
grant execute on function public.escalate_staff_break_correction_for_salon(uuid,uuid,uuid,text) to service_role;
revoke all on function public.request_staff_break_return_choice_for_salon(uuid,uuid,uuid,text,text) from public, anon, authenticated;
revoke all on function public.escalate_staff_break_correction_for_salon(uuid,uuid,uuid,text) from public, anon, authenticated;

notify pgrst, 'reload schema';
commit;
