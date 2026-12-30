-- Rollback-only acceptance of the production provider-agnostic payment ledger.
-- Runs against the production migrations on an isolated PostgreSQL service.
-- All actors and bookings are deterministic synthetic fixtures; no gateway is called.
-- M-Pesa is deliberately not enabled or referenced.

begin;

do $test$
declare
  v_actor uuid := '00000000-0000-0000-0000-000000000101';
  v_provider uuid := '10000000-0000-0000-0000-000000000101';
  v_appointment uuid := '20000000-0000-0000-0000-000000000101';
  v_intent uuid;
  v_payment uuid;
  v_settlement uuid;
  v_refund uuid;
  v_webhook uuid;
  v_status text;
  v_events integer;
begin
  insert into public.profiles(id,role) values(v_actor,'customer');
  insert into public.provider_accounts(id,provider_type) values(v_provider,'independent');
  insert into public.independent_appointments(
    id,provider_account_id,customer_id,currency_code,status
  ) values(v_appointment,v_provider,v_actor,'KES','confirmed');

  perform set_config('request.jwt.claim.sub',v_actor::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',v_actor,'role','service_role')::text,true);
  perform set_config('role','service_role',true);

  insert into public.independent_appointment_payment_intents(
    appointment_id,provider_account_id,customer_id,payment_provider,payment_method,
    payment_purpose,amount_minor,currency_code,idempotency_key,created_by
  ) values(
    v_appointment,v_provider,v_actor,'test_gateway','test_method',
    'full',250000,'KES','acceptance-ledger-0001',v_actor
  ) returning id into v_intent;

  insert into public.independent_appointment_payments(
    payment_intent_id,appointment_id,provider_account_id,customer_id,
    payment_provider,provider_transaction_id,amount_minor,currency_code,status
  ) values(
    v_intent,v_appointment,v_provider,v_actor,
    'test_gateway','acceptance-transaction-0001',250000,'KES','pending'
  ) returning id into v_payment;

  select status into v_status
  from public.independent_appointment_payment_intents where id=v_intent;
  if v_status <> 'processing' then
    raise exception 'pending_capture_did_not_sync_intent_to_processing: %',v_status;
  end if;

  update public.independent_appointment_payments
  set status='succeeded' where id=v_payment;

  select status into v_status
  from public.independent_appointment_payment_intents where id=v_intent;
  if v_status <> 'succeeded' then
    raise exception 'successful_capture_did_not_sync_intent: %',v_status;
  end if;

  if not exists (
    select 1 from public.independent_appointment_payments
    where id=v_payment and captured_at is not null
  ) then raise exception 'successful_capture_timestamp_missing'; end if;

  insert into public.independent_provider_settlements(
    payment_id,appointment_id,provider_account_id,gross_minor,commission_minor,
    provider_net_minor,currency_code,created_by
  ) values(v_payment,v_appointment,v_provider,250000,25000,225000,'KES',v_actor)
  returning id into v_settlement;

  update public.independent_provider_settlements set status='eligible' where id=v_settlement;
  update public.independent_provider_settlements
  set status='paid',settlement_reference='acceptance-settlement-0001'
  where id=v_settlement;

  if not exists (
    select 1 from public.independent_provider_settlements
    where id=v_settlement and status='paid' and paid_at is not null
      and provider_net_minor=225000
  ) then raise exception 'provider_settlement_snapshot_failed'; end if;

  insert into public.independent_appointment_refunds(
    payment_id,appointment_id,provider_account_id,customer_id,amount_minor,
    currency_code,reason,requested_by
  ) values(
    v_payment,v_appointment,v_provider,v_actor,250000,'KES',
    'Rollback-only transactional acceptance',v_actor
  ) returning id into v_refund;

  update public.independent_appointment_refunds set status='processing' where id=v_refund;
  update public.independent_appointment_refunds
  set status='succeeded',provider_refund_reference='acceptance-refund-0001'
  where id=v_refund;
  update public.independent_provider_settlements set status='reversed' where id=v_settlement;

  begin
    insert into public.independent_appointment_refunds(
      payment_id,appointment_id,provider_account_id,customer_id,amount_minor,
      currency_code,reason,requested_by
    ) values(
      v_payment,v_appointment,v_provider,v_actor,1,'KES',
      'Must exceed refundable balance',v_actor
    );
    raise exception 'refund_over_capture_was_accepted';
  exception when others then
    if sqlerrm='refund_over_capture_was_accepted' then raise; end if;
    if sqlerrm <> 'refund_exceeds_remaining_captured_amount' then raise; end if;
  end;

  insert into public.independent_payment_webhook_inbox(
    payment_provider,provider_event_id,event_type,payload_sha256,
    redacted_payload,signature_verified
  ) values(
    'test_gateway','acceptance-event-0001','payment.succeeded',repeat('a',64),
    jsonb_build_object('amount_minor',250000,'currency','KES'),true
  ) returning id into v_webhook;

  update public.independent_payment_webhook_inbox
  set processing_status='processing' where id=v_webhook;
  update public.independent_payment_webhook_inbox
  set processing_status='processed' where id=v_webhook;

  begin
    insert into public.independent_payment_webhook_inbox(
      payment_provider,provider_event_id,event_type,payload_sha256,
      redacted_payload,signature_verified
    ) values(
      'test_gateway','acceptance-event-0001','payment.succeeded',repeat('a',64),
      jsonb_build_object('amount_minor',250000,'currency','KES'),true
    );
    raise exception 'duplicate_webhook_event_was_accepted';
  exception when unique_violation then null;
  end;

  begin
    insert into public.independent_payment_webhook_inbox(
      payment_provider,provider_event_id,event_type,payload_sha256,
      redacted_payload,signature_verified
    ) values(
      'test_gateway','acceptance-event-unverified','payment.succeeded',repeat('b',64),
      '{}'::jsonb,false
    );
    raise exception 'unverified_webhook_was_persisted';
  exception when others then
    if sqlerrm='unverified_webhook_was_persisted' then raise; end if;
    if sqlerrm <> 'unverified_payment_webhook_cannot_be_persisted' then raise; end if;
  end;

  select count(*) into v_events
  from public.independent_appointment_payment_events
  where appointment_id=v_appointment;
  if v_events < 10 then raise exception 'payment_ledger_audit_event_count_too_low: %',v_events; end if;

  begin
    update public.independent_appointment_payment_events
    set event_type='tampered'
    where appointment_id=v_appointment;
    raise exception 'payment_audit_event_mutation_was_allowed';
  exception when others then
    if sqlerrm='payment_audit_event_mutation_was_allowed' then raise; end if;
    if sqlerrm not like '%append-only%' then raise; end if;
  end;

  if has_table_privilege('authenticated','public.independent_appointment_payment_intents','select')
     or has_table_privilege('authenticated','public.independent_appointment_payments','select')
     or has_table_privilege('authenticated','public.independent_payment_webhook_inbox','select') then
    raise exception 'client_role_has_direct_payment_ledger_read_access';
  end if;
end
$test$;

rollback;
select 'PASS — capture synchronization, settlement, refund ceiling, webhook signature/idempotency, immutable audit and private ledger ACL; all fixtures rolled back' as result;
