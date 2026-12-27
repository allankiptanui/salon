-- Structural acceptance for the shared rate-limit cleanup schedule.
-- Run only after migration 20261227170000 is applied in an isolated/approved DB.

do $acceptance$
declare
  v_job_count integer;
  v_job_active boolean;
  v_schedule text;
  v_command text;
  v_function_oid oid;
begin
  if not exists (
    select 1 from pg_catalog.pg_extension where extname = 'pg_cron'
  ) then
    raise exception 'pg_cron_extension_missing';
  end if;

  v_function_oid := to_regprocedure('public.cleanup_api_rate_limits()');
  if v_function_oid is null then
    raise exception 'cleanup_api_rate_limits_missing';
  end if;

  if not (
    select p.prosecdef
       and coalesce(array_to_string(p.proconfig, ','), '') like '%search_path=public%'
    from pg_catalog.pg_proc p
    where p.oid = v_function_oid
  ) then
    raise exception 'cleanup_function_security_contract_failed';
  end if;

  if not has_function_privilege('service_role', v_function_oid, 'EXECUTE')
     or not has_function_privilege('postgres', v_function_oid, 'EXECUTE')
     or has_function_privilege('authenticated', v_function_oid, 'EXECUTE')
     or has_function_privilege('anon', v_function_oid, 'EXECUTE') then
    raise exception 'cleanup_function_execute_grants_invalid';
  end if;

  select count(*), bool_and(active), min(schedule), min(command)
    into v_job_count, v_job_active, v_schedule, v_command
  from cron.job
  where jobname = 'lilland-api-rate-limit-cleanup-v1';

  if v_job_count <> 1
     or v_job_active is distinct from true
     or v_schedule <> '17 * * * *'
     or v_command <> 'select public.cleanup_api_rate_limits();' then
    raise exception 'rate_limit_cleanup_cron_contract_failed';
  end if;
end;
$acceptance$;
