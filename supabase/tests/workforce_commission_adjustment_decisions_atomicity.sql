\set ON_ERROR_STOP on

insert into public.staff_commission_adjustments(
 id,salon_id,branch_id,commission_ledger_id,staff_id,adjustment_amount,adjustment_type,reason,status,created_by,idempotency_key
) values
 ('70000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-000000000002',150,'adjustment','approved test correction','pending','20000000-0000-0000-0000-000000000001','adjust-create-key-001'),
 ('70000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-000000000002',-100,'reversal','rejection test correction','pending','20000000-0000-0000-0000-000000000001','adjust-create-key-002'),
 ('70000000-0000-0000-0000-000000000003','10000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000002','40000000-0000-0000-0000-000000000004','20000000-0000-0000-0000-000000000002',80,'adjustment','branch denial test','pending','20000000-0000-0000-0000-000000000001','adjust-create-key-003'),
 ('70000000-0000-0000-0000-000000000004','10000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-000000000002',50,'adjustment','self review denial test','pending','20000000-0000-0000-0000-000000000004','adjust-create-key-004');

-- Audit failure must roll back the decision and all review metadata.
select set_config('fixture.fail_audit','on',false);
do $$ begin
  perform public.decide_staff_commission_adjustment_for_salon(
   '20000000-0000-0000-0000-000000000004','10000000-0000-0000-0000-000000000001',
   '70000000-0000-0000-0000-000000000001','approved','reviewed by manager','adjust-decision-key-001');
  raise exception 'expected_adjustment_decision_audit_failure_not_raised';
exception when others then
  if sqlerrm<>'injected_audit_failure' then raise; end if;
end $$;
select set_config('fixture.fail_audit','off',false);
do $$ begin
 if (select status from public.staff_commission_adjustments where id='70000000-0000-0000-0000-000000000001')<>'pending'
   or exists(select 1 from public.audit_logs where entity_id='70000000-0000-0000-0000-000000000001' and action='commission.adjustment.approved')
 then raise exception 'adjustment_decision_audit_failure_did_not_rollback'; end if;
end $$;

-- Notification failure must roll back the adjustment state and the preceding audit insert.
select set_config('fixture.fail_notification','on',false);
do $$ begin
  perform public.decide_staff_commission_adjustment_for_salon(
   '20000000-0000-0000-0000-000000000004','10000000-0000-0000-0000-000000000001',
   '70000000-0000-0000-0000-000000000001','approved','reviewed by manager','adjust-decision-key-001');
  raise exception 'expected_adjustment_decision_notification_failure_not_raised';
exception when others then
  if sqlerrm<>'injected_notification_failure' then raise; end if;
end $$;
select set_config('fixture.fail_notification','off',false);
do $$ begin
 if (select status from public.staff_commission_adjustments where id='70000000-0000-0000-0000-000000000001')<>'pending'
   or exists(select 1 from public.audit_logs where entity_id='70000000-0000-0000-0000-000000000001' and action='commission.adjustment.approved')
 then raise exception 'adjustment_decision_notification_failure_did_not_rollback'; end if;
end $$;

-- Approval and an identical retry produce one decision/audit/notification.
select public.decide_staff_commission_adjustment_for_salon(
 '20000000-0000-0000-0000-000000000004','10000000-0000-0000-0000-000000000001',
 '70000000-0000-0000-0000-000000000001','approved','reviewed by manager','adjust-decision-key-001');
select public.decide_staff_commission_adjustment_for_salon(
 '20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001',
 '70000000-0000-0000-0000-000000000001','approved','reviewed by manager','adjust-decision-key-001');
do $$ begin
 if (select status from public.staff_commission_adjustments where id='70000000-0000-0000-0000-000000000001')<>'approved'
   or (select approved_by from public.staff_commission_adjustments where id='70000000-0000-0000-0000-000000000001')<>'20000000-0000-0000-0000-000000000004'
   or (select reviewed_by from public.staff_commission_adjustments where id='70000000-0000-0000-0000-000000000001')<>'20000000-0000-0000-0000-000000000004'
   or (select count(*) from public.audit_logs where entity_id='70000000-0000-0000-0000-000000000001' and action='commission.adjustment.approved')<>1
   or (select count(*) from public.notifications where title='Commission adjustment updated' and user_id='20000000-0000-0000-0000-000000000002')<>1
 then raise exception 'adjustment_approval_retry_assertion_failed'; end if;
end $$;

-- Rejection is also atomic and requires a reason; the identical replay is idempotent.
select public.decide_staff_commission_adjustment_for_salon(
 '20000000-0000-0000-0000-000000000004','10000000-0000-0000-0000-000000000001',
 '70000000-0000-0000-0000-000000000002','rejected','reversal not supported','adjust-decision-key-002');
select public.decide_staff_commission_adjustment_for_salon(
 '20000000-0000-0000-0000-000000000004','10000000-0000-0000-0000-000000000001',
 '70000000-0000-0000-0000-000000000002','rejected','reversal not supported','adjust-decision-key-002');
do $$ begin
 if (select status from public.staff_commission_adjustments where id='70000000-0000-0000-0000-000000000002')<>'rejected'
   or (select reviewed_by from public.staff_commission_adjustments where id='70000000-0000-0000-0000-000000000002')<>'20000000-0000-0000-0000-000000000004'
   or (select count(*) from public.audit_logs where entity_id='70000000-0000-0000-0000-000000000002' and action='commission.adjustment.rejected')<>1
 then raise exception 'adjustment_rejection_retry_assertion_failed'; end if;
end $$;

do $decision_conflict$ begin
 perform public.decide_staff_commission_adjustment_for_salon(
  '20000000-0000-0000-0000-000000000004','10000000-0000-0000-0000-000000000001',
  '70000000-0000-0000-0000-000000000001','rejected','different decision','adjust-decision-key-001');
 raise exception 'expected_adjustment_decision_payload_conflict_not_raised';
exception when others then
 if sqlerrm<>'commission_adjustment_decision_idempotency_conflict' then raise; end if;
end $decision_conflict$;

do $manager_branch$ begin
 perform public.decide_staff_commission_adjustment_for_salon(
  '20000000-0000-0000-0000-000000000004','10000000-0000-0000-0000-000000000001',
  '70000000-0000-0000-0000-000000000003','approved','wrong branch','adjust-decision-key-003');
 raise exception 'expected_adjustment_branch_forbidden_not_raised';
exception when others then
 if sqlerrm<>'forbidden' then raise; end if;
end $manager_branch$;

do $self_review$ begin
 perform public.decide_staff_commission_adjustment_for_salon(
  '20000000-0000-0000-0000-000000000004','10000000-0000-0000-0000-000000000001',
  '70000000-0000-0000-0000-000000000004','approved','self review','adjust-decision-key-004');
 raise exception 'expected_adjustment_self_review_not_raised';
exception when others then
 if sqlerrm<>'self_approval_forbidden' then raise; end if;
end $self_review$;

do $adjustment_final$ begin
 raise notice 'COMMISSION_ADJUSTMENT_DECISION_PASS: approve/reject audit and notification failures rolled back; branch scope, no-self-review, payload conflicts and idempotent retries passed.';
end $adjustment_final$;
