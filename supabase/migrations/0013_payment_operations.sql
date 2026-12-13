-- 0013: callback delivery recovery, in-salon balance settlement and refund ledgering.
-- Apply after 0012 in staging. Refund RPC records a refund already completed through
-- Safaricom or the salon's approved payment channel; it does not initiate a reversal.
begin;

-- A newly created unpaid booking holds its slot for ten minutes. The expiry
-- is processed on availability/booking/payment requests, so no cron is required.
alter table public.appointments
  add column if not exists payment_hold_expires_at timestamptz;

create or replace function public.manage_appointment_payment_hold()
returns trigger language plpgsql set search_path=public as $fn$
begin
  if tg_op='INSERT' then
    if new.status='pending' and new.payment_status='unpaid' then
      new.payment_hold_expires_at:=coalesce(new.payment_hold_expires_at,now()+interval '10 minutes');
    end if;
  else
    if new.payment_status in ('deposit_paid','paid') or new.status in ('confirmed','completed','cancelled','no_show') then
      new.payment_hold_expires_at:=null;
    end if;
    if old.payment_hold_expires_at is not null
       and old.status='pending' and new.status='confirmed'
       and new.payment_status='unpaid' then
      raise exception 'deposit_required';
    end if;
  end if;
  return new;
end;
$fn$;

drop trigger if exists appointments_payment_hold on public.appointments;
create trigger appointments_payment_hold
before insert or update on public.appointments
for each row execute function public.manage_appointment_payment_hold();

create function public.expire_unpaid_appointment_holds(
  p_actor uuid,p_salon uuid
) returns integer language plpgsql security definer set search_path=public as $fn$
declare v_count integer:=0; v_expired record;
begin
  if not exists(select 1 from public.profiles where id=p_actor and suspended_at is null and deleted_at is null)
     or not (
       exists(select 1 from public.salon_customers where salon_id=p_salon and customer_id=p_actor and active)
       or public.has_salon_membership(p_actor,p_salon,array['owner','admin','manager','staff'])
     ) then raise exception 'forbidden'; end if;

  for v_expired in
    update public.appointments a
    set status='cancelled',updated_at=now()
    where a.salon_id=p_salon and a.status='pending' and a.payment_status='unpaid'
      and a.payment_hold_expires_at is not null and a.payment_hold_expires_at<=now()
      and not exists(
        select 1 from public.salon_payments p
        where p.salon_id=a.salon_id and p.appointment_id=a.id
          and p.status in ('initiating','pending','succeeded')
      )
    returning a.id,a.customer_id
  loop
    v_count:=v_count+1;
    insert into public.notifications(user_id,salon_id,title,body)
    values(v_expired.customer_id,p_salon,'Booking hold expired',
      'Your booking was released because the 30% deposit was not received within 10 minutes.');
    insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id)
    values(p_actor,p_salon,'appointment.payment_hold_expired','appointment',v_expired.id::text);
  end loop;
  return v_count;
end;
$fn$;

-- Daraja callbacks can arrive before the STK response IDs have been persisted.
-- Keep the callback durably and replay it when record_mpesa_stk_request stores those IDs.
create table public.mpesa_callback_inbox (
  id bigint generated always as identity primary key,
  checkout_request_id text not null,
  merchant_request_id text not null,
  payload jsonb not null,
  received_at timestamptz not null default now(),
  processed_at timestamptz,
  last_error text,
  constraint mpesa_callback_inbox_provider_ids_uq unique(checkout_request_id,merchant_request_id)
);
alter table public.mpesa_callback_inbox enable row level security;
revoke all on public.mpesa_callback_inbox from public,anon,authenticated;
grant all on public.mpesa_callback_inbox to service_role;

create or replace function public.store_mpesa_callback_for_later(
  p_checkout_request_id text,p_merchant_request_id text,p_payload jsonb
) returns void language plpgsql security definer set search_path=public as $fn$
begin
  if coalesce(p_checkout_request_id,'')='' or coalesce(p_merchant_request_id,'')=''
     or p_payload is null then raise exception 'invalid_callback'; end if;
  insert into public.mpesa_callback_inbox(checkout_request_id,merchant_request_id,payload)
  values(p_checkout_request_id,p_merchant_request_id,p_payload)
  on conflict(checkout_request_id,merchant_request_id) do update
    set payload=excluded.payload,received_at=now()
    where public.mpesa_callback_inbox.processed_at is null;
end;
$fn$;

create or replace function public.replay_pending_mpesa_callback(
  p_checkout_request_id text,p_merchant_request_id text
) returns boolean language plpgsql security definer set search_path=public as $fn$
declare
  v_event public.mpesa_callback_inbox%rowtype;
  v_callback jsonb;
  v_items jsonb;
  v_result_code integer;
  v_result_desc text;
  v_amount numeric;
  v_phone text;
  v_receipt text;
  v_ok boolean;
