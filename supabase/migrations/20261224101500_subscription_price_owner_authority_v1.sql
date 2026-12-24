-- Restrict subscription price creation to the MFA-verified Lilland platform owner.
-- Catalogue editors may draft plan definitions and entitlement mappings, but
-- cannot determine an amount, currency, interval or trial term.
-- No plan, price, subscription or payment data is seeded by this migration.

create or replace function public.platform_owner_create_subscription_plan_version(
  p_plan_id uuid,
  p_billing_interval text,
  p_currency_code text,
  p_amount_minor bigint,
  p_sales_starts_at timestamptz,
  p_sales_ends_at timestamptz,
  p_reason text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := (select auth.uid());
  v_id uuid;
  v_version integer;
begin
  if v_actor is null
     or (select auth.jwt() ->> 'aal') is distinct from 'aal2'
     or not public.is_platform_owner(v_actor) then
    raise exception using errcode = '42501', message = 'platform_owner_mfa_required';
  end if;

  if p_plan_id is null then
    raise exception using errcode = '22023', message = 'subscription_plan_required';
  end if;

  if p_billing_interval is null
     or p_billing_interval not in ('monthly', 'annual') then
    raise exception using errcode = '22023', message = 'invalid_billing_interval';
  end if;

  if p_currency_code is null or p_currency_code !~ '^[A-Z]{3}$' then
    raise exception using errcode = '22023', message = 'invalid_currency_code';
  end if;

  if p_amount_minor is null or p_amount_minor < 0 then
    raise exception using errcode = '22023', message = 'invalid_plan_amount';
  end if;

  if p_sales_starts_at is null
     or (p_sales_ends_at is not null and p_sales_ends_at <= p_sales_starts_at) then
    raise exception using errcode = '22023', message = 'invalid_sales_window';
  end if;

  if p_reason is null or char_length(btrim(p_reason)) not between 12 and 1000 then
    raise exception using errcode = '22023', message = 'subscription_price_reason_invalid';
  end if;

  perform pg_advisory_xact_lock(
    hashtextextended(p_plan_id::text || ':' || p_billing_interval, 0)
  );

  perform 1
  from public.subscription_plans plan_record
  where plan_record.id = p_plan_id
  for update;

  if not found then
    raise exception using errcode = 'P0002', message = 'subscription_plan_not_found';
  end if;

  select coalesce(max(version_record.version_number), 0) + 1
    into v_version
  from public.subscription_plan_versions version_record
  where version_record.plan_id = p_plan_id
    and version_record.billing_interval = p_billing_interval;

  insert into public.subscription_plan_versions (
    plan_id,
    version_number,
    billing_interval,
    currency_code,
    amount_minor,
    trial_days,
    sales_starts_at,
    sales_ends_at,
    sales_enabled
  )
  values (
    p_plan_id,
    v_version,
    p_billing_interval,
    p_currency_code,
    p_amount_minor,
    7,
    p_sales_starts_at,
    p_sales_ends_at,
    false
  )
  returning id into v_id;

  insert into public.subscription_catalog_events (
    entity_type,
    entity_id,
    event_type,
    actor_user_id,
    event_data
  )
  values (
    'plan_version',
    v_id,
    'plan_version.created',
    v_actor,
    jsonb_build_object(
      'plan_id', p_plan_id,
      'version_number', v_version,
      'billing_interval', p_billing_interval,
      'currency_code', p_currency_code,
      'amount_minor', p_amount_minor,
      'trial_days', 7,
      'sales_enabled', false,
      'reason', btrim(p_reason)
    )
  );

  return v_id;
end;
$function$;

-- The former catalogue-editor RPC must no longer be callable. Keeping the
-- signature prevents stale clients from silently falling back to old behavior.
revoke all on function public.admin_create_subscription_plan_version(
  uuid, text, text, bigint, integer, timestamptz, timestamptz
) from public, anon, authenticated, service_role;

revoke all on function public.platform_owner_create_subscription_plan_version(
  uuid, text, text, bigint, timestamptz, timestamptz, text
) from public, anon, service_role;
grant execute on function public.platform_owner_create_subscription_plan_version(
  uuid, text, text, bigint, timestamptz, timestamptz, text
) to authenticated;

-- Direct table INSERTs (including service_role application writes) must not
-- bypass the owner/MFA RPC. The SECURITY DEFINER RPC is owned by postgres.
create or replace function public.subscription_plan_version_guard()
returns trigger
language plpgsql
set search_path = 'pg_catalog', 'public'
as $function$
begin
  if tg_op = 'INSERT' then
    if current_user not in ('postgres', 'supabase_admin') then
      raise exception using
        errcode = '42501',
        message = 'subscription_plan_version_insert_requires_platform_owner_rpc';
    end if;
    return new;
  end if;

  if tg_op = 'DELETE' then
    raise exception 'subscription_plan_versions_cannot_be_deleted';
  end if;

  if new.sales_enabled is distinct from old.sales_enabled
     and current_user not in ('postgres', 'supabase_admin') then
    raise exception 'subscription_plan_publication_requires_platform_owner_rpc';
  end if;

  if new.plan_id is distinct from old.plan_id
     or new.version_number is distinct from old.version_number
     or new.billing_interval is distinct from old.billing_interval
     or new.currency_code is distinct from old.currency_code
     or new.amount_minor is distinct from old.amount_minor
     or new.trial_days is distinct from old.trial_days
     or new.sales_starts_at is distinct from old.sales_starts_at
     or new.created_at is distinct from old.created_at then
    raise exception 'subscription_plan_version_pricing_is_immutable';
  end if;

  if old.sales_ends_at is not null
     and new.sales_ends_at is distinct from old.sales_ends_at then
    raise exception 'subscription_plan_version_sales_end_is_final';
  end if;

  if new.sales_ends_at is not null
     and new.sales_ends_at <= new.sales_starts_at then
    raise exception 'subscription_plan_version_sales_window_invalid';
  end if;

  return new;
end;
$function$;

drop trigger if exists subscription_plan_version_immutable_guard
  on public.subscription_plan_versions;

create trigger subscription_plan_version_immutable_guard
before insert or update or delete
on public.subscription_plan_versions
for each row
execute function public.subscription_plan_version_guard();

comment on function public.platform_owner_create_subscription_plan_version(
  uuid, text, text, bigint, timestamptz, timestamptz, text
) is
  'Creates an unpublished immutable subscription price version only for the authenticated Lilland platform owner with aal2. Every version carries the fixed seven-day provider trial and an audited reason.';

comment on function public.subscription_plan_version_guard() is
  'Allows price-version insertion only from the trusted SECURITY DEFINER owner RPC; prevents direct API inserts, price edits and deletion.';
