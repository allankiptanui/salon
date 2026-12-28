-- Workforce tip submission, reconciliation and settlement are single transactions.
-- External payment-provider methods remain disabled; only cash, bank and other evidence are accepted.
begin;

alter table public.appointment_tips
  add column if not exists submission_idempotency_key text,
  add column if not exists reconciliation_idempotency_key text,
  add column if not exists paid_out_by uuid references public.profiles(id),
  add column if not exists payout_method text,
  add column if not exists payout_reference text,
  add column if not exists payout_idempotency_key text;

alter table public.appointment_tips
  drop constraint if exists appointment_tips_payout_method_check;
alter table public.appointment_tips
  add constraint appointment_tips_payout_method_check
  check (payout_method is null or payout_method in ('cash','bank','other'));
alter table public.appointment_tips
  drop constraint if exists appointment_tips_payout_evidence_check;
alter table public.appointment_tips
  add constraint appointment_tips_payout_evidence_check
  check (
    (status <> 'paid_out')
    or (paid_out_by is not null and paid_out_at is not null
      and payout_method is not null and length(trim(coalesce(payout_reference,''))) between 3 and 120
      and payout_idempotency_key is not null)
  );

create unique index if not exists appointment_tips_submission_idempotency_uq
  on public.appointment_tips(salon_id,customer_id,submission_idempotency_key)
  where submission_idempotency_key is not null;
create unique index if not exists appointment_tips_reconciliation_idempotency_uq
  on public.appointment_tips(salon_id,reconciliation_idempotency_key)
  where reconciliation_idempotency_key is not null;
create unique index if not exists appointment_tips_payout_idempotency_uq
  on public.appointment_tips(salon_id,payout_idempotency_key)
  where payout_idempotency_key is not null;

create or replace function public.submit_customer_tip_for_salon(
  p_actor uuid,p_salon uuid,p_appointment uuid,p_amount integer,p_idempotency_key text
) returns uuid
language plpgsql security definer set search_path=public
as $tip_submit$
declare a public.appointments%rowtype; v_existing public.appointment_tips%rowtype; v_tip uuid;
begin
  if p_amount is null or p_amount not between 1 and 100000
    or length(trim(coalesce(p_idempotency_key,''))) not between 8 and 100 then
    raise exception 'invalid_tip_submission';
  end if;
  if not exists(select 1 from public.profiles p where p.id=p_actor
    and p.role='customer' and p.suspended_at is null and p.deleted_at is null)
    or not exists(select 1 from public.salon_customers c
      where c.salon_id=p_salon and c.customer_id=p_actor and c.active) then
    raise exception 'forbidden';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(
    p_salon::text||':tip-submit:'||p_actor::text||':'||p_idempotency_key,0));
  select * into v_existing from public.appointment_tips
    where salon_id=p_salon and customer_id=p_actor
      and submission_idempotency_key=p_idempotency_key for update;
  if found then
    if v_existing.appointment_id is distinct from p_appointment
      or v_existing.amount is distinct from p_amount
      or v_existing.currency is distinct from 'KES'
      or v_existing.method is distinct from 'cash' then
      raise exception 'tip_submission_idempotency_conflict';
    end if;
    return v_existing.id;
  end if;
  select * into a from public.appointments
    where id=p_appointment and salon_id=p_salon and customer_id=p_actor for update;
  if not found then raise exception 'not_found'; end if;
  if a.status<>'completed' then raise exception 'appointment_not_completed'; end if;
  insert into public.appointment_tips(
    salon_id,branch_id,appointment_id,customer_id,staff_id,amount,currency,method,status,
    recorded_by,submission_idempotency_key
  ) values(
    p_salon,a.branch_id,a.id,p_actor,a.staff_id,p_amount,'KES','cash','pending',
    p_actor,p_idempotency_key
  ) returning id into v_tip;
  insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id,meta)
  values(p_actor,p_salon,'tip.submitted','appointment_tip',v_tip::text,
    jsonb_build_object('appointment_id',a.id,'branch_id',a.branch_id,'staff_id',a.staff_id,
      'amount',p_amount,'currency','KES','method','cash'));
  insert into public.notifications(user_id,salon_id,title,body)
  values(a.staff_id,p_salon,'Customer reported a cash tip',
    'A customer reported a cash tip for a completed appointment. It is awaiting salon reconciliation.');
  return v_tip;
end $tip_submit$;

