\set ON_ERROR_STOP on
set request.jwt.claim.role='service_role';

insert into public.notification_delivery_jobs(id,salon_id,user_id,channel,status,provider_reference)
values('10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000001','email','sent','re_salon_1');
insert into public.notification_channel_preferences(salon_id,user_id,channel)
values('20000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000001','email');

select public.record_resend_webhook_event_v1(
  'evt_salon_1','email.delivered','salon@example.test','re_salon_1',repeat('a',64)
);
do $assert_salon$
begin
  if (select status from public.notification_delivery_jobs where id='10000000-0000-0000-0000-000000000001') <> 'delivered' then
    raise exception 'salon_delivery_not_committed';
  end if;
  if not exists(select 1 from public.salon_notification_delivery_events where provider_event_key='evt_salon_1' and processed_at is not null) then
    raise exception 'salon_event_ledger_not_finalized';
  end if;
  if not exists(select 1 from public.resend_webhook_events where event_id='evt_salon_1' and processed_at is not null and queue_scope='salon') then
    raise exception 'global_event_not_finalized';
  end if;
end;
$assert_salon$;

insert into public.independent_notification_delivery_jobs(id,recipient_user_id,channel,status,provider_reference)
values('10000000-0000-0000-0000-000000000002','30000000-0000-0000-0000-000000000002','email','sent','re_independent_1');
insert into public.independent_notification_delivery_jobs(id,recipient_user_id,channel,status)
values('10000000-0000-0000-0000-000000000003','30000000-0000-0000-0000-000000000002','email','queued');
insert into public.independent_notification_preferences(user_id,email_enabled)
values('30000000-0000-0000-0000-000000000002',true);

select public.record_resend_webhook_event_v1(
  'evt_independent_1','email.bounced','person@example.test','re_independent_1',repeat('b',64)
);
do $assert_independent$
begin
  if (select status from public.independent_notification_delivery_jobs where id='10000000-0000-0000-0000-000000000002') <> 'failed' then
    raise exception 'independent_delivery_not_failed';
  end if;
  if (select status from public.independent_notification_delivery_jobs where id='10000000-0000-0000-0000-000000000003') <> 'suppressed' then
    raise exception 'independent_pending_email_not_suppressed';
  end if;
  if (select email_enabled from public.independent_notification_preferences where user_id='30000000-0000-0000-0000-000000000002') is distinct from false then
    raise exception 'independent_preference_not_disabled';
  end if;
  if (select reason from public.email_suppressions where email='person@example.test') <> 'hard_bounce' then
    raise exception 'global_hard_bounce_suppression_missing';
  end if;
  if not exists(select 1 from public.independent_notification_delivery_events where provider_event_key='evt_independent_1' and processed_at is not null) then
    raise exception 'independent_event_ledger_not_finalized';
  end if;
end;
$assert_independent$;

-- Callback arrives before the guest queue stores the provider reference.
select public.record_resend_webhook_event_v1(
  'evt_guest_1','email.delivered','guest@example.test','re_guest_1',repeat('c',64)
);
do $assert_pending$
begin
  if (select processed_at from public.resend_webhook_events where event_id='evt_guest_1') is not null then
    raise exception 'unmatched_event_should_remain_pending';
  end if;
end;
$assert_pending$;
insert into public.guest_notification_delivery_jobs(id,channel,status,provider_reference)
values('10000000-0000-0000-0000-000000000004','email','sent','re_guest_1');
select public.replay_resend_webhook_events_v1('re_guest_1');
do $assert_guest$
begin
  if (select status from public.guest_notification_delivery_jobs where id='10000000-0000-0000-0000-000000000004') <> 'delivered' then
    raise exception 'guest_pending_callback_not_replayed';
  end if;
  if (select processed_at from public.resend_webhook_events where event_id='evt_guest_1') is null then
    raise exception 'guest_callback_not_finalized';
  end if;
end;
$assert_guest$;

-- Exact retries are idempotent; event-key reuse with a different payload is rejected.
select public.record_resend_webhook_event_v1(
  'evt_salon_1','email.delivered','salon@example.test','re_salon_1',repeat('a',64)
);
do $assert_duplicate$
begin
  begin
    perform public.record_resend_webhook_event_v1(
      'evt_salon_1','email.delivered','salon@example.test','re_salon_1',repeat('d',64)
    );
    raise exception 'event_key_reuse_was_accepted';
  exception when others then
    if sqlerrm not like '%provider_event_key_conflict%' then raise; end if;
  end;
end;
$assert_duplicate$;

-- An ambiguous provider reference must not mutate either queue.
insert into public.notification_delivery_jobs(id,salon_id,user_id,channel,status,provider_reference)
values('10000000-0000-0000-0000-000000000005','20000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000001','email','sent','re_ambiguous');
insert into public.guest_notification_delivery_jobs(id,channel,status,provider_reference)
values('10000000-0000-0000-0000-000000000006','email','sent','re_ambiguous');
do $assert_ambiguous$
begin
  begin
    perform public.record_resend_webhook_event_v1(
      'evt_ambiguous_1','email.failed','ambiguous@example.test','re_ambiguous',repeat('e',64)
    );
    raise exception 'ambiguous_reference_was_accepted';
  exception when others then
    if sqlerrm not like '%provider_reference_not_unique%' then raise; end if;
  end;
  if (select status from public.notification_delivery_jobs where id='10000000-0000-0000-0000-000000000005') <> 'sent'
    or (select status from public.guest_notification_delivery_jobs where id='10000000-0000-0000-0000-000000000006') <> 'sent' then
    raise exception 'ambiguous_reference_mutated_queue';
  end if;
end;
$assert_ambiguous$;

do $assert_acl$
begin
  if has_function_privilege('anon','public.record_resend_webhook_event_v1(text,text,text,text,text)','execute') then
    raise exception 'anon_can_execute_record_rpc';
  end if;
  if not has_function_privilege('service_role','public.record_resend_webhook_event_v1(text,text,text,text,text)','execute') then
    raise exception 'service_role_cannot_execute_record_rpc';
  end if;
end;
$assert_acl$;

select 'resend_callback_atomicity_acceptance_passed' as result;
