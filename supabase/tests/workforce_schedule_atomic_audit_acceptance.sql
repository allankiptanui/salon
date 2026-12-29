-- Disposable behavioral and ACL acceptance for atomic workforce schedule management.
do $acl$
declare f regprocedure := 'public.manage_workforce_schedule_for_salon(uuid,uuid,text,text,uuid,uuid,integer,time,time,uuid)'::regprocedure;
begin
  if has_function_privilege('anon',f,'EXECUTE')
    or has_function_privilege('authenticated',f,'EXECUTE')
    or not has_function_privilege('service_role',f,'EXECUTE') then
    raise exception 'workforce_schedule_rpc_acl_invalid';
  end if;
  if has_table_privilege('anon','public.workforce_schedule_operations','SELECT')
    or has_table_privilege('authenticated','public.workforce_schedule_operations','SELECT') then
    raise exception 'workforce_schedule_operation_ledger_acl_invalid';
  end if;
end;
$acl$;

set role service_role;
do $acceptance$
declare
  v_id uuid;
  v_retry uuid;
  v_audit_count integer;
begin
  -- Active salon admin can create a schedule for a manager assigned to that branch.
  v_id := public.manage_workforce_schedule_for_salon(
    '11111111-1111-4111-8111-111111111111','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    'create','create-key-0001','22222222-2222-4222-8222-222222222222',
    'aaaaaaaa-0000-4000-8000-000000000001',1,'09:00','17:00',null
  );
  if not exists(select 1 from public.workforce_schedules where id=v_id) then
    raise exception 'schedule_create_failed';
  end if;
  select count(*) into v_audit_count from public.audit_logs
    where action='workforce.schedule_created' and entity_id=v_id::text;
  if v_audit_count<>1 then raise exception 'schedule_create_audit_missing'; end if;

  -- Identical retry returns same ID and does not duplicate audit.
  v_retry := public.manage_workforce_schedule_for_salon(
    '11111111-1111-4111-8111-111111111111','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    'create','create-key-0001','22222222-2222-4222-8222-222222222222',
    'aaaaaaaa-0000-4000-8000-000000000001',1,'09:00','17:00',null
  );
  if v_retry<>v_id then raise exception 'identical_create_retry_failed'; end if;
  select count(*) into v_audit_count from public.audit_logs
    where action='workforce.schedule_created' and entity_id=v_id::text;
  if v_audit_count<>1 then raise exception 'create_retry_duplicated_audit'; end if;

  -- Reusing a key with changed data must fail closed.
  begin
    perform public.manage_workforce_schedule_for_salon(
      '11111111-1111-4111-8111-111111111111','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      'create','create-key-0001','22222222-2222-4222-8222-222222222222',
      'aaaaaaaa-0000-4000-8000-000000000001',1,'10:00','18:00',null
    );
    raise exception 'idempotency_conflict_not_rejected';
  exception when others then
    if sqlerrm='idempotency_conflict_not_rejected' then raise; end if;
    if sqlerrm not like '%schedule_idempotency_conflict%' then raise; end if;
  end;

  -- A suspended actor is rejected even when the salon membership remains active.
  begin
    perform public.manage_workforce_schedule_for_salon(
      '55555555-5555-4555-8555-555555555555','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      'create','suspended-key-0001','33333333-3333-4333-8333-333333333333',
      'aaaaaaaa-0000-4000-8000-000000000001',4,'09:00','17:00',null
    );
    raise exception 'suspended_actor_not_rejected';
  exception when others then
    if sqlerrm='suspended_actor_not_rejected' then raise; end if;
    if sqlerrm not like '%forbidden%' then raise; end if;
  end;

  -- Existing exclusion constraint rejects overlapping shifts without partial writes.
  begin
    perform public.manage_workforce_schedule_for_salon(
      '11111111-1111-4111-8111-111111111111','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      'create','overlap-key-0001','22222222-2222-4222-8222-222222222222',
      'aaaaaaaa-0000-4000-8000-000000000001',1,'12:00','18:00',null
    );
    raise exception 'overlapping_schedule_not_rejected';
  exception when exclusion_violation then
    null;
  end;
  if exists(select 1 from public.workforce_schedules where user_id='22222222-2222-4222-8222-222222222222' and weekday=1 and start_time='12:00') then
    raise exception 'overlap_attempt_partially_inserted';
  end if;

  -- Tenant isolation: a salon A actor cannot delete salon B's schedule.
  begin
    perform public.manage_workforce_schedule_for_salon(
      '11111111-1111-4111-8111-111111111111','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      'delete','delete-key-0001',null,null,null,null,null,
      'bbbbbbbb-1111-4111-8111-111111111111'
    );
    raise exception 'tenant_isolation_not_enforced';
  exception when others then
    if sqlerrm='tenant_isolation_not_enforced' then raise; end if;
    if sqlerrm not like '%schedule_not_found%' then raise; end if;
  end;

  -- Wrong target role/branch assignment is rejected.
  begin
    perform public.manage_workforce_schedule_for_salon(
      '11111111-1111-4111-8111-111111111111','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      'create','bad-target-key-01','44444444-4444-4444-8444-444444444444',
      'aaaaaaaa-0000-4000-8000-000000000001',3,'09:00','17:00',null
    );
    raise exception 'invalid_assignment_not_rejected';
  exception when others then
    if sqlerrm='invalid_assignment_not_rejected' then raise; end if;
    if sqlerrm not like '%invalid_assignment%' then raise; end if;
  end;

  -- Delete is atomic and audited; identical retry remains idempotent after deletion.
  perform public.manage_workforce_schedule_for_salon(
    '11111111-1111-4111-8111-111111111111','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    'delete','delete-key-0001',null,null,null,null,null,v_id
  );
  if exists(select 1 from public.workforce_schedules where id=v_id) then
    raise exception 'schedule_delete_failed';
  end if;
  select count(*) into v_audit_count from public.audit_logs
    where action='workforce.schedule_deleted' and entity_id=v_id::text;
  if v_audit_count<>1 then raise exception 'schedule_delete_audit_missing'; end if;
  v_retry := public.manage_workforce_schedule_for_salon(
    '11111111-1111-4111-8111-111111111111','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    'delete','delete-key-0001',null,null,null,null,null,v_id
  );
  if v_retry<>v_id then raise exception 'delete_retry_failed'; end if;
  select count(*) into v_audit_count from public.audit_logs
    where action='workforce.schedule_deleted' and entity_id=v_id::text;
  if v_audit_count<>1 then raise exception 'delete_retry_duplicated_audit'; end if;
end;
$acceptance$;
reset role;
