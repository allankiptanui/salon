-- 0030: operational workflow, workforce records, tips, commissions and customer engagement.
begin;

alter table public.appointments
  add column if not exists deposit_waived_at timestamptz,
  add column if not exists deposit_waived_by uuid references public.profiles(id),
  add column if not exists deposit_waiver_reason text,
  add column if not exists deposit_waiver_policy text,
  add column if not exists cancellation_source text,
  add column if not exists cancellation_reason text,
  add column if not exists service_duration_min_snapshot integer;

alter table public.appointments
  drop constraint if exists appointments_cancellation_source_check;
alter table public.appointments
  add constraint appointments_cancellation_source_check
  check (cancellation_source is null or cancellation_source in ('customer','stylist','manager','admin','system'));

create table if not exists public.appointment_workflow_events (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id),
  appointment_id uuid not null references public.appointments(id),
  actor_id uuid references public.profiles(id),
  event_type text not null,
  from_status text,
  to_status text,
  reason text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists appointment_workflow_events_appointment_idx
  on public.appointment_workflow_events(salon_id, appointment_id, created_at desc);

create table if not exists public.appointment_followups (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id),
  branch_id uuid not null references public.salon_branches(id),
  appointment_id uuid not null references public.appointments(id),
  followup_type text not null check (followup_type in ('customer_cancellation','stylist_decline','manager_reactivation','admin_inquiry')),
  status text not null default 'open' check (status in ('open','awaiting_stylist','awaiting_manager','resolved','closed')),
  reason text,
  assigned_to uuid references public.profiles(id),
  created_by uuid references public.profiles(id),
  resolution text,
  resolved_by uuid references public.profiles(id),
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists appointment_followups_branch_status_idx
  on public.appointment_followups(salon_id, branch_id, status, created_at desc);

create table if not exists public.staff_service_changes (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id),
  branch_id uuid references public.salon_branches(id),
  staff_id uuid not null references public.staff_profiles(user_id),
  service_id uuid not null references public.salon_services(id),
  change_type text not null check (change_type in ('assigned','revoked')),
  reason text not null,
  changed_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now()
);
create index if not exists staff_service_changes_staff_idx
  on public.staff_service_changes(salon_id, staff_id, created_at desc);

create table if not exists public.staff_time_entries (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id),
  branch_id uuid not null references public.salon_branches(id),
  staff_id uuid not null references public.staff_profiles(user_id),
  clock_in_at timestamptz not null default now(),
  clock_out_at timestamptz,
  break_minutes integer not null default 0 check (break_minutes between 0 and 1440),
  recorded_by uuid not null references public.profiles(id),
  correction_reason text,
  approved_by uuid references public.profiles(id),
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  check (clock_out_at is null or clock_out_at > clock_in_at)
);
create unique index if not exists staff_time_entries_one_open_shift
  on public.staff_time_entries(salon_id, staff_id) where clock_out_at is null;
create index if not exists staff_time_entries_period_idx
  on public.staff_time_entries(salon_id, branch_id, clock_in_at desc);

create table if not exists public.staff_overtime_requests (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id),
  branch_id uuid not null references public.salon_branches(id),
  staff_id uuid not null references public.staff_profiles(user_id),
  time_entry_id uuid references public.staff_time_entries(id),
  requested_minutes integer not null check (requested_minutes between 1 and 720),
  actual_minutes integer check (actual_minutes is null or actual_minutes between 0 and 720),
  reason text not null,
  status text not null default 'pending' check (status in ('pending','approved','rejected','needs_admin_approval')),
  reviewed_by uuid references public.profiles(id),
  review_note text,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists staff_overtime_branch_status_idx
  on public.staff_overtime_requests(salon_id, branch_id, status, created_at desc);

create table if not exists public.staff_commission_rules (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id),
  branch_id uuid references public.salon_branches(id),
  service_id uuid references public.salon_services(id),
  label text not null,
  calculation text not null check (calculation in ('percentage','fixed')),
  rate numeric(10,2) not null check (rate >= 0),
  currency char(3) not null default 'KES',
  effective_from date not null,
  effective_to date,
  active boolean not null default true,
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  check (effective_to is null or effective_to >= effective_from)
);
create index if not exists staff_commission_rules_lookup_idx
  on public.staff_commission_rules(salon_id, active, effective_from desc);

