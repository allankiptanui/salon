-- 0012: M-Pesa STK Push deposits and an auditable payment ledger.
-- Additive migration: preserves existing appointments and payment history.
begin;

-- Deposit payments are distinct from the appointment's aggregate payment status.
create table if not exists public.salon_payments (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id),
  branch_id uuid not null,
  appointment_id uuid not null references public.appointments(id),
  customer_id uuid not null references public.profiles(id),
  provider text not null default 'mpesa' check (provider = 'mpesa'),
  currency char(3) not null default 'KES' check (currency = 'KES'),
  amount integer not null check (amount > 0),
  phone_number text not null,
  status text not null default 'initiating'
    check (status in ('initiating','pending','succeeded','failed')),
  idempotency_key text not null,
  merchant_request_id text,
  checkout_request_id text,
  mpesa_receipt_number text,
  result_code integer,
  result_description text,
  callback_payload jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz,
  constraint salon_payments_salon_id_id_uq unique (salon_id,id),
  constraint salon_payments_idempotency_uq unique (salon_id,customer_id,appointment_id,idempotency_key),
  constraint salon_payments_checkout_uq unique (checkout_request_id),
  constraint salon_payments_receipt_uq unique (mpesa_receipt_number),
  constraint salon_payments_branch_fk
    foreign key (salon_id,branch_id) references public.salon_branches(salon_id,id)
);

create index if not exists salon_payments_appointment_created
  on public.salon_payments(salon_id,appointment_id,created_at desc);
create index if not exists salon_payments_customer_created
  on public.salon_payments(salon_id,customer_id,created_at desc);
create index if not exists salon_payments_pending
  on public.salon_payments(status,created_at) where status in ('initiating','pending');

alter table public.salon_payments enable row level security;
revoke all on public.salon_payments from anon,authenticated;
grant all on public.salon_payments to service_role;

-- Extend the existing appointment aggregate state to distinguish a deposit from full settlement.
do $$
declare c record;
begin
  for c in
    select conname from pg_constraint
    where conrelid='public.appointments'::regclass
      and contype='c'
      and pg_get_constraintdef(oid) ilike '%payment_status%'
  loop
    execute format('alter table public.appointments drop constraint %I',c.conname);
  end loop;
end $$;

alter table public.appointments
  add constraint appointments_payment_status_check
  check (payment_status in ('unpaid','deposit_paid','paid','refunded'));

-- The amount is calculated inside the database from the stored appointment price.
-- The client never supplies an amount.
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
  if p_deposit_percent not between 1 and 100 then raise exception 'invalid_deposit_percent'; end if;
  if length(coalesce(p_idempotency_key,'')) not between 8 and 100 then raise exception 'invalid_idempotency_key'; end if;
  if p_phone is null or char_length(p_phone) <> 12 or p_phone !~ '^254[17][0-9]{8}' then raise exception 'invalid_phone'; end if;

  select * into a from public.appointments
  where id=p_appointment and salon_id=p_salon and customer_id=p_actor
  for update;
  if not found then raise exception 'not_found'; end if;
  if a.status not in ('pending','confirmed') then raise exception 'appointment_not_payable'; end if;
  if a.payment_status in ('deposit_paid','paid') then raise exception 'already_paid'; end if;

  select * into existing from public.salon_payments
  where salon_id=p_salon and customer_id=p_actor and appointment_id=p_appointment
    and idempotency_key=p_idempotency_key;
  if found then
    return query select existing.id,existing.amount,existing.status,false;
    return;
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

create or replace function public.record_mpesa_stk_request(
  p_payment_id uuid,p_merchant_request_id text,p_checkout_request_id text
) returns void language plpgsql security definer set search_path=public as $fn$
begin
  if coalesce(p_merchant_request_id,'')='' or coalesce(p_checkout_request_id,'')='' then
    raise exception 'invalid_stk_response';
  end if;
  update public.salon_payments
  set merchant_request_id=p_merchant_request_id,
      checkout_request_id=p_checkout_request_id,
      status='pending',updated_at=now()
  where id=p_payment_id and status='initiating';
  if not found then raise exception 'payment_not_initiating'; end if;
