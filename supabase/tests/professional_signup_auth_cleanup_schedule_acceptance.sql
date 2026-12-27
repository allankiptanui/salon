-- Structural acceptance for the Vault-backed professional signup cleanup schedule.
-- Run only after migrations 20261227160000, 20261227180000 and 20261227190000,
-- the worker deployment, and one-time Vault secret provisioning are complete.
-- This script does not enqueue HTTP requests or mutate queue rows.

do $acceptance$
declare
  v_job_count integer;
  v_active boolean;
  v_schedule text;
  v_command text;
  v_rate_job_count integer;
  v_rate_active boolean;
  v_rate_schedule text;
  v_rate_command text;
begin
  if not exists (
    select 1 from pg_catalog.pg_extension where extname = 'pg_cron'
  ) or not exists (
    select 1 from pg_catalog.pg_extension where extname = 'pg_net'
  ) then
    raise exception 'cron_or_pg_net_extension_missing';
  end if;

  if not has_schema_privilege('postgres', 'net', 'USAGE')
     or not has_schema_privilege('supabase_functions_admin', 'net', 'USAGE') then
    raise exception 'trusted_pg_net_callers_missing_schema_usage';
  end if;

  if exists (
    select 1 from pg_catalog.pg_namespace n
    cross join lateral pg_catalog.aclexplode(n.nspacl) acl
    where n.nspname = 'net' and acl.grantee = 0 and acl.privilege_type = 'USAGE'
  ) then
    raise exception 'public_retains_pg_net_schema_usage';
  end if;

  if exists (
    select 1 from pg_catalog.pg_roles r
    where r.rolcanlogin
      and r.rolname not in ('postgres', 'supabase_admin', 'supabase_functions_admin')
      and has_schema_privilege(r.rolname, 'net', 'USAGE')
  ) then
    raise exception 'untrusted_role_retains_pg_net_schema_usage';
  end if;

  if exists (
    select 1 from pg_catalog.pg_class c
    cross join lateral pg_catalog.aclexplode(c.relacl) acl
    where c.oid in ('net.http_request_queue'::regclass, 'net._http_response'::regclass)
      and acl.grantee = 0 and acl.privilege_type = 'SELECT'
  ) then
    raise exception 'public_can_read_pg_net_tables';
  end if;

  if exists (
    select 1 from pg_catalog.pg_roles r
    where r.rolcanlogin and r.rolname not in ('postgres', 'supabase_admin')
      and (
        has_table_privilege(r.rolname, 'net.http_request_queue', 'SELECT')
        or has_table_privilege(r.rolname, 'net._http_response', 'SELECT')
      )
  ) then
    raise exception 'untrusted_login_role_can_read_pg_net_tables';
  end if;

  if not has_function_privilege('postgres', 'public.cleanup_api_rate_limits()', 'EXECUTE') then
    raise exception 'cron_owner_cannot_execute_rate_limit_cleanup';
  end if;

  select count(*), bool_and(active), min(schedule), min(command)
    into v_job_count, v_active, v_schedule, v_command
  from cron.job
  where jobname = 'lilland-professional-signup-auth-cleanup-v1';

  if v_job_count <> 1
     or v_active is distinct from true
     or v_schedule <> '*/15 * * * *'
     or v_command not like '%lilland_project_url%'
     or v_command not like '%lilland_worker_apikey%'
     or v_command not like '%lilland_professional_signup_cleanup_worker_token%'
     or v_command like '%Bearer %'
     or v_command like '%sb_secret_%'
     or v_command like '%tqcrorcnawcdlvscztfr.supabase.co%' then
    raise exception 'professional_signup_cleanup_cron_contract_failed';
  end if;

  select count(*), bool_and(active), min(schedule), min(command)
    into v_rate_job_count, v_rate_active, v_rate_schedule, v_rate_command
  from cron.job
  where jobname = 'lilland-api-rate-limit-cleanup-v1';

  if v_rate_job_count <> 1
     or v_rate_active is distinct from true
     or v_rate_schedule <> '17 * * * *'
     or v_rate_command <> 'select public.cleanup_api_rate_limits();' then
    raise exception 'rate_limit_cleanup_cron_contract_failed';
  end if;
end;
$acceptance$;