create table if not exists public.staff_commission_ledger (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id),
  branch_id uuid not null references public.salon_branches(id),
  staff_id uuid not null references public.staff_profiles(user_id),
  appointment_id uuid not null references public.appointments(id),
  rule_id uuid references public.staff_commission_rules(id),
  basis_amount integer not null check (basis_amount >= 0),
  commission_amount integer not null check (commission_amount >= 0),
  currency char(3) not null default 'KES',
  status text not null default 'accrued' check (status in ('accrued','approved','paid','reversed')),
  approved_by uuid references public.profiles(id),
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  unique (salon_id, appointment_id, staff_id)
);
create index if not exists staff_commission_ledger_staff_idx
  on public.staff_commission_ledger(salon_id, staff_id, created_at desc);

create table if not exists public.appointment_tips (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id),
  branch_id uuid not null references public.salon_branches(id),
  appointment_id uuid not null references public.appointments(id),
  customer_id uuid not null references public.profiles(id),
  staff_id uuid not null references public.staff_profiles(user_id),
  amount integer not null check (amount > 0),
  currency char(3) not null default 'KES',
  method text not null check (method in ('cash','mpesa','card','other')),
  status text not null default 'recorded' check (status in ('pending','recorded','reconciled','paid_out','reversed')),
  provider_reference text,
  recorded_by uuid not null references public.profiles(id),
  reconciled_by uuid references public.profiles(id),
  reconciled_at timestamptz,
  paid_out_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists appointment_tips_staff_idx
  on public.appointment_tips(salon_id, staff_id, created_at desc);

create table if not exists public.customer_favorite_stylists (
  salon_id uuid not null references public.salons(id),
  customer_id uuid not null references public.profiles(id),
  staff_id uuid not null references public.staff_profiles(user_id),
  created_at timestamptz not null default now(),
  primary key (salon_id, customer_id, staff_id)
);

create table if not exists public.customer_feed_items (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id),
  branch_id uuid references public.salon_branches(id),
  title text not null,
  body text not null,
  category text not null check (category in ('tip','offer','announcement','recommendation','loyalty','aftercare')),
  starts_at timestamptz not null default now(),
  ends_at timestamptz,
  active boolean not null default true,
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  check (ends_at is null or ends_at > starts_at)
);

create table if not exists public.notification_delivery_jobs (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id),
  notification_id uuid references public.notifications(id),
  user_id uuid not null references public.profiles(id),
  channel text not null check (channel in ('sms','email','whatsapp')),
  status text not null default 'queued' check (status in ('queued','processing','sent','failed','suppressed')),
  attempts integer not null default 0,
  next_attempt_at timestamptz not null default now(),
  last_error text,
  provider_reference text,
  created_at timestamptz not null default now(),
  delivered_at timestamptz
);
create index if not exists notification_delivery_jobs_queue_idx
  on public.notification_delivery_jobs(status, next_attempt_at) where status in ('queued','failed');

-- All operational tables are server-mediated; RLS is enabled as defense in depth.
do $$
declare t text;
begin
  foreach t in array array[
    'appointment_workflow_events','appointment_followups','staff_service_changes',
    'staff_time_entries','staff_overtime_requests','staff_commission_rules',
    'staff_commission_ledger','appointment_tips','customer_favorite_stylists',
    'customer_feed_items','notification_delivery_jobs'
  ] loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

-- Append-only event history: application roles cannot mutate or delete event rows.
revoke all on public.appointment_workflow_events from anon, authenticated;
revoke all on public.notification_delivery_jobs from anon, authenticated;
revoke all on public.staff_commission_ledger from anon, authenticated;

