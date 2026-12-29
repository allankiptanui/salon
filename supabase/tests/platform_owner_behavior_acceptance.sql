-- Behavioral acceptance for platform-owner global suspension.
-- Runs only against the disposable PostgreSQL service created by this workflow.
begin;

do $acl$
declare
  v_rpc regprocedure := 'public.platform_owner_set_global_suspension(uuid,boolean,text)'::regprocedure;
begin
  if not has_function_privilege('authenticated', v_rpc, 'EXECUTE')
     or has_function_privilege('anon', v_rpc, 'EXECUTE')
     or has_function_privilege('service_role', v_rpc, 'EXECUTE') then
    raise exception 'global_suspension_rpc_acl_invalid';
  end if;
end
$acl$;

-- AAL1 owner is denied by the database function itself.
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000003',true);
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000003","aal":"aal1"}',true);
do $aal1$
begin
  begin
    perform public.platform_owner_set_global_suspension(
      '00000000-0000-0000-0000-000000000002', true, 'AAL1 owner must be denied');
    raise exception 'aal1_owner_suspension_succeeded';
  exception when insufficient_privilege then null;
  end;
end
$aal1$;

-- Ordinary Salon admin cannot use platform-owner authority, even at AAL2.
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000001","aal":"aal2"}',true);
do $nonowner$
begin
  begin
    perform public.platform_owner_set_global_suspension(
      '00000000-0000-0000-0000-000000000002', true, 'Non-owner must be denied');
    raise exception 'nonowner_suspension_succeeded';
  exception when insufficient_privilege then null;
  end;
end
$nonowner$;

-- AAL2 platform owner can suspend and restore an ordinary account.
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000003',true);
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000003","aal":"aal2"}',true);
do $owner$
declare
  v_result jsonb;
  v_rows integer;
begin
  v_result := public.platform_owner_set_global_suspension(
    '00000000-0000-0000-0000-000000000002', true,
    'Verified policy violation for acceptance');
  if v_result->>'suspended' <> 'true'
     or v_result->>'user_id' <> '00000000-0000-0000-0000-000000000002'
     or nullif(v_result->>'audit_event_id','') is null then
    raise exception 'suspension_result_invalid';
  end if;

  if not exists (
    select 1 from public.profiles
    where id='00000000-0000-0000-0000-000000000002'
      and suspended_at is not null
      and global_suspension_reason='Verified policy violation for acceptance'
      and global_suspended_by='00000000-0000-0000-0000-000000000003'
  ) then raise exception 'suspension_profile_state_not_persisted'; end if;

  begin
    perform public.platform_owner_set_global_suspension(
      '00000000-0000-0000-0000-000000000002', true,
      'Duplicate suspension should fail');
    raise exception 'duplicate_suspension_succeeded';
  exception when invalid_parameter_value then null;
  end;

  v_result := public.platform_owner_set_global_suspension(
    '00000000-0000-0000-0000-000000000002', false,
    'Account reinstated after review');
  if v_result->>'suspended' <> 'false'
     or nullif(v_result->>'audit_event_id','') is null then
    raise exception 'restoration_result_invalid';
  end if;

  if exists (
    select 1 from public.profiles
    where id='00000000-0000-0000-0000-000000000002'
      and (suspended_at is not null or global_suspension_reason is not null
        or global_suspended_by is not null)
  ) then raise exception 'restoration_profile_state_not_cleared'; end if;

  begin
    perform public.platform_owner_set_global_suspension(
      '00000000-0000-0000-0000-000000000002', false,
      'Duplicate restoration should fail');
    raise exception 'duplicate_restoration_succeeded';
  exception when invalid_parameter_value then null;
  end;

  begin
    perform public.platform_owner_set_global_suspension(
      '00000000-0000-0000-0000-000000000003', true,
      'Protected owner target must fail');
    raise exception 'protected_owner_suspension_succeeded';
  exception when insufficient_privilege then null;
  end;

  begin
    perform public.platform_owner_set_global_suspension(
      '00000000-0000-0000-0000-000000000003', false,
      'Protected owner restore must fail');
    raise exception 'protected_owner_restoration_succeeded';
  exception when insufficient_privilege then null;
  end;

  begin
    perform public.platform_owner_set_global_suspension(
      '00000000-0000-0000-0000-000000000003', true,
      'Owner self-target must fail');
    raise exception 'owner_self_suspension_succeeded';
  exception when insufficient_privilege then null;
  end;

  begin
    perform public.platform_owner_set_global_suspension(
      '00000000-0000-0000-0000-000000000006', true,
      'Deleted account must remain immutable');
    raise exception 'deleted_account_suspension_succeeded';
  exception when invalid_parameter_value then null;
  end;

  begin
    perform public.platform_owner_set_global_suspension(
      '00000000-0000-0000-0000-000000000099', true,
      'Unknown account must not be changed');
    raise exception 'unknown_account_suspension_succeeded';
  exception when no_data_found then null;
  end;

  select count(*) into v_rows
  from private.platform_security_audit_events
  where actor_user_id='00000000-0000-0000-0000-000000000003'
    and target_user_id='00000000-0000-0000-0000-000000000002'
    and event_type in ('account.globally_suspended','account.globally_restored');
  if v_rows <> 2 then raise exception 'suspension_audit_event_count_wrong: %', v_rows; end if;
end
$owner$;
reset role;

-- An audit-write failure must roll back the protected profile mutation.
create function private.fixture_reject_suspension_audit()
returns trigger language plpgsql set search_path='' as $trigger$
begin
  if new.event_type = 'account.globally_suspended' then
    raise exception using errcode='55000', message='fixture_audit_sink_unavailable';
  end if;
  return new;
end
$trigger$;
create trigger fixture_reject_suspension_audit
before insert on private.platform_security_audit_events
for each row execute function private.fixture_reject_suspension_audit();

set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000003',true);
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000003","aal":"aal2"}',true);
do $rollback$
begin
  begin
    perform public.platform_owner_set_global_suspension(
      '00000000-0000-0000-0000-000000000005', true,
      'Audit failure must roll back state');
    raise exception 'suspension_succeeded_despite_audit_failure';
  exception when sqlstate '55000' then null;
  end;
end
$rollback$;
reset role;

do $rollback_assert$
begin
  if exists (
    select 1 from public.profiles
    where id='00000000-0000-0000-0000-000000000005'
      and (suspended_at is not null or global_suspension_reason is not null
        or global_suspended_by is not null)
  ) then raise exception 'audit_failure_did_not_rollback_suspension'; end if;
end
$rollback_assert$;

rollback;
