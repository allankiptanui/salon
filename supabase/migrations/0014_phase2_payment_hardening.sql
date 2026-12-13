-- 0014: harden Phase 2 payment idempotency and reporting access paths.
-- Requires the Phase 2 ledger and operations objects from 0012 and 0013.
-- Forward-only: does not drop payment records or recreate existing tables.
begin;

create index if not exists salon_payments_branch_created
  on public.salon_payments(salon_id,branch_id,created_at desc);
create index if not exists salon_payments_refunded_at
  on public.salon_payments(salon_id,branch_id,refunded_at desc)
  where status='refunded';

-- Identity sequences have their own ACLs; grant the server role explicitly.
do $$
begin
  if to_regclass('public.mpesa_callback_inbox_id_seq') is not null then
    revoke all on sequence public.mpesa_callback_inbox_id_seq from public,anon,authenticated;
    grant usage,select on sequence public.mpesa_callback_inbox_id_seq to service_role;
  end if;
end $$;

alter table public.salon_payments enable row level security;
revoke all on public.salon_payments from public,anon,authenticated;
grant all on public.salon_payments to service_role;
alter table public.mpesa_callback_inbox enable row level security;
revoke all on public.mpesa_callback_inbox from public,anon,authenticated;
grant all on public.mpesa_callback_inbox to service_role;

-- A caller cannot reuse a balance-payment key to retrieve a deposit record,
-- or reuse a deposit key to create a balance-payment record.
create or replace function public.create_mpesa_payment_for_salon(
  p_actor uuid,
  p_salon uuid,
  p_appointment uuid,
  p_phone text,
  p_deposit_percent integer,
  p_idempotency_key text
) returns table(payment_id uuid,amount integer,status text,is_new boolean)
language plpgsql security definer set search_path=public as $fn$
declare
  a public.appointments%rowtype;
  existing public.salon_payments%rowtype;
  v_amount integer;
begin
  if p_deposit_percent is null or p_deposit_percent < 1 or p_deposit_percent > 100 then
    raise exception 'invalid_deposit_percent';
  end if;
  if length(coalesce(p_idempotency_key,'')) < 8 or length(p_idempotency_key) > 100 then
    raise exception 'invalid_idempotency_key';
  end if;
  if p_phone is null or char_length(p_phone) <> 12 or p_phone !~ '^254[17][0-9]{8}$' then
    raise exception 'invalid_phone';
  end if;

  select * into a
  from public.appointments
  where id=p_appointment and salon_id=p_salon and customer_id=p_actor
  for update;
  if not found then raise exception 'not_found'; end if;
  if a.status not in ('pending','confirmed') then raise exception 'appointment_not_payable'; end if;
  if a.payment_status in ('deposit_paid','paid') then raise exception 'already_paid'; end if;

  select * into existing from public.salon_payments
  where salon_id=p_salon and customer_id=p_actor
    and appointment_id=p_appointment and idempotency_key=p_idempotency_key;
  if found then
    if existing.provider <> 'mpesa' or existing.phone_number is null then
      raise exception 'idempotency_key_conflict';
    end if;
    return query select existing.id,existing.amount,existing.status,false;
    return;
  end if;

  if a.price < 1 then raise exception 'no_payment_due'; end if;
  if a.payment_hold_expires_at is not null and a.payment_hold_expires_at<=now() then
    raise exception 'appointment_not_payable';
  end if;

  if exists (
    select 1 from public.salon_payments p
    where p.salon_id=p_salon and p.appointment_id=p_appointment
      and p.status in ('initiating','pending')
  ) then raise exception 'payment_in_progress'; end if;

  v_amount := greatest(1,ceil(a.price * p_deposit_percent / 100.0)::integer);
  insert into public.salon_payments as inserted(
    salon_id,branch_id,appointment_id,customer_id,amount,phone_number,idempotency_key
  ) values (
    p_salon,a.branch_id,a.id,p_actor,v_amount,p_phone,p_idempotency_key
  ) returning inserted.id,inserted.amount,inserted.status
    into payment_id,amount,status;
  is_new := true;
  return next;