-- A manager can waive a deposit only for an appointment in a branch they manage.
create or replace function public.manager_waive_appointment_deposit_for_salon(
  p_actor uuid, p_salon uuid, p_appointment uuid, p_reason text, p_policy text
) returns void
language plpgsql security definer set search_path=public
as $$
declare a public.appointments%rowtype; v_role text;
begin
  select role into v_role from public.salon_memberships
   where salon_id=p_salon and user_id=p_actor and active;
  if coalesce(v_role,'') not in ('manager','admin','owner') then raise exception 'forbidden'; end if;
  select * into a from public.appointments where id=p_appointment and salon_id=p_salon for update;
  if not found then raise exception 'not_found'; end if;
  if v_role='manager' and not exists (
    select 1 from public.salon_branch_assignments
    where salon_id=p_salon and user_id=p_actor and branch_id=a.branch_id and active
  ) then raise exception 'forbidden'; end if;
  if a.status not in ('pending','confirmed') then raise exception 'invalid_status'; end if;
  if a.payment_status in ('deposit_paid','paid') then raise exception 'deposit_already_paid'; end if;
  if length(trim(coalesce(p_reason,''))) < 8 then raise exception 'reason_required'; end if;
  update public.appointments set deposit_waived_at=now(),deposit_waived_by=p_actor,
    deposit_waiver_reason=trim(p_reason),deposit_waiver_policy=nullif(trim(p_policy),''),
    payment_hold_expires_at=null,updated_at=now()
  where id=p_appointment and salon_id=p_salon;
  insert into public.appointment_workflow_events(salon_id,appointment_id,actor_id,event_type,from_status,to_status,reason,metadata)
  values(p_salon,p_appointment,p_actor,'deposit_waived',a.status,a.status,trim(p_reason),
    jsonb_build_object('policy',p_policy,'priority_disclosure_required',true));
  insert into public.notifications(user_id,salon_id,title,body)
  values(a.customer_id,p_salon,'Deposit waived',
    'The salon has waived the deposit for your appointment. Appointments with paid deposits may receive priority under the published booking policy.');
  insert into public.notifications(user_id,salon_id,title,body)
  select m.user_id,p_salon,'Deposit waiver recorded','A manager/admin waived the deposit for an appointment. Review the appointment history for the reason.'
  from public.salon_memberships m where m.salon_id=p_salon and m.active and m.role in ('owner','admin') and m.user_id<>p_actor;
  insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id,meta)
  values(p_actor,p_salon,'appointment.deposit_waived','appointment',p_appointment::text,
    jsonb_build_object('reason',trim(p_reason),'policy',p_policy,'branch_id',a.branch_id));
end $$;

-- Cancelled appointments can be restored only if the requested slot remains free.
create or replace function public.manager_reactivate_appointment_for_salon(
  p_actor uuid,p_salon uuid,p_appointment uuid,p_new_start timestamptz,p_reason text
) returns timestamptz
language plpgsql security definer set search_path=public
as $$
declare a public.appointments%rowtype; v_role text; v_duration interval; v_end timestamptz; v_next_status text;
begin
  select role into v_role from public.salon_memberships where salon_id=p_salon and user_id=p_actor and active;
  if v_role not in ('manager','admin','owner') then raise exception 'forbidden'; end if;
  select * into a from public.appointments where id=p_appointment and salon_id=p_salon for update;
  if not found then raise exception 'not_found'; end if;
  if a.status<>'cancelled' then raise exception 'not_cancelled'; end if;
  if v_role='manager' and not exists(select 1 from public.salon_branch_assignments
    where salon_id=p_salon and user_id=p_actor and branch_id=a.branch_id and active) then raise exception 'forbidden'; end if;
  if length(trim(coalesce(p_reason,'')))<8 then raise exception 'reason_required'; end if;
  v_duration := coalesce(a.ends_at-a.starts_at,make_interval(mins=>coalesce(a.service_duration_min_snapshot,30)));
  v_end := p_new_start+v_duration;
  if p_new_start<=now() then raise exception 'start_must_be_future'; end if;
  if exists(select 1 from public.appointments x where x.salon_id=p_salon and x.branch_id=a.branch_id
    and x.staff_id=a.staff_id and x.id<>a.id and x.status in ('pending','confirmed','arrived','waiting','in_service')
    and x.starts_at<v_end and x.ends_at>p_new_start) then raise exception 'slot_conflict'; end if;
  if not exists(select 1 from public.staff_profiles sp where sp.salon_id=p_salon and sp.user_id=a.staff_id and sp.active) then
    raise exception 'stylist_inactive';
  end if;
  v_next_status := case when a.payment_status in ('deposit_paid','paid') or a.deposit_waived_at is not null then 'confirmed' else 'pending' end;
  update public.appointments set starts_at=p_new_start,ends_at=v_end,status=v_next_status,
    payment_hold_expires_at=null,updated_at=now() where id=a.id and salon_id=p_salon;
  insert into public.appointment_workflow_events(salon_id,appointment_id,actor_id,event_type,from_status,to_status,reason,metadata)
  values(p_salon,a.id,p_actor,'manager_reactivated',a.status,v_next_status,trim(p_reason),
    jsonb_build_object('previous_start',a.starts_at,'new_start',p_new_start,'new_end',v_end));
  insert into public.notifications(user_id,salon_id,title,body)
  values(a.customer_id,p_salon,'Appointment restored',
    'Your appointment has been restored. New scheduled time: '||to_char(p_new_start at time zone 'Africa/Nairobi','DD Mon YYYY HH12:MI AM')||'.');
  insert into public.notifications(user_id,salon_id,title,body)
  values(a.staff_id,p_salon,'Appointment restored',
    'A cancelled appointment has been restored to your schedule. Please review the updated time.');
  insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id,meta)
  values(p_actor,p_salon,'appointment.reactivated','appointment',a.id::text,
    jsonb_build_object('reason',trim(p_reason),'new_start',p_new_start,'new_end',v_end,'branch_id',a.branch_id));
  return v_end;