begin
  select * into v_event from public.mpesa_callback_inbox
  where checkout_request_id=p_checkout_request_id
    and merchant_request_id=p_merchant_request_id for update;
  if not found then return false; end if;
  if v_event.processed_at is not null then return true; end if;

  v_callback:=v_event.payload #> '{Body,stkCallback}';
  if v_callback is null then
    update public.mpesa_callback_inbox set last_error='invalid_callback_payload' where id=v_event.id;
    return false;
  end if;
  v_result_code:=nullif(v_callback->>'ResultCode','')::integer;
  v_result_desc:=v_callback->>'ResultDesc';
  v_items:=coalesce(v_callback #> '{CallbackMetadata,Item}','[]'::jsonb);

  select nullif(x->>'Value','')::numeric into v_amount from jsonb_array_elements(v_items) x
    where x->>'Name'='Amount' limit 1;
  select x->>'Value' into v_receipt from jsonb_array_elements(v_items) x
    where x->>'Name'='MpesaReceiptNumber' limit 1;
  select x->>'Value' into v_phone from jsonb_array_elements(v_items) x
    where x->>'Name'='PhoneNumber' limit 1;

  v_ok:=public.process_mpesa_callback(
    p_checkout_request_id,p_merchant_request_id,v_result_code,v_result_desc,
    v_receipt,nullif(v_amount::text,'')::numeric,v_phone,v_event.payload
  );
  if v_ok then
    update public.mpesa_callback_inbox
    set processed_at=now(),last_error=null where id=v_event.id;
  else
    update public.mpesa_callback_inbox
    set last_error='payment_reference_not_ready' where id=v_event.id;
  end if;
  return v_ok;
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

  -- A callback that arrived before the STK response was saved is now replayed.
  perform public.replay_pending_mpesa_callback(p_checkout_request_id,p_merchant_request_id);
end;
$fn$;

-- Expand the ledger for in-salon settlement. The online deposit remains M-Pesa.
alter table public.salon_payments alter column phone_number drop not null;
alter table public.salon_payments drop constraint if exists salon_payments_provider_check;
alter table public.salon_payments add constraint salon_payments_provider_check
  check(provider in ('mpesa','cash','card'));
alter table public.salon_payments drop constraint if exists salon_payments_status_check;
alter table public.salon_payments add constraint salon_payments_status_check
  check(status in ('initiating','pending','succeeded','failed','refunded'));
alter table public.salon_payments
  add column if not exists refund_reference text,
  add column if not exists refund_reason text,
  add column if not exists refunded_by uuid references public.profiles(id),
  add column if not exists refunded_at timestamptz;

create function public.record_salon_balance_payment(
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
  if p_method not in ('cash','card','mpesa') then raise exception 'invalid_payment_method'; end if;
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

-- This records a refund that has already been executed externally. It never claims
-- that Safaricom has reversed money merely because an application row was updated.
create function public.record_salon_payment_refund(
  p_actor uuid,p_salon uuid,p_payment_id uuid,p_reason text,p_refund_reference text
) returns void language plpgsql security definer set search_path=public as $fn$
declare p public.salon_payments%rowtype; v_paid integer; v_refunded boolean;
begin
  if not public.has_salon_membership(p_actor,p_salon,array['owner','admin']) then
    raise exception 'forbidden';
  end if;
  if length(trim(coalesce(p_reason,'')))<5 or length(p_reason)>500
     or length(trim(coalesce(p_refund_reference,'')))<3 or length(p_refund_reference)>100 then
    raise exception 'invalid_refund_details';
  end if;
  select * into p from public.salon_payments
  where id=p_payment_id and salon_id=p_salon for update;
  if not found then raise exception 'not_found'; end if;
  if p.status='refunded' then return; end if;
  if p.status<>'succeeded' then raise exception 'payment_not_refundable'; end if;

  update public.salon_payments set status='refunded',refund_reason=trim(p_reason),
    refund_reference=trim(p_refund_reference),refunded_by=p_actor,refunded_at=now(),
    updated_at=now() where id=p.id;

  select coalesce(sum(sp.amount),0)::integer into v_paid
  from public.salon_payments sp
  where sp.salon_id=p_salon and sp.appointment_id=p.appointment_id and sp.status='succeeded';
  select exists(select 1 from public.salon_payments
    where salon_id=p_salon and appointment_id=p.appointment_id and status='refunded')
    into v_refunded;
  update public.appointments set payment_status=case
      when v_paid>=price then 'paid'
      when v_paid>0 then 'deposit_paid'
      when v_refunded then 'refunded'
      else 'unpaid' end,
    updated_at=now()
  where id=p.appointment_id and salon_id=p_salon;

  insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id,meta)
  values(p_actor,p_salon,'payment.refund.recorded','payment',p.id::text,
    jsonb_build_object('appointment_id',p.appointment_id,'amount',p.amount,
      'reason',p_reason,'refund_reference',p_refund_reference));
end;
$fn$;

revoke all on function public.expire_unpaid_appointment_holds(uuid,uuid) from public,anon,authenticated;
revoke all on function public.store_mpesa_callback_for_later(text,text,jsonb) from public,anon,authenticated;
revoke all on function public.replay_pending_mpesa_callback(text,text) from public,anon,authenticated;
revoke all on function public.record_mpesa_stk_request(uuid,text,text) from public,anon,authenticated;
revoke all on function public.record_salon_balance_payment(uuid,uuid,uuid,text,text,text) from public,anon,authenticated;
revoke all on function public.record_salon_payment_refund(uuid,uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function public.expire_unpaid_appointment_holds(uuid,uuid) to service_role;
grant execute on function public.store_mpesa_callback_for_later(text,text,jsonb) to service_role;
grant execute on function public.replay_pending_mpesa_callback(text,text) to service_role;
grant execute on function public.record_mpesa_stk_request(uuid,text,text) to service_role;
grant execute on function public.record_salon_balance_payment(uuid,uuid,uuid,text,text,text) to service_role;
grant execute on function public.record_salon_payment_refund(uuid,uuid,uuid,text,text) to service_role;

commit;
