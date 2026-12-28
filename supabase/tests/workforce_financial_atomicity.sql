\set ON_ERROR_STOP on
create or replace function public.fixture_fail_audit() returns trigger language plpgsql as $$
begin if current_setting('fixture.fail_audit',true)='on' then raise exception 'injected_audit_failure'; end if; return new; end $$;
create trigger fixture_audit_failure before insert on public.audit_logs for each row execute function public.fixture_fail_audit();
create or replace function public.fixture_fail_notification() returns trigger language plpgsql as $$
begin if current_setting('fixture.fail_notification',true)='on' then raise exception 'injected_notification_failure'; end if; return new; end $$;
create trigger fixture_notification_failure before insert on public.notifications for each row execute function public.fixture_fail_notification();
create or replace function public.fixture_fail_enqueue() returns trigger language plpgsql as $$
begin
 if current_setting('fixture.fail_enqueue',true)='on' then raise exception 'injected_notification_enqueue_failure'; end if;
 return new;
end $$;
create trigger fixture_notification_enqueue_failure before insert on public.notification_delivery_jobs
for each row execute function public.fixture_fail_enqueue();
insert into public.salons values('10000000-0000-0000-0000-000000000001');
insert into public.profiles(id,email,phone) values
 ('20000000-0000-0000-0000-000000000001','admin@example.test','+254700000001'),
 ('20000000-0000-0000-0000-000000000002','stylist@example.test','+254700000002');
insert into public.notification_channel_preferences(salon_id,user_id,channel,transactional_opt_in,verified_at)
values('10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000002','email',true,now());
insert into public.salon_branches values('30000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001');
insert into public.salon_memberships values('10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','admin',true);
insert into public.staff_profiles values('20000000-0000-0000-0000-000000000002');
insert into public.staff_commission_ledger(id,salon_id,branch_id,staff_id,commission_amount,status)
values('40000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000002',1250,'approved');
insert into public.cash_drawer_sessions(id,salon_id,branch_id)
values('50000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000001');
-- Audit failure must roll back payout row, ledger transition and drawer entry.
select set_config('fixture.fail_audit','on',false);
do $$ begin
  perform public.record_staff_commission_payout_for_salon(
   '20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001',
   '40000000-0000-0000-0000-000000000001',null,'cash','fixture-ref-01','fixture-key-0001');
  raise exception 'expected_audit_failure_not_raised';
exception when others then
  if sqlerrm not in ('injected_audit_failure','expected_audit_failure_not_raised') then raise; end if;
  if sqlerrm='expected_audit_failure_not_raised' then raise; end if;
end $$;
select set_config('fixture.fail_audit','off',false);
do $$ begin
 if (select status from public.staff_commission_ledger where id='40000000-0000-0000-0000-000000000001')<>'approved'
 or exists(select 1 from public.staff_commission_payouts)
 or exists(select 1 from public.cash_drawer_entries) then raise exception 'audit_failure_did_not_rollback_payout'; end if;
end $$;
-- Notification failure must roll back payout, ledger transition, drawer entry and audit.
select set_config('fixture.fail_notification','on',false);
do $$ begin
  perform public.record_staff_commission_payout_for_salon(
   '20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001',
   '40000000-0000-0000-0000-000000000001',null,'cash','fixture-ref-01','fixture-key-0001');
  raise exception 'expected_notification_failure_not_raised';
exception when others then
  if sqlerrm not in ('injected_notification_failure','expected_notification_failure_not_raised') then raise; end if;
  if sqlerrm='expected_notification_failure_not_raised' then raise; end if;
end $$;
select set_config('fixture.fail_notification','off',false);
do $$ begin
 if (select status from public.staff_commission_ledger where id='40000000-0000-0000-0000-000000000001')<>'approved'
 or exists(select 1 from public.staff_commission_payouts)
 or exists(select 1 from public.cash_drawer_entries)
 or exists(select 1 from public.audit_logs) then raise exception 'notification_failure_did_not_rollback_payout'; end if;
end $$;
-- Failure in the AFTER INSERT outbox trigger must roll back the complete financial transaction.
select set_config('fixture.fail_enqueue','on',false);
do $$ begin
  perform public.record_staff_commission_payout_for_salon(
   '20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001',
   '40000000-0000-0000-0000-000000000001',null,'cash','fixture-ref-01','fixture-key-0001');
  raise exception 'expected_notification_enqueue_failure_not_raised';
exception when others then
  if sqlerrm not in ('injected_notification_enqueue_failure','expected_notification_enqueue_failure_not_raised') then raise; end if;
  if sqlerrm='expected_notification_enqueue_failure_not_raised' then raise; end if;
end $$;
select set_config('fixture.fail_enqueue','off',false);
do $$ begin
 if (select status from public.staff_commission_ledger where id='40000000-0000-0000-0000-000000000001')<>'approved'
   or exists(select 1 from public.staff_commission_payouts)
   or exists(select 1 from public.cash_drawer_entries)
   or exists(select 1 from public.audit_logs)
   or exists(select 1 from public.notifications)
   or exists(select 1 from public.notification_delivery_jobs)
 then raise exception 'notification_enqueue_failure_did_not_rollback_payout'; end if;
end $$;
-- Successful call and identical retry must produce one payout and one drawer entry.
select public.record_staff_commission_payout_for_salon(
 '20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001',
 '40000000-0000-0000-0000-000000000001',null,'cash','fixture-ref-01','fixture-key-0001');
select public.record_staff_commission_payout_for_salon(
 '20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001',
 '40000000-0000-0000-0000-000000000001',null,'cash','fixture-ref-01','fixture-key-0001');
do $$ begin
 if (select status from public.staff_commission_ledger where id='40000000-0000-0000-0000-000000000001')<>'paid'
 or (select count(*) from public.staff_commission_payouts)<>1
 or (select count(*) from public.cash_drawer_entries)<>1
 or (select count(*) from public.audit_logs)<>1
 or (select count(*) from public.notifications)<>1
 or (select count(*) from public.notification_delivery_jobs)<>1 then raise exception 'successful_idempotent_payout_assertion_failed'; end if;
end $$;

do $payout_conflict$ begin
  perform public.record_staff_commission_payout_for_salon(
   '20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001',
   '40000000-0000-0000-0000-000000000001',null,'cash','different-reference','fixture-key-0001');
  raise exception 'expected_commission_payout_payload_conflict_not_raised';
exception when others then
  if sqlerrm<>'payout_idempotency_conflict' then raise; end if;
end $payout_conflict$;
do $payout_target$ begin
  perform public.record_staff_commission_payout_for_salon(
   '20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001',
   '40000000-0000-0000-0000-000000000001',null,'cash','fixture-ref-01','fixture-key-0002');
  raise exception 'expected_commission_payout_target_conflict_not_raised';
exception when others then
  if sqlerrm<>'payout_already_recorded' then raise; end if;
end $payout_target$;
do $final$ begin raise notice 'FINANCIAL_FIXTURE_PASS: loaded hardened production payout RPC migrations unchanged; audit and notification failure rolled back all payout state; idempotent retry created one settlement.'; end $final$;
