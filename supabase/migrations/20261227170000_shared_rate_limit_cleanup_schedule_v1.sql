-- Schedule bounded retention cleanup for the shared API rate limiter.
-- This migration only creates/updates the named cron job; it does not run cleanup.
-- The job invokes the existing SECURITY DEFINER function as the migration owner.

do $migration$
begin
  if not exists (
    select 1
    from pg_catalog.pg_extension
    where extname = 'pg_cron'
  ) then
    raise exception 'pg_cron_required_for_rate_limit_cleanup_schedule';
  end if;

  if to_regprocedure('public.cleanup_api_rate_limits()') is null then
    raise exception 'cleanup_api_rate_limits_function_required';
  end if;

  perform cron.schedule(
    'lilland-api-rate-limit-cleanup-v1',
    '17 * * * *',
    'select public.cleanup_api_rate_limits();'
  );
end;
$migration$;