end $$;

-- Shift clock events are server-mediated and always retain the actor.
create or replace function public.record_staff_time_for_salon(
  p_actor uuid,p_salon uuid,p_staff uuid,p_branch uuid,p_action text,p_reason text default null
) returns uuid
language plpgsql security definer set search_path=public
as $$
declare v_role text; v_id uuid;
begin
  select role into v_role from public.salon_memberships where salon_id=p_salon and user_id=p_actor and active;
  if p_actor<>p_staff and coalesce(v_role,'') not in ('manager','admin','owner') then raise exception 'forbidden'; end if;
  if v_role='manager' and not exists(select 1 from public.salon_branch_assignments
    where salon_id=p_salon and user_id=p_actor and branch_id=p_branch and active) then raise exception 'forbidden'; end if;
  if not exists(select 1 from public.staff_profiles where salon_id=p_salon and user_id=p_staff and branch_id=p_branch and active) then
    raise exception 'staff_branch_mismatch';
  end if;
  if p_action='clock_in' then
    insert into public.staff_time_entries(salon_id,branch_id,staff_id,recorded_by)
    values(p_salon,p_branch,p_staff,p_actor) returning id into v_id;
  elsif p_action='clock_out' then
    update public.staff_time_entries set clock_out_at=now()
      where salon_id=p_salon and staff_id=p_staff and clock_out_at is null returning id into v_id;
    if v_id is null then raise exception 'no_open_shift'; end if;
  else raise exception 'invalid_action'; end if;
  insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id,meta)
  values(p_actor,p_salon,'staff.'||p_action,'staff_time_entry',v_id::text,jsonb_build_object('staff_id',p_staff,'branch_id',p_branch,'reason',p_reason));
  return v_id;
end $$;

create or replace function public.submit_staff_overtime_for_salon(
  p_actor uuid,p_salon uuid,p_branch uuid,p_minutes integer,p_reason text,p_time_entry uuid default null
) returns uuid
language plpgsql security definer set search_path=public
as $$
declare v_role text; v_id uuid;
begin
  select role into v_role from public.salon_memberships where salon_id=p_salon and user_id=p_actor and active;
  if coalesce(v_role,'') not in ('staff','manager','admin','owner') then raise exception 'forbidden'; end if;
  if v_role='manager' and not exists(select 1 from public.salon_branch_assignments where salon_id=p_salon and user_id=p_actor and branch_id=p_branch and active) then raise exception 'forbidden'; end if;
  if p_minutes not between 1 and 720 or length(trim(coalesce(p_reason,'')))<8 then raise exception 'invalid_request'; end if;
  insert into public.staff_overtime_requests(salon_id,branch_id,staff_id,time_entry_id,requested_minutes,reason)
  values(p_salon,p_branch,p_actor,p_time_entry,p_minutes,trim(p_reason)) returning id into v_id;
  insert into public.notifications(user_id,salon_id,title,body)
  select m.user_id,p_salon,'Overtime approval requested','A staff member submitted an overtime request for your branch.'
  from public.salon_branch_assignments m where m.salon_id=p_salon and m.branch_id=p_branch and m.active and m.user_id<>p_actor;
  return v_id;