end;
$fn$;

create or replace function public.fail_mpesa_payment(
  p_payment_id uuid,p_reason text
) returns void language sql security definer set search_path=public as $fn$
  update public.salon_payments
  set status='failed',result_description=left(coalesce(p_reason,'STK request failed'),250),
      updated_at=now(),completed_at=now()
  where id=p_payment_id and status='initiating';
$fn$;

-- Daraja does not provide a signed callback payload. The application additionally
-- protects this endpoint with a high-entropy callback URL token. This RPC verifies
-- the stored CheckoutRequestID, MerchantRequestID, amount and payer phone.
create or replace function public.process_mpesa_callback(
  p_checkout_request_id text,
  p_merchant_request_id text,
  p_result_code integer,
  p_result_description text,
  p_receipt_number text,
  p_amount numeric,
  p_phone text,
  p_payload jsonb
) returns boolean language plpgsql security definer set search_path=public as $fn$
declare
  p public.salon_payments%rowtype;
  v_total integer;
begin
  select * into p from public.salon_payments
  where checkout_request_id=p_checkout_request_id
    and merchant_request_id=p_merchant_request_id
  for update;
  if not found then return false; end if;

  -- Duplicate callbacks are harmless and never repeat appointment mutations.
  if p.status in ('succeeded','failed') then return true; end if;
  if p.status<>'pending' then return false; end if;

  if p_result_code=0 then
    if p_amount is null or p_amount<>p.amount or p_phone is null or p_phone<>p.phone_number
       or coalesce(p_receipt_number,'')='' then
      update public.salon_payments
      set status='failed',result_code=-1,
          result_description='Callback metadata did not match the initiated payment',
          callback_payload=p_payload,updated_at=now(),completed_at=now()
      where id=p.id;
      return true;
    end if;

    update public.salon_payments
    set status='succeeded',result_code=p_result_code,
        result_description=left(coalesce(p_result_description,'Success'),250),
        mpesa_receipt_number=p_receipt_number,callback_payload=p_payload,
        updated_at=now(),completed_at=now()
    where id=p.id;

    select coalesce(sum(amount),0)::integer into v_total
    from public.salon_payments
    where salon_id=p.salon_id and appointment_id=p.appointment_id and status='succeeded';

    update public.appointments
    set payment_status=case when v_total>=price then 'paid' else 'deposit_paid' end,
        status=case when status='pending' then 'confirmed' else status end,
        updated_at=now()
    where id=p.appointment_id and salon_id=p.salon_id;
  else
    update public.salon_payments
    set status='failed',result_code=p_result_code,
        result_description=left(coalesce(p_result_description,'Payment failed'),250),
        callback_payload=p_payload,updated_at=now(),completed_at=now()
    where id=p.id;
  end if;
  return true;
end;
$fn$;

revoke all on function public.create_mpesa_payment_for_salon(uuid,uuid,uuid,text,integer,text) from public,anon,authenticated;
revoke all on function public.record_mpesa_stk_request(uuid,text,text) from public,anon,authenticated;
revoke all on function public.fail_mpesa_payment(uuid,text) from public,anon,authenticated;
revoke all on function public.process_mpesa_callback(text,text,integer,text,text,numeric,text,jsonb) from public,anon,authenticated;
grant execute on function public.create_mpesa_payment_for_salon(uuid,uuid,uuid,text,integer,text) to service_role;
grant execute on function public.record_mpesa_stk_request(uuid,text,text) to service_role;
grant execute on function public.fail_mpesa_payment(uuid,text) to service_role;
grant execute on function public.process_mpesa_callback(text,text,integer,text,text,numeric,text,jsonb) to service_role;