create or replace function public.reconcile_customer_tip_for_salon(
  p_actor uuid,p_salon uuid,p_tip uuid,p_idempotency_key text
) returns uuid
language plpgsql security definer set search_path=public
as $tip_reconcile$
declare v_role text; t public.appointment_tips%rowtype; v_existing public.appointment_tips%rowtype;
begin
  if length(trim(coalesce(p_idempotency_key,''))) not between 8 and 100 then
    raise exception 'invalid_idempotency_key';
  end if;
  select m.role into v_role from public.salon_memberships m
  join public.profiles p on p.id=m.user_id
  where m.salon_id=p_salon and m.user_id=p_actor and m.active
    and p.suspended_at is null and p.deleted_at is null;
  if v_role is null or v_role not in ('manager','admin') then raise exception 'forbidden'; end if;
  perform pg_advisory_xact_lock(hashtextextended(
    p_salon::text||':tip-reconcile:'||p_idempotency_key,0));
  select * into v_existing from public.appointment_tips
    where salon_id=p_salon and reconciliation_idempotency_key=p_idempotency_key for update;
  if found then
    if v_existing.id is distinct from p_tip or v_existing.reconciled_by is distinct from p_actor then
      raise exception 'tip_reconciliation_idempotency_conflict';
    end if;
    return v_existing.id;
  end if;
  select * into t from public.appointment_tips
    where id=p_tip and salon_id=p_salon for update;
  if not found then raise exception 'not_found'; end if;
  if v_role='manager' and not exists(select 1 from public.salon_branch_assignments ba
    where ba.salon_id=p_salon and ba.user_id=p_actor and ba.branch_id=t.branch_id and ba.active) then
    raise exception 'forbidden';
  end if;
  if t.status<>'pending' then raise exception 'invalid_tip_transition'; end if;
  update public.appointment_tips set status='reconciled',reconciled_by=p_actor,
    reconciled_at=now(),reconciliation_idempotency_key=p_idempotency_key
  where id=t.id and salon_id=p_salon;
  insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id,meta)
  values(p_actor,p_salon,'tip.reconciled','appointment_tip',t.id::text,
    jsonb_build_object('branch_id',t.branch_id,'staff_id',t.staff_id,'amount',t.amount,'currency',t.currency));
  insert into public.notifications(user_id,salon_id,title,body)
  values(t.staff_id,p_salon,'Tip record reconciled',
    'Your reported tip has been reconciled and is awaiting settlement.');
  return t.id;
end $tip_reconcile$;

create or replace function public.pay_out_customer_tip_for_salon(
  p_actor uuid,p_salon uuid,p_tip uuid,p_method text,p_reference text,p_idempotency_key text
) returns uuid
language plpgsql security definer set search_path=public
as $tip_payout$
declare v_role text; t public.appointment_tips%rowtype; v_existing public.appointment_tips%rowtype;
  v_cash_session uuid;
begin
  if p_method not in ('cash','bank','other')
    or length(trim(coalesce(p_reference,''))) not between 3 and 120
    or length(trim(coalesce(p_idempotency_key,''))) not between 8 and 100 then
    raise exception 'invalid_tip_payout_details';
  end if;
  select m.role into v_role from public.salon_memberships m
  join public.profiles p on p.id=m.user_id
  where m.salon_id=p_salon and m.user_id=p_actor and m.active
    and p.suspended_at is null and p.deleted_at is null;
  if v_role is null or v_role<>'admin' then raise exception 'forbidden'; end if;
  perform pg_advisory_xact_lock(hashtextextended(
    p_salon::text||':tip-payout:'||p_idempotency_key,0));
  select * into v_existing from public.appointment_tips
    where salon_id=p_salon and payout_idempotency_key=p_idempotency_key for update;
  if found then
    if v_existing.id is distinct from p_tip
      or v_existing.paid_out_by is distinct from p_actor
      or v_existing.payout_method is distinct from p_method
      or v_existing.payout_reference is distinct from trim(p_reference) then
      raise exception 'tip_payout_idempotency_conflict';
    end if;
    return v_existing.id;
  end if;
  select * into t from public.appointment_tips
    where id=p_tip and salon_id=p_salon for update;
  if not found then raise exception 'not_found'; end if;
  if t.status<>'reconciled' then raise exception 'invalid_tip_transition'; end if;
  if p_method='cash' then
    select id into v_cash_session from public.cash_drawer_sessions
      where salon_id=p_salon and branch_id=t.branch_id and closed_at is null
      order by opened_at desc limit 1 for update;
    if not found then raise exception 'cash_drawer_not_open'; end if;
    insert into public.cash_drawer_entries(
      salon_id,branch_id,session_id,entry_type,direction,amount,idempotency_key,
      reference,category,note,created_by
    ) values(
      p_salon,t.branch_id,v_cash_session,'expense','out',t.amount,
      'tip-payout:'||t.id::text,trim(p_reference),'tip_payout',
      'Tip payout '||t.id::text,p_actor
    );
  end if;
  update public.appointment_tips set status='paid_out',paid_out_at=now(),paid_out_by=p_actor,
    payout_method=p_method,payout_reference=trim(p_reference),payout_idempotency_key=p_idempotency_key
  where id=t.id and salon_id=p_salon;
  insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id,meta)
  values(p_actor,p_salon,'tip.paid_out','appointment_tip',t.id::text,
    jsonb_build_object('branch_id',t.branch_id,'staff_id',t.staff_id,'amount',t.amount,
      'currency',t.currency,'method',p_method,'reference',trim(p_reference)));
  insert into public.notifications(user_id,salon_id,title,body)
  values(t.staff_id,p_salon,'Tip payout recorded',
    'A tip payout of KES '||t.amount||' has been recorded with settlement evidence.');
  return t.id;
end $tip_payout$;

revoke all on function public.submit_customer_tip_for_salon(uuid,uuid,uuid,integer,text) from public,anon,authenticated;
revoke all on function public.reconcile_customer_tip_for_salon(uuid,uuid,uuid,text) from public,anon,authenticated;
revoke all on function public.pay_out_customer_tip_for_salon(uuid,uuid,uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.submit_customer_tip_for_salon(uuid,uuid,uuid,integer,text) to service_role;
grant execute on function public.reconcile_customer_tip_for_salon(uuid,uuid,uuid,text) to service_role;
grant execute on function public.pay_out_customer_tip_for_salon(uuid,uuid,uuid,text,text,text) to service_role;

commit;
