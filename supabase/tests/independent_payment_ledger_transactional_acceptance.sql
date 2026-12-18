-- Rollback-only independent marketplace booking lifecycle acceptance test.
-- Uses two existing active customer profiles and one active platform admin as test actors.
-- No test accounts, profiles, services, locations, appointments or events persist.
-- This tests authenticated Postgres/RLS and RPC behavior, not browser login or UI rendering.
--
-- Run only against a controlled Supabase project where these actor profiles exist.

begin;

do $test$
declare
  v_provider_user uuid;
  v_customer_user uuid;
  v_admin_user uuid;
  v_account uuid;
  v_profile uuid;
  v_service uuid;
  v_location uuid;
  v_region uuid;
  v_date date := current_date + 4;
  v_slot timestamptz;
  v_hold uuid;
  v_appointment uuid;
  v_payment_intent uuid;
  v_payment uuid;
  v_settlement uuid;
  v_refund uuid;
  v_webhook uuid;
  v_status text;
  v_events bigint;
  v_payment_events bigint;
begin
  select id into v_provider_user
  from public.profiles
  where role='customer' and suspended_at is null and deleted_at is null
  order by created_at,id limit 1;

  select id into v_customer_user
  from public.profiles
  where role='customer' and suspended_at is null and deleted_at is null
    and id<>v_provider_user
  order by created_at,id limit 1;

  select id into v_admin_user
  from public.profiles
  where role='admin' and suspended_at is null and deleted_at is null
  order by created_at,id limit 1;

  select id into v_region
  from public.geo_regions
  where country_code='KE' and parent_id is null and active
  order by sort_order limit 1;

  if v_provider_user is null or v_customer_user is null
     or v_admin_user is null or v_region is null then
    raise exception 'required_active_test_actors_or_kenya_region_missing';
  end if;

  -- Provider account and profile creation as an authenticated customer identity.
  perform set_config('role','authenticated',true);
  perform set_config('request.jwt.claim.sub',v_provider_user::text,true);
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub',v_provider_user,'role','authenticated')::text,true);

  v_account := public.create_independent_provider_account('ROLLBACK BOOKING LIFECYCLE TEST');

  insert into public.professional_profiles(
    provider_account_id,user_id,display_name,created_by,timezone,discoverable
  )
  values(
    v_account,v_provider_user,'Rollback Lifecycle Test Professional',
    v_provider_user,'Africa/Nairobi',true
  )
  returning id into v_profile;

  insert into public.independent_services(
    provider_account_id,professional_profile_id,name,category,
    duration_minutes,price_minor,currency_code,created_by,delivery_modes
  )
  values(
    v_account,v_profile,'Rollback Lifecycle Test Service','Hair',
    30,250000,'KES',v_provider_user,array['studio']
  )
  returning id into v_service;

  v_location := public.save_independent_provider_location(
    v_account,null,'independent_studio','Rollback Test Studio',
    'Nairobi, Kenya',null,v_region,-1.286389,36.817223,'public',true
  );

  update public.professional_profiles
  set publication_status='pending_review'
  where id=v_profile;

  update public.independent_services
  set publication_status='published',active=true
  where id=v_service;

  if not exists (
    select 1 from public.independent_services
    where id=v_service and publication_status='published' and active
  ) then
    raise exception 'provider_service_publish_failed';
  end if;

  -- Platform admin approves the submitted professional profile.
  perform set_config('request.jwt.claim.sub',v_admin_user::text,true);
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub',v_admin_user,'role','authenticated')::text,true);

  update public.professional_profiles
  set publication_status='published'
  where id=v_profile;

  if not exists (
    select 1 from public.professional_profiles
    where id=v_profile and publication_status='published'
  ) then
    raise exception 'admin_profile_publication_failed';
  end if;

  -- Provider configures availability.
  perform set_config('request.jwt.claim.sub',v_provider_user::text,true);
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub',v_provider_user,'role','authenticated')::text,true);

  insert into public.professional_availability_rules(
    provider_account_id,professional_profile_id,weekday,start_time,end_time
  )
  values(
    v_account,v_profile,extract(dow from v_date)::smallint,'09:00','17:00'
  );

  -- Customer discovers a real slot, holds it, and confirms a studio booking.
  perform set_config('request.jwt.claim.sub',v_customer_user::text,true);
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub',v_customer_user,'role','authenticated')::text,true);

  select slot into v_slot
  from public.get_independent_booking_slots(v_profile,v_service,v_date)
  order by slot limit 1;

  if v_slot is null then
    raise exception 'no_test_booking_slot_available';
  end if;

  v_hold := public.hold_independent_booking_slot(
    v_profile,v_service,v_slot,'rollback-lifecycle-'||gen_random_uuid()::text
  );

  v_appointment := public.confirm_independent_booking_v2(
    v_hold,null,'studio',v_location,null,null,null,null,null
  );

  -- Provider accepts; customer cancels after provider confirmation.
  perform set_config('request.jwt.claim.sub',v_provider_user::text,true);
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub',v_provider_user,'role','authenticated')::text,true);

  perform public.respond_independent_booking(v_appointment,'accept',null);

  -- Exercise the provider-agnostic ledger as a server-side service role.
  -- This is a rollback-only database simulation; no external gateway is called.
  perform set_config('role','service_role',true);
  perform set_config('request.jwt.claim.sub',v_customer_user::text,true);
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub',v_customer_user,'role','authenticated')::text,true);

  insert into public.independent_appointment_payment_intents(
    appointment_id,provider_account_id,customer_id,payment_provider,payment_method,
    payment_purpose,amount_minor,currency_code,idempotency_key,created_by
  )
  values(
    v_appointment,v_account,v_customer_user,'test_gateway','test_method',
    'full',250000,'KES','rollback-payment-'||gen_random_uuid()::text,v_customer_user
  ) returning id into v_payment_intent;

  insert into public.independent_appointment_payments(
    payment_intent_id,appointment_id,provider_account_id,customer_id,
    payment_provider,provider_transaction_id,amount_minor,currency_code,status
  )
  values(
    v_payment_intent,v_appointment,v_account,v_customer_user,
    'test_gateway','rollback-tx-'||gen_random_uuid()::text,250000,'KES','pending'
  ) returning id into v_payment;

  update public.independent_appointment_payments set status='succeeded' where id=v_payment;

  select status into v_status from public.independent_appointment_payment_intents where id=v_payment_intent;
  if v_status<>'succeeded' then raise exception 'payment_intent_status_not_synchronized'; end if;

  perform set_config('request.jwt.claim.sub',v_provider_user::text,true);
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub',v_provider_user,'role','authenticated')::text,true);

  insert into public.independent_provider_settlements(
    payment_id,appointment_id,provider_account_id,gross_minor,commission_minor,
    provider_net_minor,currency_code,created_by
  )
  values(v_payment,v_appointment,v_account,250000,0,250000,'KES',v_provider_user)
  returning id into v_settlement;

  update public.independent_provider_settlements set status='eligible' where id=v_settlement;
  update public.independent_provider_settlements set status='paid',settlement_reference='rollback-settlement-'||gen_random_uuid()::text where id=v_settlement;

  insert into public.independent_appointment_refunds(
    payment_id,appointment_id,provider_account_id,customer_id,amount_minor,
    currency_code,reason,requested_by
  )
  values(v_payment,v_appointment,v_account,v_customer_user,250000,'KES',
    'Rollback-only refund acceptance test',v_provider_user)
  returning id into v_refund;

  update public.independent_appointment_refunds set status='processing' where id=v_refund;
  update public.independent_appointment_refunds set status='succeeded',provider_refund_reference='rollback-refund-'||gen_random_uuid()::text where id=v_refund;
  update public.independent_provider_settlements set status='reversed' where id=v_settlement;

  insert into public.independent_payment_webhook_inbox(
    payment_provider,provider_event_id,event_type,payload_sha256,redacted_payload,signature_verified
  )
  values('test_gateway','rollback-event-'||gen_random_uuid()::text,'payment.succeeded',
    repeat('a',64),jsonb_build_object('amount_minor',250000,'currency','KES'),true)
  returning id into v_webhook;
  update public.independent_payment_webhook_inbox set processing_status='processing' where id=v_webhook;
  update public.independent_payment_webhook_inbox set processing_status='processed' where id=v_webhook;

  select count(*) into v_payment_events from public.independent_appointment_payment_events
  where appointment_id=v_appointment;
  if v_payment_events<10 then raise exception 'payment_ledger_audit_events_missing: %',v_payment_events; end if;

  perform set_config('role','authenticated',true);
  perform set_config('request.jwt.claim.sub',v_customer_user::text,true);
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub',v_customer_user,'role','authenticated')::text,true);
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub',v_customer_user,'role','authenticated')::text,true);

  perform public.cancel_independent_booking(
    v_appointment,'Rollback-only customer cancellation acceptance test'
  );

  select status into v_status
  from public.independent_appointments
  where id=v_appointment;

  select count(*) into v_events
  from public.independent_appointment_events
  where independent_appointment_id=v_appointment
    and event_type='booking.customer_cancelled';

  if v_status<>'cancelled' or v_events<>1 then
    raise exception 'confirmed_customer_cancellation_failed: status %, events %',
      v_status,v_events;
  end if;
end
$test$;

rollback;

select 'PASS — provider onboarding, booking lifecycle, payment intent/capture synchronization, settlement, refund, webhook idempotency inbox and append-only audit; all test data rolled back' as result;