commit;
 then raise exception 'invalid_phone'; end if;

  select * into a from public.appointments
  where id=p_appointment and salon_id=p_salon and customer_id=p_actor
  for update;
  if not found then raise exception 'not_found'; end if;
  if a.status not in ('pending','confirmed') then raise exception 'appointment_not_payable'; end if;
  if a.payment_status in ('deposit_paid','paid') then raise exception 'already_paid'; end if;

  select * into existing from public.salon_payments
  where salon_id=p_salon and customer_id=p_actor and idempotency_key=p_idempotency_key;
  if found then
    return query select existing.id,existing.amount,existing.status;
    return;
  end if;

  if exists (
    select 1 from public.salon_payments p
    where p.salon_id=p_salon and p.appointment_id=p_appointment
      and p.status in ('initiating','pending')
  ) then raise exception 'payment_in_progress'; end if;

  v_amount := greatest(1,ceil(a.price * p_deposit_percent / 100.0)::integer);
  insert into public.salon_payments(
    salon_id,branch_id,appointment_id,customer_id,amount,phone_number,idempotency_key
  ) values (
    p_salon,a.branch_id,a.id,p_actor,v_amount,p_phone,p_idempotency_key
  ) returning id,public.salon_payments.amount,public.salon_payments.status
    into payment_id,amount,status;
  return next;
end;
$fn$;

create or replace function public.record_mpesa_stk_request(
  p_payment_id uuid,p_merchant_request_id text,p_checkout_request_id text
) returns void language plpgsql security definer set search_path=public as $fn$
begin
  if coalesce(p_merchant_request_id,'')='' or coalesce(p_checkout_request_id,'')='' then
    raise exception 'invalid_stk_response';
  end if;
  update public.salon_payments
  set merchant_request_id=p_merchant_request_id,
      checkout_request_id=p_checkout_request_id,
      status='pending',updated_at=now()
  where id=p_payment_id and status='initiating';
  if not found then raise exception 'payment_not_initiating'; end if;
end;
$fn$;

create or replace function public.fail_mpesa_payment(
  p_payment_id uuid,p_reason text
) returns void language sql security definer set search_path=public as $fn$
  update public.salon_payments
  set status='failed',result_description=left(coalesce(p_reason,'STK request failed'),250),
      updated_at=now(),completed_at=now()
  where id=p_payment_id and status='initiating';
$fn$;

-- Daraja does not provide a signed callback payload. The application additionally
-- protects this endpoint with a high-entropy callback URL token. This RPC verifies
-- the stored CheckoutRequestID, MerchantRequestID, amount and payer phone.
create or replace function public.process_mpesa_callback(
  p_checkout_request_id text,
  p_merchant_request_id text,
  p_result_code integer,
  p_result_description text,
  p_receipt_number text,
  p_amount numeric,
  p_phone text,
  p_payload jsonb
) returns boolean language plpgsql security definer set search_path=public as $fn$
declare
  p public.salon_payments%rowtype;
  v_total integer;
begin
  select * into p from public.salon_payments
  where checkout_request_id=p_checkout_request_id
    and merchant_request_id=p_merchant_request_id
  for update;
  if not found then return false; end if;

  -- Duplicate callbacks are harmless and never repeat appointment mutations.
  if p.status in ('succeeded','failed') then return true; end if;
  if p.status<>'pending' then return false; end if;

  if p_result_code=0 then
    if p_amount is null or p_amount<>p.amount or p_phone is null or p_phone<>p.phone_number
       or coalesce(p_receipt_number,'')='' then
      update public.salon_payments
      set status='failed',result_code=-1,
          result_description='Callback metadata did not match the initiated payment',
          callback_payload=p_payload,updated_at=now(),completed_at=now()
      where id=p.id;
      return true;
    end if;

    update public.salon_payments
    set status='succeeded',result_code=p_result_code,
        result_description=left(coalesce(p_result_description,'Success'),250),
        mpesa_receipt_number=p_receipt_number,callback_payload=p_payload,
        updated_at=now(),completed_at=now()
    where id=p.id;

    select coalesce(sum(amount),0)::integer into v_total
    from public.salon_payments
    where salon_id=p.salon_id and appointment_id=p.appointment_id and status='succeeded';

    update public.appointments
    set payment_status=case when v_total>=price then 'paid' else 'deposit_paid' end,
        status=case when status='pending' then 'confirmed' else status end,
        updated_at=now()
    where id=p.appointment_id and salon_id=p.salon_id;
  else
    update public.salon_payments
    set status='failed',result_code=p_result_code,
        result_description=left(coalesce(p_result_description,'Payment failed'),250),
        callback_payload=p_payload,updated_at=now(),completed_at=now()
    where id=p.id;
  end if;
  return true;