end $$;

create or replace function public.review_staff_overtime_for_salon(
  p_actor uuid,p_salon uuid,p_request uuid,p_decision text,p_note text
) returns void
language plpgsql security definer set search_path=public
as $$
declare r public.staff_overtime_requests%rowtype; v_role text;
begin
  select role into v_role from public.salon_memberships where salon_id=p_salon and user_id=p_actor and active;
  select * into r from public.staff_overtime_requests where id=p_request and salon_id=p_salon for update;
  if not found then raise exception 'not_found'; end if;
  if v_role='manager' then
    if not exists(select 1 from public.salon_branch_assignments where salon_id=p_salon and user_id=p_actor and branch_id=r.branch_id and active) then raise exception 'forbidden'; end if;
  elsif v_role not in ('admin','owner') then raise exception 'forbidden'; end if;
  if r.status<>'pending' or p_decision not in ('approved','rejected','needs_admin_approval') then raise exception 'invalid_decision'; end if;
  if p_decision='approved' and v_role='manager' and r.requested_minutes>120 then
    p_decision:='needs_admin_approval';
  end if;
  update public.staff_overtime_requests set status=p_decision,reviewed_by=p_actor,review_note=p_note,reviewed_at=now()
   where id=p_request and salon_id=p_salon;
  insert into public.notifications(user_id,salon_id,title,body)
  values(r.staff_id,p_salon,'Overtime request updated','Your overtime request status is now '||replace(p_decision,'_',' ')||'.');
end $$;

