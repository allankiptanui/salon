\set ON_ERROR_STOP on

do $outbox$ 
declare
  v_notification uuid;
  v_job uuid;
  v_count integer;
  v_claimed integer;
  v_attempts integer;
begin
  perform set_config('request.jwt.claim.role','service_role',false);

  insert into public.notifications(user_id,salon_id,title,body,event_class)
  values('20000000-0000-0000-0000-000000000002',
    '10000000-0000-0000-0000-000000000001',
    'Outbox acceptance event','Transactional delivery test','transactional')
  returning id into v_notification;

  -- Replaying the enqueue helper for one notification must not create duplicate jobs.
  perform private.enqueue_notification_delivery_jobs_for_notification(v_notification);
  perform private.enqueue_notification_delivery_jobs_for_notification(v_notification);
  select count(*) into v_count
  from public.notification_delivery_jobs
  where notification_id=v_notification and channel='email';
  if v_count<>1 then raise exception 'duplicate_enqueue_created_multiple_jobs'; end if;

  select id into v_job
  from public.notification_delivery_jobs
  where notification_id=v_notification and channel='email';

  select count(*) into v_claimed from public.claim_notification_delivery_jobs(25);
  if v_claimed<1 then raise exception 'outbox_claim_did_not_return_due_jobs'; end if;

  if (select status from public.notification_delivery_jobs where id=v_job)<>'processing'
    or (select attempts from public.notification_delivery_jobs where id=v_job)<>1 then
    raise exception 'outbox_first_claim_state_invalid';
  end if;

  -- A live processing lease must prevent an immediate second claim.
  select count(*) into v_claimed from public.claim_notification_delivery_jobs(25);
  if (select status from public.notification_delivery_jobs where id=v_job)<>'processing'
    or (select attempts from public.notification_delivery_jobs where id=v_job)<>1 then
    raise exception 'active_outbox_lease_was_claimed_twice';
  end if;

  -- Simulate a worker crash after claim; expired lease is recovered and the job is claimable again.
  update public.notification_delivery_jobs
  set locked_at=now()-interval '11 minutes'
  where id=v_job and status='processing';
  select count(*) into v_claimed from public.claim_notification_delivery_jobs(25);
  if (select status from public.notification_delivery_jobs where id=v_job)<>'processing'
    or (select attempts from public.notification_delivery_jobs where id=v_job)<>2 then
    raise exception 'outbox_expired_lease_was_not_recovered';
  end if;

  if public.complete_notification_delivery_job(v_job,'resend-message-001')<>'sent'
    or public.complete_notification_delivery_job(v_job,'resend-message-001')<>'sent' then
    raise exception 'outbox_completion_retry_not_idempotent';
  end if;

  begin
    perform public.complete_notification_delivery_job(v_job,'different-provider-reference');
    raise exception 'expected_delivery_completion_conflict_not_raised';
  exception when others then
    if sqlerrm<>'delivery_completion_conflict' then raise; end if;
  end;

  if public.mark_notification_delivery_delivered(v_job,'resend-message-001')<>'delivered'
    or public.mark_notification_delivery_delivered(v_job,'resend-message-001')<>'delivered' then
    raise exception 'outbox_delivery_callback_retry_not_idempotent';
  end if;

  if (select status from public.notification_delivery_jobs where id=v_job)<>'delivered'
    or (select delivered_at from public.notification_delivery_jobs where id=v_job) is null
    or (select provider_reference from public.notification_delivery_jobs where id=v_job)<>'resend-message-001' then
    raise exception 'outbox_delivery_completion_state_invalid';
  end if;

  -- Duplicate provider callback event keys are stored once with a stable payload digest.
  insert into public.salon_notification_delivery_events(
    provider,provider_event_key,provider_reference,event_type,notification_delivery_job_id,payload_sha256
  ) values('resend','svix-test-event-001','resend-message-001','email.delivered',v_job,'payload-sha256-001')
  on conflict(provider,provider_event_key) do nothing;
  insert into public.salon_notification_delivery_events(
    provider,provider_event_key,provider_reference,event_type,notification_delivery_job_id,payload_sha256
  ) values('resend','svix-test-event-001','resend-message-001','email.delivered',v_job,'payload-sha256-001')
  on conflict(provider,provider_event_key) do nothing;
  if (select count(*) from public.salon_notification_delivery_events
      where provider='resend' and provider_event_key='svix-test-event-001')<>1 then
    raise exception 'duplicate_provider_callback_event_created_multiple_rows';
  end if;

  -- Exhausted processing leases become terminal failed jobs rather than remaining stranded.
  insert into public.notifications(user_id,salon_id,title,body,event_class)
  values('20000000-0000-0000-0000-000000000002',
    '10000000-0000-0000-0000-000000000001',
    'Outbox exhausted event','Lease exhaustion test','transactional')
  returning id into v_notification;
  select id into v_job from public.notification_delivery_jobs where notification_id=v_notification and channel='email';
  update public.notification_delivery_jobs
  set status='processing',attempts=max_attempts,locked_at=now()-interval '11 minutes'
  where id=v_job;
  select count(*) into v_claimed from public.claim_notification_delivery_jobs(25);
  if (select status from public.notification_delivery_jobs where id=v_job)<>'failed'
    or (select last_error from public.notification_delivery_jobs where id=v_job)<>'dispatch_lease_expired' then
    raise exception 'outbox_exhausted_lease_not_terminated';
  end if;
end;
$outbox$;

do $outbox_early_callback$
declare
 v_notification uuid;
 v_job uuid;
 v_claimed integer;
begin
 insert into public.notifications(user_id,salon_id,title,body,event_class)
 values('20000000-0000-0000-0000-000000000002',
  '10000000-0000-0000-0000-000000000001',
  'Outbox early callback','Provider callback race test','transactional')
 returning id into v_notification;
 select id into v_job from public.notification_delivery_jobs
  where notification_id=v_notification and channel='email';
 select count(*) into v_claimed from public.claim_notification_delivery_jobs(25);
 if public.mark_notification_delivery_delivered(v_job,'twilio-message-early-001')<>'delivered'
   or public.complete_notification_delivery_job(v_job,'twilio-message-early-001')<>'delivered' then
   raise exception 'outbox_early_provider_callback_not_idempotent';
 end if;
 if (select status from public.notification_delivery_jobs where id=v_job)<>'delivered'
   or (select provider_reference from public.notification_delivery_jobs where id=v_job)<>'twilio-message-early-001' then
   raise exception 'outbox_early_callback_state_invalid';
 end if;
end;
$outbox_early_callback$;

do $outbox_final$ begin
 raise notice 'SALON_OUTBOX_RELIABILITY_PASS: transactional enqueue, duplicate enqueue suppression, lease recovery, exhausted-job termination, idempotent provider completion and duplicate delivery callback handling passed.';
end $outbox_final$;
