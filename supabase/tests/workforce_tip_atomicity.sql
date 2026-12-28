\set ON_ERROR_STOP on
insert into public.profiles(id,role) values
 ('20000000-0000-0000-0000-000000000003','customer'),
 ('20000000-0000-0000-0000-000000000004','manager')
on conflict(id) do update set role=excluded.role;
insert into public.salon_memberships(salon_id,user_id,role,active)
values('10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000004','manager',true);
insert into public.salon_branch_assignments(salon_id,branch_id,user_id,active)
values('10000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000004',true);
insert into public.salon_customers(salon_id,customer_id,active)
values('10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000003',true);
insert into public.appointments(id,salon_id,branch_id,customer_id,staff_id,status)
values('60000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001',
 '30000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000003',
 '20000000-0000-0000-0000-000000000002','completed');

-- Submission: audit failure and notification failure must roll back the tip row.
select set_config('fixture.fail_audit','on',false);
do $$ begin
  perform public.submit_customer_tip_for_salon(
   '20000000-0000-0000-0000-000000000003','10000000-0000-0000-0000-000000000001',
   '60000000-0000-0000-0000-000000000001',500,'tip-submit-key-001');
  raise exception 'expected_tip_submission_audit_failure_not_raised';
exception when others then
  if sqlerrm<>'injected_audit_failure' then raise; end if;
end $$;
select set_config('fixture.fail_audit','off',false);
do $$ begin
 if exists(select 1 from public.appointment_tips) then raise exception 'tip_submission_audit_failure_did_not_rollback'; end if;
end $$;

select set_config('fixture.fail_notification','on',false);
do $$ begin
  perform public.submit_customer_tip_for_salon(
   '20000000-0000-0000-0000-000000000003','10000000-0000-0000-0000-000000000001',
   '60000000-0000-0000-0000-000000000001',500,'tip-submit-key-001');
  raise exception 'expected_tip_submission_notification_failure_not_raised';
exception when others then
  if sqlerrm<>'injected_notification_failure' then raise; end if;
end $$;
select set_config('fixture.fail_notification','off',false);
do $$ begin
 if exists(select 1 from public.appointment_tips) then raise exception 'tip_submission_notification_failure_did_not_rollback'; end if;
end $$;

-- Successful submission and same-payload retry return the same tip.
do $replay$ declare v_submitted uuid; v_retried uuid; begin
 v_submitted:=public.submit_customer_tip_for_salon(
  '20000000-0000-0000-0000-000000000003','10000000-0000-0000-0000-000000000001',
  '60000000-0000-0000-0000-000000000001',500,'tip-submit-key-001');
 v_retried:=public.submit_customer_tip_for_salon(
  '20000000-0000-0000-0000-000000000003','10000000-0000-0000-0000-000000000001',
  '60000000-0000-0000-0000-000000000001',500,'tip-submit-key-001');
 if v_submitted<>v_retried then raise exception 'tip_submission_retry_returned_different_id'; end if;
 if (select count(*) from public.appointment_tips)<>1 then raise exception 'tip_submission_duplicate_row'; end if;
end $replay$;

do $$ begin
  perform public.submit_customer_tip_for_salon(
   '20000000-0000-0000-0000-000000000003','10000000-0000-0000-0000-000000000001',
   '60000000-0000-0000-0000-000000000001',600,'tip-submit-key-001');
  raise exception 'expected_tip_submission_payload_conflict_not_raised';
exception when others then
  if sqlerrm<>'tip_submission_idempotency_conflict' then raise; end if;
end $$;

-- Reconciliation failure injection must preserve pending state and omit its audit event.
select set_config('fixture.fail_audit','on',false);
do $$ begin
  perform public.reconcile_customer_tip_for_salon(
   '20000000-0000-0000-0000-000000000004','10000000-0000-0000-0000-000000000001',
   (select id from public.appointment_tips limit 1),'tip-reconcile-key-001');
  raise exception 'expected_tip_reconcile_audit_failure_not_raised';
exception when others then
  if sqlerrm<>'injected_audit_failure' then raise; end if;
end $$;
select set_config('fixture.fail_audit','off',false);
do $$ begin
 if (select status from public.appointment_tips limit 1)<>'pending' then raise exception 'tip_reconcile_audit_failure_did_not_rollback'; end if;
end $$;

select set_config('fixture.fail_notification','on',false);
do $$ begin
  perform public.reconcile_customer_tip_for_salon(
   '20000000-0000-0000-0000-000000000004','10000000-0000-0000-0000-000000000001',
   (select id from public.appointment_tips limit 1),'tip-reconcile-key-001');
  raise exception 'expected_tip_reconcile_notification_failure_not_raised';
