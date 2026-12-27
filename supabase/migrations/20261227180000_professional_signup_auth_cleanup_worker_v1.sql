-- Bounded, leased retry state for professional signup Auth rollback cleanup.
-- This migration is source-only until separately approved and applied.

do $migration$
begin
  if to_regclass('public.professional_signup_auth_cleanup_queue') is null then
    raise exception 'professional_signup_auth_cleanup_queue_required';
  end if;
end;
$migration$;

alter table public.professional_signup_auth_cleanup_queue
  drop constraint if exists professional_signup_auth_cleanup_queue_status_check;

alter table public.professional_signup_auth_cleanup_queue
  add constraint professional_signup_auth_cleanup_queue_status_check
  check (status in ('pending', 'processing', 'resolved', 'abandoned'));

alter table public.professional_signup_auth_cleanup_queue
  add column if not exists claimed_at timestamptz,
  add column if not exists lease_token uuid;


create or replace function public.claim_professional_signup_auth_cleanup(
  p_batch_size integer default 10
)
returns table (
  id uuid,
  auth_user_id uuid,
  correlation_id uuid,
  failure_stage text,
  lease_token uuid
)
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if p_batch_size is null or p_batch_size < 1 or p_batch_size > 25 then
    raise exception 'invalid_cleanup_batch_size';
  end if;

  -- A worker that repeatedly crashes must still consume the bounded retry budget.
  update public.professional_signup_auth_cleanup_queue q
  set status = 'abandoned',
      cleanup_error_code = 'worker_lease_expired',
      claimed_at = null,
      lease_token = null,
      updated_at = pg_catalog.clock_timestamp()
  where q.status = 'processing'
    and q.claimed_at < pg_catalog.clock_timestamp() - interval '15 minutes'
    and q.attempt_count >= 8;

  return query
  with candidates as (
    select q.id
    from public.professional_signup_auth_cleanup_queue q
    where (
      (q.status = 'pending' and q.next_attempt_at <= pg_catalog.clock_timestamp())
      or
      (q.status = 'processing' and q.claimed_at < pg_catalog.clock_timestamp() - interval '15 minutes' and q.attempt_count < 8)
    )
    order by q.next_attempt_at, q.created_at
    for update skip locked
    limit p_batch_size
  ),
  claimed as (
    update public.professional_signup_auth_cleanup_queue q
    set status = 'processing',
        claimed_at = pg_catalog.clock_timestamp(),
        lease_token = pg_catalog.gen_random_uuid(),
        last_attempt_at = pg_catalog.clock_timestamp(),
        attempt_count = q.attempt_count + 1,
        updated_at = pg_catalog.clock_timestamp()
    from candidates c
    where q.id = c.id
    returning q.id, q.auth_user_id, q.correlation_id, q.failure_stage, q.lease_token
  )
  select c.id, c.auth_user_id, c.correlation_id, c.failure_stage, c.lease_token
  from claimed c;
end;
$function$;

create or replace function public.can_delete_professional_signup_auth_identity(
  p_queue_id uuid,
  p_user_id uuid,
  p_lease_token uuid,
  p_expected_email text
)
returns text
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_profile_email text;
  v_profile_role text;
  v_created_at timestamptz;
  v_failure_stage text;
  v_schema text;
  v_table text;
  v_column text;
  v_exists boolean;
