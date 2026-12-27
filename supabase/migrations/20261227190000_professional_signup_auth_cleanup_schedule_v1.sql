-- Secure, Vault-backed scheduling for the professional signup Auth cleanup worker.
-- Source-only until the worker token is provisioned and this migration is separately approved.
-- No credential value is stored in this file or in cron.job.command.

do $preflight$
declare
  v_project_url text;
  v_publishable_key text;
  v_worker_token text;
begin
  if current_user <> 'postgres' then
    raise exception 'cleanup_scheduler_migration_must_run_as_postgres';
  end if;

  if not exists (select 1 from pg_catalog.pg_extension where extname = 'pg_cron') then
    raise exception 'pg_cron_required_for_professional_cleanup_schedule';
  end if;
  if not exists (select 1 from pg_catalog.pg_extension where extname = 'pg_net') then
    raise exception 'pg_net_required_for_professional_cleanup_schedule';
  end if;
  if to_regclass('net.http_request_queue') is null
     or to_regclass('net._http_response') is null then
    raise exception 'pg_net_request_objects_missing';
  end if;
  if to_regclass('vault.decrypted_secrets') is null then
    raise exception 'supabase_vault_required_for_professional_cleanup_schedule';
  end if;
  if to_regprocedure('public.claim_professional_signup_auth_cleanup(integer)') is null
     or to_regprocedure('public.can_delete_professional_signup_auth_identity(uuid,uuid,uuid,text)') is null
     or to_regprocedure('public.finish_professional_signup_auth_cleanup(uuid,uuid,text,text)') is null then
    raise exception 'professional_signup_auth_cleanup_worker_migrations_required';
  end if;
  if to_regprocedure('public.cleanup_api_rate_limits()') is null then
    raise exception 'cleanup_api_rate_limits_function_required';
  end if;

  select decrypted_secret into v_project_url
  from vault.decrypted_secrets
  where name = 'lilland_project_url';
  select decrypted_secret into v_publishable_key
  from vault.decrypted_secrets
  where name = 'lilland_worker_apikey';
  select decrypted_secret into v_worker_token
  from vault.decrypted_secrets
  where name = 'lilland_professional_signup_cleanup_worker_token';

  if v_project_url is distinct from 'https://tqcrorcnawcdlvscztfr.supabase.co' then
    raise exception 'lilland_project_url_vault_secret_missing_or_mismatched';
  end if;
  if v_publishable_key is null or length(v_publishable_key) < 20 then
    raise exception 'lilland_worker_apikey_vault_secret_missing';
  end if;
  if v_worker_token is null or length(v_worker_token) < 32 then
    raise exception 'lilland_cleanup_worker_token_vault_secret_missing_or_weak';
  end if;

  -- Older projects can retain PUBLIC grants made by supabase_admin. Those
  -- grants cannot be revoked by postgres until the managed Postgres upgrade
  -- transfers grant ownership to postgres. Fail before attempting any change.
  if exists (
    select 1
    from pg_catalog.pg_namespace n
    cross join lateral pg_catalog.aclexplode(n.nspacl) acl
    where n.nspname = 'net'
      and acl.grantee = 0
      and acl.privilege_type = 'USAGE'
      and acl.grantor <> 'postgres'::regrole
  ) then
    raise exception 'pg_net_public_schema_grants_require_postgres_upgrade';
  end if;

  if exists (
    select 1
    from pg_catalog.pg_class c
    cross join lateral pg_catalog.aclexplode(c.relacl) acl
    where c.oid in ('net.http_request_queue'::regclass, 'net._http_response'::regclass)
      and acl.grantee = 0
      and acl.privilege_type = 'SELECT'
      and acl.grantor <> 'postgres'::regrole
  ) then
    raise exception 'pg_net_public_table_grants_require_postgres_upgrade';
  end if;
end;
$preflight$;

-- pg_net 0.20.x currently grants PUBLIC access to its queue/response tables.
-- Pending request headers contain the dedicated worker token, so remove broad
-- access before creating any scheduled request. Trusted platform owners retain
-- their direct grants; cron runs as postgres and Database Webhooks retain their
-- direct net-schema USAGE grant.
revoke usage on schema net from public, anon, authenticated, service_role;
revoke all on table net.http_request_queue, net._http_response
  from public, anon, authenticated, service_role;
revoke all on sequence net.http_request_queue_id_seq
  from public, anon, authenticated, service_role;

-- pg_cron executes commands as the job owner (postgres). The existing
-- rate-limit cleanup RPC is service_role-only for application callers.
grant execute on function public.cleanup_api_rate_limits() to postgres;

do $privilege_check$
begin
  if exists (
    select 1
    from pg_catalog.pg_namespace n
    cross join lateral pg_catalog.aclexplode(n.nspacl) acl
    where n.nspname = 'net'
      and acl.grantee = 0
      and acl.privilege_type = 'USAGE'
  ) then
    raise exception 'pg_net_public_schema_usage_not_revoked';
  end if;

  if exists (
    select 1
    from pg_catalog.pg_roles r
    where r.rolcanlogin
      and r.rolname not in ('postgres', 'supabase_admin', 'supabase_functions_admin')
      and has_schema_privilege(r.rolname, 'net', 'USAGE')
  ) then
    raise exception 'pg_net_schema_access_not_restricted';
  end if;

  if not has_schema_privilege('postgres', 'net', 'USAGE')
     or not has_schema_privilege('supabase_functions_admin', 'net', 'USAGE') then
    raise exception 'trusted_pg_net_callers_lost_schema_access';
  end if;

  if exists (
    select 1
    from pg_catalog.pg_class c
    cross join lateral pg_catalog.aclexplode(c.relacl) acl
    where c.oid in ('net.http_request_queue'::regclass, 'net._http_response'::regclass)
      and acl.grantee = 0
      and acl.privilege_type = 'SELECT'
  ) then
    raise exception 'pg_net_public_table_select_not_revoked';
  end if;

  if exists (
    select 1
    from pg_catalog.pg_roles r
    where r.rolcanlogin
      and r.rolname not in ('postgres', 'supabase_admin')
      and (
        has_table_privilege(r.rolname, 'net.http_request_queue', 'SELECT')
        or has_table_privilege(r.rolname, 'net._http_response', 'SELECT')
      )
  ) then
    raise exception 'pg_net_table_read_access_not_restricted';
  end if;

  if not has_function_privilege('postgres', 'public.cleanup_api_rate_limits()', 'EXECUTE') then
    raise exception 'cron_owner_cannot_execute_rate_limit_cleanup';
  end if;
end;
$privilege_check$;

select cron.schedule(
  'lilland-professional-signup-auth-cleanup-v1',
  '*/15 * * * *',
  $job$
    select net.http_post(
      url := (
        select decrypted_secret
        from vault.decrypted_secrets
        where name = 'lilland_project_url'
      ) || '/functions/v1/professional-signup-auth-cleanup',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'apikey', (
          select decrypted_secret
          from vault.decrypted_secrets
          where name = 'lilland_worker_apikey'
        ),
        'x-lilland-worker-token', (
          select decrypted_secret
          from vault.decrypted_secrets
          where name = 'lilland_professional_signup_cleanup_worker_token'
        )
      ),
      body := jsonb_build_object(
        'source', 'pg_cron',
        'scheduled_at', pg_catalog.clock_timestamp()
      ),
      timeout_milliseconds := 10000
    );
  $job$
);

select cron.schedule(
  'lilland-api-rate-limit-cleanup-v1',
  '17 * * * *',
  'select public.cleanup_api_rate_limits();'
);