end;
$fn$;

create or replace function public.record_salon_balance_payment(
  p_actor uuid,p_salon uuid,p_appointment uuid,p_method text,
  p_reference text,p_idempotency_key text
) returns table(payment_id uuid,amount integer,status text)
language plpgsql security definer set search_path=public as $fn$
declare
  a public.appointments%rowtype;
  v_existing public.salon_payments%rowtype;
  v_paid integer;
  v_due integer;
begin
  if not public.has_salon_membership(p_actor,p_salon,array['owner','admin','manager']) then
    raise exception 'forbidden';
  end if;
  if p_method is null or p_method not in ('cash','card','mpesa') then
    raise exception 'invalid_payment_method';
  end if;
  if length(coalesce(p_idempotency_key,''))<8 or length(p_idempotency_key)>100 then
    raise exception 'invalid_idempotency_key';
  end if;
  if p_method='mpesa' and length(coalesce(trim(p_reference),''))<5 then
    raise exception 'mpesa_receipt_required';
  end if;

  select * into a from public.appointments
  where id=p_appointment and salon_id=p_salon for update;
  if not found then raise exception 'not_found'; end if;

  select * into v_existing from public.salon_payments
  where salon_id=p_salon and customer_id=a.customer_id
    and appointment_id=p_appointment and idempotency_key=p_idempotency_key;
  if found then
    if v_existing.phone_number is not null or v_existing.provider <> p_method then
      raise exception 'idempotency_key_conflict';
    end if;
    return query select v_existing.id,v_existing.amount,v_existing.status;
    return;
  end if;
  if a.payment_status<>'deposit_paid' then raise exception 'deposit_required'; end if;

  select coalesce(sum(sp.amount),0)::integer into v_paid
  from public.salon_payments sp
  where sp.salon_id=p_salon and sp.appointment_id=p_appointment and sp.status='succeeded';
  v_due:=greatest(0,a.price-v_paid);
  if v_due<1 then raise exception 'already_paid'; end if;

  insert into public.salon_payments as inserted(
    salon_id,branch_id,appointment_id,customer_id,provider,currency,amount,
    phone_number,status,idempotency_key,mpesa_receipt_number,completed_at
  ) values (
    p_salon,a.branch_id,a.id,a.customer_id,p_method,'KES',v_due,
    null,'succeeded',p_idempotency_key,
    case when p_method='mpesa' then trim(p_reference) else null end,now()
  ) returning inserted.id,inserted.amount,inserted.status
    into payment_id,amount,status;

  update public.appointments set payment_status='paid',updated_at=now()
  where id=a.id and salon_id=p_salon;
  insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id,meta)
  values(p_actor,p_salon,'payment.balance.received','appointment',a.id::text,
    jsonb_build_object('payment_id',payment_id,'amount',amount,'method',p_method,'reference',p_reference));
  return next;
end;
$fn$;

revoke all on function public.create_mpesa_payment_for_salon(uuid,uuid,uuid,text,integer,text) from public,anon,authenticated;
revoke all on function public.record_salon_balance_payment(uuid,uuid,uuid,text,text,text) from public,anon,authenticated;
revoke all on function public.manage_appointment_payment_hold() from public,anon,authenticated;
revoke all on function public.handle_new_user() from public,anon,authenticated;
revoke all on function public.rls_auto_enable() from public,anon,authenticated;
grant execute on function public.create_mpesa_payment_for_salon(uuid,uuid,uuid,text,integer,text) to service_role;
grant execute on function public.record_salon_balance_payment(uuid,uuid,uuid,text,text,text) to service_role;

-- Refresh PostgREST's schema cache so the new/updated RPC signatures are visible.
notify pgrst, 'reload schema';

commit;