end;
$fn$;

revoke all on function public.create_mpesa_payment_for_salon(uuid,uuid,uuid,text,integer,text) from public,anon,authenticated;
revoke all on function public.record_mpesa_stk_request(uuid,text,text) from public,anon,authenticated;
revoke all on function public.fail_mpesa_payment(uuid,text) from public,anon,authenticated;
revoke all on function public.process_mpesa_callback(text,text,integer,text,text,numeric,text,jsonb) from public,anon,authenticated;
grant execute on function public.create_mpesa_payment_for_salon(uuid,uuid,uuid,text,integer,text) to service_role;
grant execute on function public.record_mpesa_stk_request(uuid,text,text) to service_role;
grant execute on function public.fail_mpesa_payment(uuid,text) to service_role;
grant execute on function public.process_mpesa_callback(text,text,integer,text,text,numeric,text,jsonb) to service_role;

commit;
 then raise exception 'invalid_phone'; end if;

  select * into a from public.appointments
  where id=p_appointment and salon_id=p_salon and customer_id=p_actor
  for update;
  if not found then raise exception 'not_found'; end if;
  if a.status not in ('pending','confirmed') then raise exception 'appointment_not_payable'; end if;
  if a.payment_status in ('deposit_paid','paid') then raise exception 'already_paid'; end if;

  select * into existing from public.salon_payments
  where salon_id=p_salon and customer_id=p_actor and appointment_id=p_appointment
    and idempotency_key=p_idempotency_key;
  if found then
    return query select existing.id,existing.amount,existing.status,false;
    return;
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

create or replace function public.record_mpesa_stk_request(
  p_payment_id uuid,p_merchant_request_id text,p_checkout_request_id text
) returns void language plpgsql security definer set search_path=public as $fn$
begin
  if coalesce(p_merchant_request_id,'')='' or coalesce(p_checkout_request_id,'')='' then
    raise exception 'invalid_stk_response';
  end if;
  update public.salon_payments
  set merchant_request_id=p_merchant_request_id,
      checkout_request_id=p_checkout_request_id,
      status='pending',updated_at=now()
  where id=p_payment_id and status='initiating';
  if not found then raise exception 'payment_not_initiating'; end if;
end;
$fn$;

create or replace function public.fail_mpesa_payment(
  p_payment_id uuid,p_reason text
) returns void language sql security definer set search_path=public as $fn$
  update public.salon_payments
  set status='failed',result_description=left(coalesce(p_reason,'STK request failed'),250),
      updated_at=now(),completed_at=now()
  where id=p_payment_id and status='initiating';
$fn$;

-- Daraja does not provide a signed callback payload. The application additionally
-- protects this endpoint with a high-entropy callback URL token. This RPC verifies
-- the stored CheckoutRequestID, MerchantRequestID, amount and payer phone.
create or replace function public.process_mpesa_callback(
  p_checkout_request_id text,
  p_merchant_request_id text,
  p_result_code integer,
  p_result_description text,
  p_receipt_number text,
  p_amount numeric,
  p_phone text,
  p_payload jsonb
) returns boolean language plpgsql security definer set search_path=public as $fn$
declare
  p public.salon_payments%rowtype;
  v_total integer;