exception when others then
  if sqlerrm<>'injected_notification_failure' then raise; end if;
end $$;
select set_config('fixture.fail_notification','off',false);
do $$ begin
 if (select status from public.appointment_tips limit 1)<>'pending' then raise exception 'tip_reconcile_notification_failure_did_not_rollback'; end if;
end $$;

select public.reconcile_customer_tip_for_salon(
 '20000000-0000-0000-0000-000000000004','10000000-0000-0000-0000-000000000001',
 (select id from public.appointment_tips limit 1),'tip-reconcile-key-001');
select public.reconcile_customer_tip_for_salon(
 '20000000-0000-0000-0000-000000000004','10000000-0000-0000-0000-000000000001',
 (select id from public.appointment_tips limit 1),'tip-reconcile-key-001');
do $$ begin
 if (select status from public.appointment_tips limit 1)<>'reconciled'
   or (select count(*) from public.audit_logs where action='tip.reconciled')<>1
   or (select count(*) from public.notifications where title='Tip record reconciled')<>1 then
   raise exception 'tip_reconciliation_idempotency_assertion_failed';
 end if;
end $$;

-- Payout failure injection must preserve reconciled state and roll back cash drawer, audit and notification.
select set_config('fixture.fail_audit','on',false);
do $$ begin
  perform public.pay_out_customer_tip_for_salon(
   '20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001',
   (select id from public.appointment_tips limit 1),'cash','cash-tip-ref-001','tip-payout-key-001');
  raise exception 'expected_tip_payout_audit_failure_not_raised';
exception when others then
  if sqlerrm<>'injected_audit_failure' then raise; end if;
end $$;
select set_config('fixture.fail_audit','off',false);
do $$ begin
 if (select status from public.appointment_tips limit 1)<>'reconciled'
   or exists(select 1 from public.cash_drawer_entries where category='tip_payout') then
   raise exception 'tip_payout_audit_failure_did_not_rollback';
 end if;
end $$;

select set_config('fixture.fail_notification','on',false);
do $$ begin
  perform public.pay_out_customer_tip_for_salon(
   '20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001',
   (select id from public.appointment_tips limit 1),'cash','cash-tip-ref-001','tip-payout-key-001');
  raise exception 'expected_tip_payout_notification_failure_not_raised';
exception when others then
  if sqlerrm<>'injected_notification_failure' then raise; end if;
end $$;
select set_config('fixture.fail_notification','off',false);
do $$ begin
 if (select status from public.appointment_tips limit 1)<>'reconciled'
   or exists(select 1 from public.cash_drawer_entries where category='tip_payout') then
   raise exception 'tip_payout_notification_failure_did_not_rollback';
 end if;
end $$;

select public.pay_out_customer_tip_for_salon(
 '20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001',
 (select id from public.appointment_tips limit 1),'cash','cash-tip-ref-001','tip-payout-key-001');
select public.pay_out_customer_tip_for_salon(
 '20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001',
 (select id from public.appointment_tips limit 1),'cash','cash-tip-ref-001','tip-payout-key-001');
do $$ begin
 if (select status from public.appointment_tips limit 1)<>'paid_out'
   or (select paid_out_by from public.appointment_tips limit 1)<>'20000000-0000-0000-0000-000000000001'
   or (select payout_method from public.appointment_tips limit 1)<>'cash'
   or (select payout_reference from public.appointment_tips limit 1)<>'cash-tip-ref-001'
   or (select count(*) from public.cash_drawer_entries where category='tip_payout')<>1
   or (select count(*) from public.audit_logs where action='tip.paid_out')<>1
   or (select count(*) from public.notifications where title='Tip payout recorded')<>1 then
   raise exception 'tip_payout_settlement_and_retry_assertion_failed';
 end if;
end $$;
do $$ begin
  perform public.pay_out_customer_tip_for_salon(
   '20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001',
   (select id from public.appointment_tips limit 1),'cash','different-reference','tip-payout-key-001');
  raise exception 'expected_tip_payout_payload_conflict_not_raised';
exception when others then
  if sqlerrm<>'tip_payout_idempotency_conflict' then raise; end if;
end $$;

do $$ begin
 raise notice 'TIP_ATOMICITY_PASS: submission, reconciliation and cash payout failure injection rolled back; idempotent retries and explicit payout evidence passed.';
end $$;