begin
  select q.created_at, q.failure_stage
    into v_created_at, v_failure_stage
  from public.professional_signup_auth_cleanup_queue q
  where q.id = p_queue_id
    and q.auth_user_id = p_user_id
    and q.status = 'processing'
    and q.lease_token = p_lease_token
  for update;

  if not found then
    return 'queue_lease_invalid';
  end if;

  if v_created_at > pg_catalog.clock_timestamp() - interval '15 minutes' then
    return 'safety_delay_not_elapsed';
  end if;

  if v_failure_stage not in (
    'email_verification_configuration',
    'consent_persistence'
  ) then
    return 'failure_stage_requires_manual_review';
  end if;

  select p.email, p.role
    into v_profile_email, v_profile_role
  from public.profiles p
  where p.id = p_user_id
    and p.suspended_at is null
    and p.deleted_at is null;

  if not found then
    return 'profile_missing_or_inactive';
  end if;

  if v_profile_role is distinct from 'customer'
     or p_expected_email is null
     or pg_catalog.lower(v_profile_email) is distinct from pg_catalog.lower(p_expected_email) then
    return 'profile_identity_mismatch';
  end if;

  -- These two records are not guaranteed to carry a foreign key to profiles.
  -- Their presence means the signup progressed far enough to require manual
  -- review; in particular, retain any accepted-consent evidence.
  if exists (
    select 1 from public.professional_signup_consents c
    where c.user_id = p_user_id
  ) then
    return 'signup_consent_record_exists';
  end if;

  if exists (
    select 1 from public.professional_applications a
    where a.user_id = p_user_id
  ) then
    return 'professional_application_exists';
  end if;

  if exists (
    select 1 from public.professional_profiles p
    where p.user_id = p_user_id
  ) then
    return 'professional_profile_exists';
  end if;

  if exists (
    select 1 from public.provider_accounts a
    where a.created_by = p_user_id
  ) then
    return 'provider_account_exists';
  end if;

  -- Any durable business reference to this profile means this is no longer
  -- an unused rollback artifact. Stop rather than trying to cascade-delete it.
  for v_schema, v_table, v_column in
    select kcu.table_schema, kcu.table_name, kcu.column_name
    from information_schema.key_column_usage kcu
    where kcu.constraint_schema = 'public'
      and kcu.referenced_table_schema = 'public'
      and kcu.referenced_table_name = 'profiles'
      and kcu.referenced_column_name = 'id'
      and not (kcu.table_schema = 'public' and kcu.table_name = 'profiles')
  loop
    execute pg_catalog.format(
      'select exists (select 1 from %I.%I where %I = $1)',
      v_schema, v_table, v_column
    ) into v_exists using p_user_id;

    if v_exists then
      return 'profile_has_business_references';
    end if;
  end loop;

  -- Also reject direct public-table references to auth.users.
  for v_schema, v_table, v_column in
    select kcu.table_schema, kcu.table_name, kcu.column_name
    from information_schema.key_column_usage kcu
    where kcu.constraint_schema = 'public'
      and kcu.referenced_table_schema = 'auth'
      and kcu.referenced_table_name = 'users'
      and kcu.referenced_column_name = 'id'
  loop
    execute pg_catalog.format(
      'select exists (select 1 from %I.%I where %I = $1)',
      v_schema, v_table, v_column
    ) into v_exists using p_user_id;

    if v_exists then
      return 'auth_identity_has_business_references';
    end if;
  end loop;

  return 'safe_to_delete';
end;
$function$;

create or replace function public.finish_professional_signup_auth_cleanup(
  p_queue_id uuid,
  p_lease_token uuid,
  p_outcome text,
  p_error_code text default null
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_attempt_count integer;
  v_next_attempt timestamptz;
  v_status text;
  v_error_code text;
begin
  if p_outcome not in ('resolved', 'retry', 'abandoned') then
    raise exception 'invalid_cleanup_outcome';
  end if;

  v_error_code := case
    when p_error_code ~ '^[a-zA-Z0-9_.:-]{1,80}$' then p_error_code
    else 'unclassified'
  end;

  select q.attempt_count
    into v_attempt_count
  from public.professional_signup_auth_cleanup_queue q
  where q.id = p_queue_id
    and q.status = 'processing'
    and q.lease_token = p_lease_token
  for update;

  if not found then
    return false;
  end if;

  if p_outcome = 'resolved' then
    update public.professional_signup_auth_cleanup_queue
    set status = 'resolved',
        resolved_at = pg_catalog.clock_timestamp(),
        claimed_at = null,
        lease_token = null,
        updated_at = pg_catalog.clock_timestamp()
    where id = p_queue_id;
    return true;
  end if;

  if p_outcome = 'abandoned' then
    update public.professional_signup_auth_cleanup_queue
    set status = 'abandoned',
        cleanup_error_code = v_error_code,
        claimed_at = null,
        lease_token = null,
        updated_at = pg_catalog.clock_timestamp()
    where id = p_queue_id;
    return true;
  end if;

  if v_attempt_count >= 8 then
    v_status := 'abandoned';
    v_next_attempt := pg_catalog.clock_timestamp();
  else
    v_status := 'pending';
    v_next_attempt := pg_catalog.clock_timestamp()
      + pg_catalog.make_interval(mins => least(1440, 5 * (2 ^ least(v_attempt_count - 1, 8))::integer));
  end if;

  update public.professional_signup_auth_cleanup_queue
  set status = v_status,
      attempt_count = v_attempt_count,
      cleanup_error_code = v_error_code,
      next_attempt_at = v_next_attempt,
      claimed_at = null,
      lease_token = null,
      updated_at = pg_catalog.clock_timestamp()
  where id = p_queue_id;

  return true;
end;
$function$;

revoke all on function public.claim_professional_signup_auth_cleanup(integer) from public, anon, authenticated;
revoke all on function public.can_delete_professional_signup_auth_identity(uuid, uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.finish_professional_signup_auth_cleanup(uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.claim_professional_signup_auth_cleanup(integer) to service_role;
grant execute on function public.can_delete_professional_signup_auth_identity(uuid, uuid, uuid, text) to service_role;
grant execute on function public.finish_professional_signup_auth_cleanup(uuid, uuid, text, text) to service_role;
