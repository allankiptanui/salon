\set ON_ERROR_STOP on

insert into public.profiles(id,role) values
 ('20000000-0000-0000-0000-000000000001','admin'),
 ('20000000-0000-0000-0000-000000000004','manager')
on conflict(id) do update set role=excluded.role;
insert into public.salon_memberships(salon_id,user_id,role,active)
values
 ('10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','admin',true),
 ('10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000004','manager',true)
on conflict(salon_id,user_id) do update set role=excluded.role,active=true;
insert into public.staff_profiles(user_id)
values ('20000000-0000-0000-0000-000000000001')
on conflict(user_id) do nothing;
insert into public.salon_branches(id,salon_id)
values ('30000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000001')
on conflict(id) do nothing;
insert into public.salon_branch_assignments(salon_id,branch_id,user_id,active)
values ('10000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000004',true)
on conflict do nothing;

insert into public.staff_commission_ledger(id,salon_id,branch_id,staff_id,commission_amount,currency,status)
values
 ('40000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000002',900,'KES','accrued'),
 ('40000000-0000-0000-0000-000000000003','10000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001',700,'KES','accrued'),
 ('40000000-0000-0000-0000-000000000004','10000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-000000000002',600,'KES','accrued');

-- An injected audit failure must roll back the approval state.
select set_config('fixture.fail_audit','on',false);
do $$ begin
  perform public.approve_staff_commission_for_salon(
    '20000000-0000-0000-0000-000000000004','10000000-0000-0000-0000-000000000001',
    '40000000-0000-0000-0000-000000000002');
  raise exception 'expected_commission_approval_audit_failure_not_raised';
exception when others then
  if sqlerrm<>'injected_audit_failure' then raise; end if;
end $$;
select set_config('fixture.fail_audit','off',false);
do $$ begin
  if (select status from public.staff_commission_ledger where id='40000000-0000-0000-0000-000000000002')<>'accrued'
    then raise exception 'commission_approval_audit_failure_did_not_rollback'; end if;
end $$;

-- An injected notification failure must roll back approval and its audit row.
select set_config('fixture.fail_notification','on',false);
do $$ begin
  perform public.approve_staff_commission_for_salon(
    '20000000-0000-0000-0000-000000000004','10000000-0000-0000-0000-000000000001',
    '40000000-0000-0000-0000-000000000002');
  raise exception 'expected_commission_approval_notification_failure_not_raised';
exception when others then
  if sqlerrm<>'injected_notification_failure' then raise; end if;
end $$;
select set_config('fixture.fail_notification','off',false);
do $$ begin
  if (select status from public.staff_commission_ledger where id='40000000-0000-0000-0000-000000000002')<>'accrued'
    or exists(select 1 from public.audit_logs where action='commission.approved' and entity_id='40000000-0000-0000-0000-000000000002')
    then raise exception 'commission_approval_notification_failure_did_not_rollback'; end if;
end $$;

-- Assigned manager can approve another staff member's commission; retry is idempotent.
select public.approve_staff_commission_for_salon(
 '20000000-0000-0000-0000-000000000004','10000000-0000-0000-0000-000000000001',
 '40000000-0000-0000-0000-000000000002');
select public.approve_staff_commission_for_salon(
 '20000000-0000-0000-0000-000000000004','10000000-0000-0000-0000-000000000001',
 '40000000-0000-0000-0000-000000000002');
do $$ begin
  if (select status from public.staff_commission_ledger where id='40000000-0000-0000-0000-000000000002')<>'approved'
    or (select approved_by from public.staff_commission_ledger where id='40000000-0000-0000-0000-000000000002')<>'20000000-0000-0000-0000-000000000004'
    or (select count(*) from public.audit_logs where action='commission.approved' and entity_id='40000000-0000-0000-0000-000000000002')<>1
    or (select count(*) from public.notifications where title='Commission approved' and user_id='20000000-0000-0000-0000-000000000002')<>1
    then raise exception 'commission_approval_success_retry_assertion_failed'; end if;
end $$;

-- A manager cannot approve an entry outside their assigned branch.
do $manager_branch$ begin
  perform public.approve_staff_commission_for_salon(
    '20000000-0000-0000-0000-000000000004','10000000-0000-0000-0000-000000000001',
    '40000000-0000-0000-0000-000000000004');
  raise exception 'expected_commission_branch_forbidden_not_raised';
exception when others then
  if sqlerrm<>'forbidden' then raise; end if;
end $manager_branch$;

-- A commission recipient cannot approve their own ledger entry.
do $self_approval$ begin
  perform public.approve_staff_commission_for_salon(
    '20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001',
    '40000000-0000-0000-0000-000000000003');
  raise exception 'expected_commission_self_approval_not_raised';
exception when others then
  if sqlerrm<>'self_approval_forbidden' then raise; end if;
end $self_approval$;

do $commission_approval_final$ begin
  raise notice 'COMMISSION_APPROVAL_ATOMICITY_PASS: audit and notification failures rolled back approval; manager branch scope, self-approval rejection and idempotent retry passed.';
end $commission_approval_final$;
