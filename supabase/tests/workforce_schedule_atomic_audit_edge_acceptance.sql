-- Additional authorization and rollback acceptance. Run after the base fixture
-- and canonical migration in a disposable PostgreSQL database only.
insert into public.profiles(id) values
  ('66666666-6666-4666-8666-666666666666'),
  ('77777777-7777-4777-8777-777777777777');

insert into public.salons(id,active) values
  ('cccccccc-cccc-4ccc-8ccc-cccccccccccc',false);

insert into public.salon_memberships(salon_id,user_id,role,active) values
  ('cccccccc-cccc-4ccc-8ccc-cccccccccccc','11111111-1111-4111-8111-111111111111','admin',true),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','66666666-6666-4666-8666-666666666666','admin',false),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','77777777-7777-4777-8777-777777777777','manager',false);

insert into public.salon_branches(id,salon_id,active) values
  ('aaaaaaaa-0000-4000-8000-000000000002','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',false);

insert into public.salon_branch_assignments(salon_id,branch_id,user_id,active) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','aaaaaaaa-0000-4000-8000-000000000001','77777777-7777-4777-8777-777777777777',true);

create function public.reject_workforce_schedule_audit_for_test()
returns trigger
language plpgsql
as $function$
begin
  if new.meta->>'idempotency_key' = 'audit-fail-key-01' then
    raise exception 'forced_audit_failure';
  end if;
  return new;
end;
$function$;

create trigger reject_workforce_schedule_audit_for_test
before insert on public.audit_logs
for each row execute function public.reject_workforce_schedule_audit_for_test();

set role service_role;
do $edge_acceptance$
declare
  v_error text;
begin
  -- An inactive salon is rejected before any schedule write.
  begin
    perform public.manage_workforce_schedule_for_salon(
      '11111111-1111-4111-8111-111111111111','cccccccc-cccc-4ccc-8ccc-cccccccccccc',
      'create','inactive-salon-01','22222222-2222-4222-8222-222222222222',
      'aaaaaaaa-0000-4000-8000-000000000001',5,'08:00','09:00',null
    );
    raise exception 'inactive_salon_not_rejected';
  exception when others then
    get stacked diagnostics v_error = message_text;
    if v_error not like '%salon_not_found%' then raise; end if;
  end;

  -- An inactive branch is rejected even when it belongs to the correct salon.
  begin
    perform public.manage_workforce_schedule_for_salon(
      '11111111-1111-4111-8111-111111111111','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      'create','inactive-branch-01','22222222-2222-4222-8222-222222222222',
      'aaaaaaaa-0000-4000-8000-000000000002',5,'08:00','09:00',null
    );
    raise exception 'inactive_branch_not_rejected';
  exception when others then
    get stacked diagnostics v_error = message_text;
    if v_error not like '%branch_not_found%' then raise; end if;
  end;

  -- A disabled actor membership cannot authorize schedule management.
  begin
    perform public.manage_workforce_schedule_for_salon(
      '66666666-6666-4666-8666-666666666666','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      'create','inactive-actor-membership','22222222-2222-4222-8222-222222222222',
      'aaaaaaaa-0000-4000-8000-000000000001',5,'08:00','09:00',null
    );
    raise exception 'inactive_actor_membership_not_rejected';
  exception when others then
    get stacked diagnostics v_error = message_text;
    if v_error not like '%forbidden%' then raise; end if;
  end;

  -- A disabled target membership cannot receive a schedule.
  begin
    perform public.manage_workforce_schedule_for_salon(
      '11111111-1111-4111-8111-111111111111','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      'create','inactive-target-membership','77777777-7777-4777-8777-777777777777',
      'aaaaaaaa-0000-4000-8000-000000000001',5,'08:00','09:00',null
    );
    raise exception 'inactive_target_membership_not_rejected';
  exception when others then
    get stacked diagnostics v_error = message_text;
    if v_error not like '%invalid_assignment%' then raise; end if;
  end;

  -- A failing audit insert must roll back both the schedule and operation ledger.
  begin
    perform public.manage_workforce_schedule_for_salon(
      '11111111-1111-4111-8111-111111111111','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      'create','audit-fail-key-01','22222222-2222-4222-8222-222222222222',
      'aaaaaaaa-0000-4000-8000-000000000001',5,'08:00','09:00',null
    );
    raise exception 'audit_failure_not_propagated';
  exception when others then
    get stacked diagnostics v_error = message_text;
    if v_error not like '%forced_audit_failure%' then raise; end if;
  end;

  if exists (
    select 1 from public.workforce_schedules
    where salon_id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
      and user_id='22222222-2222-4222-8222-222222222222'
      and weekday=5 and start_time='08:00' and end_time='09:00'
  ) then
    raise exception 'audit_failure_left_schedule_write';
  end if;
  if exists (
    select 1 from public.workforce_schedule_operations
    where idempotency_key='audit-fail-key-01'
  ) then
    raise exception 'audit_failure_left_idempotency_write';
  end if;
end;
$edge_acceptance$;
reset role;

drop trigger reject_workforce_schedule_audit_for_test on public.audit_logs;
drop function public.reject_workforce_schedule_audit_for_test();
