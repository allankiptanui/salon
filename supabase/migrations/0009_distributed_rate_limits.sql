-- 0009: distributed rate limiting backed by PostgreSQL.
-- Atomic fixed-window counter shared by all Vercel serverless instances.
begin;

create table public.api_rate_limits (
  key_hash text primary key,
  window_start timestamptz not null,
  hit_count integer not null check (hit_count >= 0),
  updated_at timestamptz not null default now()
);
alter table public.api_rate_limits enable row level security;
revoke all on public.api_rate_limits from public, anon, authenticated;
grant all on public.api_rate_limits to service_role;

create or replace function public.consume_rate_limit(
  p_key text,
  p_limit integer,
  p_window_seconds integer
) returns boolean
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_window timestamptz;
  v_hits integer;
begin
  if p_key is null or length(p_key) < 1 or length(p_key) > 256
     or p_limit < 1 or p_limit > 10000
     or p_window_seconds < 1 or p_window_seconds > 86400 then
    raise exception 'invalid_rate_limit_arguments';
  end if;

  v_window := to_timestamp(
    floor(extract(epoch from clock_timestamp()) / p_window_seconds) * p_window_seconds
  );

  insert into public.api_rate_limits(key_hash, window_start, hit_count, updated_at)
  values (md5(p_key), v_window, 1, clock_timestamp())
  on conflict (key_hash) do update
    set window_start = excluded.window_start,
        hit_count = case
          when public.api_rate_limits.window_start = excluded.window_start
            then public.api_rate_limits.hit_count + 1
          else 1
        end,
        updated_at = excluded.updated_at
  returning hit_count into v_hits;

  return v_hits <= p_limit;
end;
$fn$;

revoke all on function public.consume_rate_limit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.consume_rate_limit(text, integer, integer) to service_role;

create or replace function public.cleanup_api_rate_limits()
returns integer
language plpgsql
security definer
set search_path = public
as $fn$
declare v_deleted integer;
begin
  delete from public.api_rate_limits
  where updated_at < clock_timestamp() - interval '2 days';
  get diagnostics v_deleted = row_count;
  return v_deleted;
end;
$fn$;
revoke all on function public.cleanup_api_rate_limits() from public, anon, authenticated;
grant execute on function public.cleanup_api_rate_limits() to service_role;

-- If pg_cron is enabled on the Supabase project, schedule daily cleanup.
-- The limiter remains correct without this job; cleanup only bounds old key storage.
do $schedule$
begin
  if to_regprocedure('cron.schedule(text,text,text)') is not null then
    execute $sql$select cron.schedule('cleanup-api-rate-limits','17 3 * * *','select public.cleanup_api_rate_limits()')$sql$;
  end if;
end;
$schedule$;

commit;