begin
  select * into p from public.salon_payments
  where checkout_request_id=p_checkout_request_id
    and merchant_request_id=p_merchant_request_id
  for update;
  if not found then return false; end if;

  -- Duplicate callbacks are harmless and never repeat appointment mutations.
  if p.status in ('succeeded','failed') then return true; end if;
  if p.status<>'pending' then return false; end if;

  if p_result_code=0 then
    if p_amount is null or p_amount<>p.amount or p_phone is null or p_phone<>p.phone_number
       or coalesce(p_receipt_number,'')='' then
      update public.salon_payments
      set status='failed',result_code=-1,
          result_description='Callback metadata did not match the initiated payment',
          callback_payload=p_payload,updated_at=now(),completed_at=now()
      where id=p.id;
      return true;
    end if;

    update public.salon_payments
    set status='succeeded',result_code=p_result_code,
        result_description=left(coalesce(p_result_description,'Success'),250),
        mpesa_receipt_number=p_receipt_number,callback_payload=p_payload,
        updated_at=now(),completed_at=now()
    where id=p.id;

    select coalesce(sum(amount),0)::integer into v_total
    from public.salon_payments
    where salon_id=p.salon_id and appointment_id=p.appointment_id and status='succeeded';

    update public.appointments
    set payment_status=case when v_total>=price then 'paid' else 'deposit_paid' end,
        status=case when status='pending' then 'confirmed' else status end,
        updated_at=now()
    where id=p.appointment_id and salon_id=p.salon_id;
  else
    update public.salon_payments
    set status='failed',result_code=p_result_code,
        result_description=left(coalesce(p_result_description,'Payment failed'),250),
        callback_payload=p_payload,updated_at=now(),completed_at=now()
    where id=p.id;
  end if;
  return true;
end;
$fn$;

revoke all on function public.create_mpesa_payment_for_salon(uuid,uuid,uuid,text,integer,text) from public,anon,authenticated;
revoke all on function public.record_mpesa_stk_request(uuid,text,text) from public,anon,authenticated;
revoke all on function public.fail_mpesa_payment(uuid,text) from public,anon,authenticated;
revoke all on function public.process_mpesa_callback(text,text,integer,text,text,numeric,text,jsonb) from public,anon,authenticated;
grant execute on function public.create_mpesa_payment_for_salon(uuid,uuid,uuid,text,integer,text) to service_role;
grant execute on function public.record_mpesa_stk_request(uuid,text,text) to service_role;
grant execute on function public.fail_mpesa_payment(uuid,text) to service_role;
grant execute on function public.process_mpesa_callback(text,text,integer,text,text,numeric,text,jsonb) to service_role;

commit;
 then raise exception 'invalid_phone'; end if;

  select * into a from public.appointments
  where id=p_appointment and salon_id=p_salon and customer_id=p_actor
  for update;
  if not found then raise exception 'not_found'; end if;
  if a.status not in ('pending','confirmed') then raise exception 'appointment_not_payable'; end if;
  if a.payment_status in ('deposit_paid','paid') then raise exception 'already_paid'; end if;

  select * into existing from public.salon_payments
  where salon_id=p_salon and customer_id=p_actor and idempotency_key=p_idempotency_key;
  if found then
    return query select existing.id,existing.amount,existing.status;
    return;
  end if;

  if exists (
    select 1 from public.salon_payments p
    where p.salon_id=p_salon and p.appointment_id=p_appointment
      and p.status in ('initiating','pending')
  ) then raise exception 'payment_in_progress'; end if;

  v_amount := greatest(1,ceil(a.price * p_deposit_percent / 100.0)::integer);
  insert into public.salon_payments(
    salon_id,branch_id,appointment_id,customer_id,amount,phone_number,idempotency_key
  ) values (
    p_salon,a.branch_id,a.id,p_actor,v_amount,p_phone,p_idempotency_key
  ) returning id,public.salon_payments.amount,public.salon_payments.status
    into payment_id,amount,status;
  return next;
end;
$fn$;