-- Keep booking confirmation consistent with a formally recorded deposit waiver.
create or replace function public.set_appointment_status_for_salon(
  p_actor uuid,p_salon uuid,p_id uuid,p_status text
) returns void
language plpgsql security definer set search_path=public
as $function$
declare a public.appointments%rowtype; m_role text; is_customer boolean;
begin
  select role into m_role from public.salon_memberships where salon_id=p_salon and user_id=p_actor and active;
  select exists(select 1 from public.salon_customers where salon_id=p_salon and customer_id=p_actor and active) into is_customer;
  if not exists(select 1 from public.profiles where id=p_actor and suspended_at is null and deleted_at is null) then raise exception 'forbidden'; end if;
  select * into a from public.appointments where id=p_id and salon_id=p_salon for update;
  if not found then raise exception 'not_found'; end if;
  if is_customer and m_role is null then
    if a.customer_id<>p_actor or p_status<>'cancelled' or a.status not in ('pending','confirmed') then raise exception 'forbidden'; end if;
    if a.starts_at<now()+make_interval(hours=>public.setting_int_for_salon(p_salon,'cancel_hours',2)) then raise exception 'too_late_to_cancel'; end if;
  elsif m_role='staff' then
    if a.staff_id<>p_actor then raise exception 'forbidden'; end if;
    if not ((a.status='pending' and p_status in ('confirmed','cancelled')) or (a.status='confirmed' and p_status in ('arrived','cancelled','no_show')) or (a.status='arrived' and p_status='waiting') or (a.status='waiting' and p_status='in_service') or (a.status='in_service' and p_status='completed')) then raise exception 'invalid_transition'; end if;
  elsif m_role='manager' then
    if not exists(select 1 from public.salon_branch_assignments where salon_id=p_salon and user_id=p_actor and branch_id=a.branch_id and active) then raise exception 'forbidden'; end if;
    if not ((a.status='pending' and p_status in ('confirmed','cancelled')) or (a.status='confirmed' and p_status in ('arrived','cancelled','no_show')) or (a.status='arrived' and p_status in ('waiting','cancelled')) or (a.status='waiting' and p_status in ('in_service','cancelled')) or (a.status='in_service' and p_status='completed')) then raise exception 'invalid_transition'; end if;
  elsif m_role in ('owner','admin') then
    if not ((a.status='pending' and p_status in ('confirmed','cancelled')) or (a.status='confirmed' and p_status in ('arrived','cancelled','no_show')) or (a.status='arrived' and p_status in ('waiting','cancelled')) or (a.status='waiting' and p_status in ('in_service','cancelled')) or (a.status='in_service' and p_status='completed')) then raise exception 'invalid_transition'; end if;
  else raise exception 'forbidden'; end if;
  if p_status='confirmed' and a.payment_status='unpaid' and a.deposit_waived_at is null then raise exception 'deposit_required'; end if;
  if p_status='no_show' and a.starts_at>now() then raise exception 'too_early'; end if;
  if p_status='completed' and (a.status<>'in_service' or a.service_started_at is null or a.payment_status<>'paid') then raise exception 'full_payment_required'; end if;
  update public.appointments set status=p_status,
    cancellation_source=case when p_status='cancelled' then case when is_customer and m_role is null then 'customer' when m_role='staff' then 'stylist' when m_role='manager' then 'manager' else 'admin' end else cancellation_source end,
    arrived_at=case when p_status='arrived' then coalesce(arrived_at,now()) else arrived_at end,
    service_started_at=case when p_status='in_service' then coalesce(service_started_at,now()) else service_started_at end,
    service_ended_at=case when p_status='completed' then coalesce(service_ended_at,now()) else service_ended_at end,
    updated_at=now() where id=p_id and salon_id=p_salon;
  insert into public.appointment_workflow_events(salon_id,appointment_id,actor_id,event_type,from_status,to_status,metadata)
  values(p_salon,p_id,p_actor,'status_changed',a.status,p_status,jsonb_build_object('branch_id',a.branch_id,'cancellation_source',case when p_status='cancelled' then case when is_customer and m_role is null then 'customer' when m_role='staff' then 'stylist' when m_role='manager' then 'manager' else 'admin' end else null end));
  insert into public.notifications(user_id,salon_id,title,body)
  values(a.customer_id,p_salon,'Appointment '||replace(p_status,'_',' '),'Your appointment status is now '||replace(p_status,'_',' ')||'.');
  if p_status='cancelled' and m_role in ('staff','customer') then
    insert into public.appointment_followups(salon_id,branch_id,appointment_id,followup_type,status,created_by,assigned_to)
    values(p_salon,a.branch_id,p_id,case when m_role='staff' then 'stylist_decline' else 'customer_cancellation' end,
      case when m_role='staff' then 'awaiting_manager' else 'open' end,p_actor,
      (select user_id from public.salon_branch_assignments where salon_id=p_salon and branch_id=a.branch_id and active order by created_at limit 1));
    insert into public.notifications(user_id,salon_id,title,body)
    select m.user_id,p_salon,'Appointment requires follow-up',
      case when m_role='staff' then 'A stylist declined an appointment. Review the reason and arrange reassignment.' else 'A customer cancelled an appointment. Please follow up and record the outcome.' end
    from public.salon_branch_assignments m where m.salon_id=p_salon and m.branch_id=a.branch_id and m.active;
  end if;
  insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id,meta)
  values(p_actor,p_salon,'appointment.'||p_status,'appointment',p_id::text,jsonb_build_object('from',a.status,'to',p_status,'branch_id',a.branch_id));
end;
$function$;

revoke all on function public.manager_waive_appointment_deposit_for_salon(uuid,uuid,uuid,text,text) from public,anon,authenticated;
revoke all on function public.manager_reactivate_appointment_for_salon(uuid,uuid,uuid,timestamptz,text) from public,anon,authenticated;
revoke all on function public.record_staff_time_for_salon(uuid,uuid,uuid,uuid,text,text) from public,anon,authenticated;
revoke all on function public.submit_staff_overtime_for_salon(uuid,uuid,uuid,integer,text,uuid) from public,anon,authenticated;
revoke all on function public.review_staff_overtime_for_salon(uuid,uuid,uuid,text,text) from public,anon,authenticated;
revoke all on function public.set_appointment_status_for_salon(uuid,uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.manager_waive_appointment_deposit_for_salon(uuid,uuid,uuid,text,text) to service_role;
grant execute on function public.manager_reactivate_appointment_for_salon(uuid,uuid,uuid,timestamptz,text) to service_role;
grant execute on function public.record_staff_time_for_salon(uuid,uuid,uuid,uuid,text,text) to service_role;
grant execute on function public.submit_staff_overtime_for_salon(uuid,uuid,uuid,integer,text,uuid) to service_role;
grant execute on function public.review_staff_overtime_for_salon(uuid,uuid,uuid,text,text) to service_role;
grant execute on function public.set_appointment_status_for_salon(uuid,uuid,uuid,text) to service_role;

commit;