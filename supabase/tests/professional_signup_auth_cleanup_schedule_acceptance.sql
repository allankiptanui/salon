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

  if has_schema_privilege('anon', 'net', 'USAGE')
     or has_schema_privilege('authenticated', 'net', 'USAGE')
     or has_schema_privilege('service_role', 'net', 'USAGE')
     or has_schema_privilege('authenticator', 'net', 'USAGE')
     or has_schema_privilege('cli_login_postgres', 'net', 'USAGE')
     or has_schema_privilege('supabase_read_only_user', 'net', 'USAGE') then
    raise exception 'untrusted_role_retains_pg_net_schema_usage';
  end if;

  if has_table_privilege('anon', 'net.http_request_queue', 'SELECT')
     or has_table_privilege('authenticated', 'net.http_request_queue', 'SELECT')
     or has_table_privilege('service_role', 'net.http_request_queue', 'SELECT')
     or has_table_privilege('authenticator', 'net.http_request_queue', 'SELECT')
     or has_table_privilege('cli_login_postgres', 'net.http_request_queue', 'SELECT')
     or has_table_privilege('supabase_read_only_user', 'net.http_request_queue', 'SELECT') then
    raise exception 'untrusted_role_can_read_pg_net_request_queue';
  end if;

  if has_table_privilege('anon', 'net._http_response', 'SELECT')
     or has_table_privilege('authenticated', 'net._http_response', 'SELECT')
     or has_table_privilege('service_role', 'net._http_response', 'SELECT')
     or has_table_privilege('authenticator', 'net._http_response', 'SELECT')
     or has_table_privilege('cli_login_postgres', 'net._http_response', 'SELECT')
     or has_table_privilege('supabase_read_only_user', 'net._http_response', 'SELECT') then
    raise exception 'untrusted_role_can_read_pg_net_responses';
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
     or v_command like '%sb_secret_%' then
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