create or replace function public.record_mpesa_stk_request(
  p_payment_id uuid,p_merchant_request_id text,p_checkout_request_id text
) returns void language plpgsql security definer set search_path=public as $fn$
begin
  if coalesce(p_merchant_request_id,'')='' or coalesce(p_checkout_request_id,'')='' then
    raise exception 'invalid_stk_response';
  end if;
  update public.salon_payments
  set merchant_request_id=p_merchant_request_id,
      checkout_request_id=p_checkout_request_id,
      status='pending',updated_at=now()
  where id=p_payment_id and status='initiating';
  if not found then raise exception 'payment_not_initiating'; end if;
end;
$fn$;

create or replace function public.fail_mpesa_payment(
  p_payment_id uuid,p_reason text
) returns void language sql security definer set search_path=public as $fn$
  update public.salon_payments
  set status='failed',result_description=left(coalesce(p_reason,'STK request failed'),250),
      updated_at=now(),completed_at=now()
  where id=p_payment_id and status='initiating';
$fn$;

-- Daraja does not provide a signed callback payload. The application additionally
-- protects this endpoint with a high-entropy callback URL token. This RPC verifies
-- the stored CheckoutRequestID, MerchantRequestID, amount and payer phone.
create or replace function public.process_mpesa_callback(
  p_checkout_request_id text,
  p_merchant_request_id text,
  p_result_code integer,
  p_result_description text,
  p_receipt_number text,
  p_amount numeric,
  p_phone text,
  p_payload jsonb
) returns boolean language plpgsql security definer set search_path=public as $fn$
declare
  p public.salon_payments%rowtype;
  v_total integer;
begin
  select * into p from public.salon_payments
  where checkout_request_id=p_checkout_request_id
    and merchant_request_id=p_merchant_request_id
  for update;
  if not found then return false; end if;

  -- Duplicate callbacks are harmless and never repeat appointment mutations.
  if p.status in ('succeeded','failed') then return true; end if;
  if p.status<>'pending' then return false; end if;

  if p_result_code=0 then
    if p_amount is null or p_amount<>p.amount or p_phone is null or p_phone<>p.phone_number
       or coalesce(p_receipt_number,'')='' then
      update public.salon_payments
      set status='failed',result_code=-1,
          result_description='Callback metadata did not match the initiated payment',
          callback_payload=p_payload,updated_at=now(),completed_at=now()
      where id=p.id;
      return true;
    end if;

    update public.salon_payments
    set status='succeeded',result_code=p_result_code,
        result_description=left(coalesce(p_result_description,'Success'),250),
        mpesa_receipt_number=p_receipt_number,callback_payload=p_payload,
        updated_at=now(),completed_at=now()
    where id=p.id;

    select coalesce(sum(amount),0)::integer into v_total
    from public.salon_payments
    where salon_id=p.salon_id and appointment_id=p.appointment_id and status='succeeded';

    update public.appointments
    set payment_status=case when v_total>=price then 'paid' else 'deposit_paid' end,
        status=case when status='pending' then 'confirmed' else status end,
        updated_at=now()
    where id=p.appointment_id and salon_id=p.salon_id;
  else
    update public.salon_payments
    set status='failed',result_code=p_result_code,
        result_description=left(coalesce(p_result_description,'Payment failed'),250),
        callback_payload=p_payload,updated_at=now(),completed_at=now()
    where id=p.id;
  end if;
  return true;
end;
$fn$;

revoke all on function public.create_mpesa_payment_for_salon(uuid,uuid,uuid,text,integer,text) from public,anon,authenticated;
revoke all on function public.record_mpesa_stk_request(uuid,text,text) from public,anon,authenticated;
revoke all on function public.fail_mpesa_payment(uuid,text) from public,anon,authenticated;
revoke all on function public.process_mpesa_callback(text,text,integer,text,text,numeric,text,jsonb) from public,anon,authenticated;
grant execute on function public.create_mpesa_payment_for_salon(uuid,uuid,uuid,text,integer,text) to service_role;
grant execute on function public.record_mpesa_stk_request(uuid,text,text) to service_role;
grant execute on function public.fail_mpesa_payment(uuid,text) to service_role;
grant execute on function public.process_mpesa_callback(text,text,integer,text,text,numeric,text,jsonb) to service_role;

commit;
