create extension if not exists pg_cron with schema pg_catalog;

-- Provider subscription trial activation and automatic no-authorization Free fallback.
-- This migration creates no catalogue rows, subscriptions, invoices, payments or usage records.
-- Trial activation requires a published paid price with an owner-configured 1–90 day trial and a published
-- zero-price Free fallback for the provider type. No payment gateway or charge path is introduced.

create table public.provider_subscription_trial_claims (
  provider_account_id uuid primary key
    references public.provider_accounts(id) on delete restrict,
  subscription_id uuid not null unique,
  plan_version_id uuid not null
    references public.subscription_plan_versions(id) on delete restrict,
  free_fallback_plan_version_id uuid not null
    references public.subscription_plan_versions(id) on delete restrict,
  actor_user_id uuid not null
    references public.profiles(id) on delete restrict,
  idempotency_key text not null
    check (char_length(btrim(idempotency_key)) between 8 and 160),
  terms_version text not null
    check (terms_version = 'provider-trial-free-fallback-v1'),
  terms_accepted_at timestamptz not null,
  terms_acceptance_channel text not null
    check (terms_acceptance_channel = 'provider_billing_workspace'),
  trial_started_at timestamptz not null,
  trial_ends_at timestamptz not null,
  trial_days integer not null check (trial_days between 1 and 90),
  created_at timestamptz not null default now(),
  foreign key (subscription_id, provider_account_id)
    references public.provider_subscriptions(id, provider_account_id) on delete restrict,
  check (trial_ends_at = trial_started_at + make_interval(days => trial_days))
);

create index provider_subscription_trial_claims_due_idx
  on public.provider_subscription_trial_claims(trial_ends_at, provider_account_id);

create table public.provider_subscription_lifecycle_operations (
  id uuid primary key default gen_random_uuid(),
  provider_account_id uuid not null
    references public.provider_accounts(id) on delete restrict,
  operation_type text not null
    check (operation_type in ('trial_to_free')),
  source_subscription_id uuid not null,
  target_subscription_id uuid not null,
  idempotency_key text not null
    check (char_length(btrim(idempotency_key)) between 8 and 160),
  operation_data jsonb not null default '{}'::jsonb
    check (jsonb_typeof(operation_data) = 'object'),
  created_at timestamptz not null default now(),
  foreign key (source_subscription_id, provider_account_id)
    references public.provider_subscriptions(id, provider_account_id) on delete restrict,
  foreign key (target_subscription_id, provider_account_id)
    references public.provider_subscriptions(id, provider_account_id) on delete restrict,
  unique (provider_account_id, operation_type, idempotency_key),
  unique (source_subscription_id, operation_type),
  check (source_subscription_id <> target_subscription_id)
);

create index provider_subscription_lifecycle_operations_target_idx
  on public.provider_subscription_lifecycle_operations(target_subscription_id, created_at desc);

alter table public.provider_subscription_trial_claims enable row level security;
alter table public.provider_subscription_lifecycle_operations enable row level security;

revoke all on public.provider_subscription_trial_claims,
  public.provider_subscription_lifecycle_operations
  from public, anon, authenticated, service_role;

create or replace function public.provider_subscription_lifecycle_write_guard()
returns trigger
language plpgsql
set search_path = 'pg_catalog', 'public'
as $function$
begin
  if current_user not in ('postgres', 'supabase_admin') then
    raise exception using
      errcode = '42501',
      message = 'provider_subscription_lifecycle_write_requires_trusted_rpc';
  end if;
  if tg_op = 'DELETE' or tg_op = 'UPDATE' then
    raise exception using errcode = '55000',
      message = 'provider_subscription_lifecycle_history_is_immutable';
  end if;
  return new;
end;
$function$;

create trigger provider_subscription_trial_claim_write_guard
before insert or update or delete on public.provider_subscription_trial_claims
for each row execute function public.provider_subscription_lifecycle_write_guard();

create trigger provider_subscription_lifecycle_operation_write_guard
before insert or update or delete on public.provider_subscription_lifecycle_operations
for each row execute function public.provider_subscription_lifecycle_write_guard();

-- Subscription state, entitlement snapshots and lifecycle events can only be
-- written by trusted SECURITY DEFINER transactions or database migrations.
create or replace function public.provider_subscription_record_write_guard()
returns trigger
language plpgsql
set search_path = 'pg_catalog', 'public'
as $function$
begin
  if current_user not in ('postgres', 'supabase_admin') then
    raise exception using
      errcode = '42501',
      message = 'provider_subscription_write_requires_trusted_rpc';
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$function$;

drop trigger if exists provider_subscriptions_trusted_write_guard on public.provider_subscriptions;
create trigger provider_subscriptions_trusted_write_guard
before insert or update or delete on public.provider_subscriptions
for each row execute function public.provider_subscription_record_write_guard();

drop trigger if exists provider_subscription_entitlements_trusted_write_guard on public.provider_subscription_entitlements;
create trigger provider_subscription_entitlements_trusted_write_guard
before insert or update or delete on public.provider_subscription_entitlements
for each row execute function public.provider_subscription_record_write_guard();

drop trigger if exists subscription_events_trusted_insert_guard on public.subscription_events;
create trigger subscription_events_trusted_insert_guard
before insert on public.subscription_events
for each row execute function public.provider_subscription_record_write_guard();

-- A trial is promised a specific perpetual Free fallback. Keep its plan, price
-- version, feature mappings and mapped feature activation intact until conversion.
create or replace function public.provider_trial_free_fallback_plan_guard()
returns trigger
language plpgsql
set search_path = 'pg_catalog', 'public'
as $function$
begin
  if (
    exists (
      select 1
      from public.subscription_plan_versions fallback_price
      join public.provider_subscription_trial_claims trial_claim
        on trial_claim.free_fallback_plan_version_id = fallback_price.id
      join public.provider_subscriptions trial_subscription
        on trial_subscription.id = trial_claim.subscription_id
       and trial_subscription.provider_account_id = trial_claim.provider_account_id
      where fallback_price.plan_id = old.id
        and trial_subscription.status = 'trialing'
    )
    or exists (
      select 1
      from public.provider_subscriptions free_subscription
      join public.subscription_plan_versions free_price
        on free_price.id = free_subscription.plan_version_id
      join public.subscription_plans free_plan
        on free_plan.id = free_price.plan_id
      where free_plan.id = old.id
        and free_plan.tier_code = 'free'
        and free_subscription.status = 'active'
    )
  ) and (
    new.active is distinct from true
    or new.tier_code is distinct from old.tier_code
    or new.audience is distinct from old.audience
  ) then
    raise exception using
      errcode = '55000',
      message = 'free_fallback_plan_locked_by_active_trial_or_subscription';
  end if;
  return new;
end;
$function$;

create trigger provider_trial_free_fallback_plan_guard
before update on public.subscription_plans
for each row execute function public.provider_trial_free_fallback_plan_guard();

create or replace function public.provider_trial_free_fallback_price_guard()
returns trigger
language plpgsql
set search_path = 'pg_catalog', 'public'
as $function$
begin
  if (
    exists (
      select 1
      from public.provider_subscription_trial_claims trial_claim
      join public.provider_subscriptions trial_subscription
        on trial_subscription.id = trial_claim.subscription_id
       and trial_subscription.provider_account_id = trial_claim.provider_account_id
      where trial_claim.free_fallback_plan_version_id = old.id
        and trial_subscription.status = 'trialing'
    )
    or exists (
      select 1
      from public.provider_subscriptions free_subscription
      join public.subscription_plan_versions free_price
        on free_price.id = free_subscription.plan_version_id
      join public.subscription_plans free_plan
        on free_plan.id = free_price.plan_id
      where free_subscription.plan_version_id = old.id
        and free_subscription.status = 'active'
        and free_plan.tier_code = 'free'
    )
  ) and (
    new.sales_enabled is distinct from true
    or new.sales_ends_at is not null
    or new.sales_starts_at > now()
    or new.plan_id is distinct from old.plan_id
  ) then
    raise exception using
      errcode = '55000',
      message = 'free_fallback_price_locked_by_active_trial_or_subscription';
  end if;
  return new;
end;
$function$;

create trigger provider_trial_free_fallback_price_guard
before update on public.subscription_plan_versions
for each row execute function public.provider_trial_free_fallback_price_guard();

create or replace function public.provider_trial_free_fallback_mapping_guard()
returns trigger
language plpgsql
set search_path = 'pg_catalog', 'public'
as $function$
begin
  if tg_op in ('UPDATE', 'DELETE') and (
    exists (
      select 1
      from public.provider_subscription_trial_claims trial_claim
      join public.provider_subscriptions trial_subscription
        on trial_subscription.id = trial_claim.subscription_id
       and trial_subscription.provider_account_id = trial_claim.provider_account_id
      where trial_claim.free_fallback_plan_version_id = old.plan_version_id
        and trial_subscription.status = 'trialing'
    )
    or exists (
      select 1
      from public.provider_subscriptions free_subscription
      join public.subscription_plan_versions free_price
        on free_price.id = free_subscription.plan_version_id
      join public.subscription_plans free_plan
        on free_plan.id = free_price.plan_id
      where free_subscription.plan_version_id = old.plan_version_id
        and free_subscription.status = 'active'
        and free_plan.tier_code = 'free'
    )
  ) then
    raise exception using
      errcode = '55000',
      message = 'free_fallback_entitlements_locked_by_active_trial_or_subscription';
  end if;

  if tg_op in ('INSERT', 'UPDATE') and (
    exists (
      select 1
      from public.provider_subscription_trial_claims trial_claim
      join public.provider_subscriptions trial_subscription
        on trial_subscription.id = trial_claim.subscription_id
       and trial_subscription.provider_account_id = trial_claim.provider_account_id
      where trial_claim.free_fallback_plan_version_id = new.plan_version_id
        and trial_subscription.status = 'trialing'
    )
    or exists (
      select 1
      from public.provider_subscriptions free_subscription
      join public.subscription_plan_versions free_price
        on free_price.id = free_subscription.plan_version_id
      join public.subscription_plans free_plan
        on free_plan.id = free_price.plan_id
      where free_subscription.plan_version_id = new.plan_version_id
        and free_subscription.status = 'active'
        and free_plan.tier_code = 'free'
    )
  ) then
    raise exception using
      errcode = '55000',
      message = 'free_fallback_entitlements_locked_by_active_trial_or_subscription';
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$function$;

create trigger provider_trial_free_fallback_mapping_guard
before insert or update or delete on public.subscription_plan_version_features
for each row execute function public.provider_trial_free_fallback_mapping_guard();

create or replace function public.provider_trial_free_fallback_feature_guard()
returns trigger
language plpgsql
set search_path = 'pg_catalog', 'public'
as $function$
begin
  if (
    exists (
      select 1
      from public.subscription_plan_version_features mapping_record
      join public.provider_subscription_trial_claims trial_claim
        on trial_claim.free_fallback_plan_version_id = mapping_record.plan_version_id
      join public.provider_subscriptions trial_subscription
        on trial_subscription.id = trial_claim.subscription_id
       and trial_subscription.provider_account_id = trial_claim.provider_account_id
      where mapping_record.feature_id = old.id
        and trial_subscription.status = 'trialing'
    )
    or exists (
      select 1
      from public.subscription_plan_version_features mapping_record
      join public.provider_subscriptions free_subscription
        on free_subscription.plan_version_id = mapping_record.plan_version_id
      join public.subscription_plan_versions free_price
        on free_price.id = free_subscription.plan_version_id
      join public.subscription_plans free_plan
        on free_plan.id = free_price.plan_id
      where mapping_record.feature_id = old.id
        and free_subscription.status = 'active'
        and free_plan.tier_code = 'free'
    )
  ) and (
    (old.active and not new.active)
    or new.commercial_classification is distinct from old.commercial_classification
  ) then
    raise exception using
      errcode = '55000',
      message = 'free_fallback_feature_locked_by_active_trial_or_subscription';
  end if;
  return new;
end;
$function$;

create trigger provider_trial_free_fallback_feature_guard
before update on public.subscription_features
for each row execute function public.provider_trial_free_fallback_feature_guard();

create or replace function private.provider_subscription_monthly_period_boundary(
  p_anchor timestamptz,
  p_month_offset integer
)
returns timestamptz
language plpgsql
stable
set search_path = 'pg_catalog'
as $function$
declare
  v_local_anchor timestamp without time zone;
  v_month_start timestamp without time zone;
  v_month_last_day date;
begin
  if p_anchor is null or p_month_offset is null
     or p_month_offset < 0 or p_month_offset > 120000 then
    raise exception using errcode = '22023',
      message = 'provider_subscription_monthly_period_boundary_invalid';
  end if;

  v_local_anchor := p_anchor at time zone 'Africa/Nairobi';
  v_month_start :=
    date_trunc('month', v_local_anchor) + (p_month_offset * interval '1 month');
  v_month_last_day :=
    (v_month_start + interval '1 month' - interval '1 day')::date;

  return (
    v_month_start::date
    + least(
        extract(day from v_local_anchor)::integer,
        extract(day from v_month_last_day)::integer
      ) - 1
    + v_local_anchor::time
  ) at time zone 'Africa/Nairobi';
end;
$function$;

revoke all on function private.provider_subscription_monthly_period_boundary(timestamptz, integer)
  from public, anon, authenticated, service_role;

create or replace function public.provider_start_subscription_trial(
  p_provider_account_id uuid,
  p_plan_version_id uuid,
  p_terms_accepted boolean,
  p_idempotency_key text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := (select auth.uid());
  v_now timestamptz := clock_timestamp();
  v_provider_type text;
  v_provider_status text;
  v_plan_id uuid;
  v_tier_code text;
  v_audience text;
  v_currency text;
  v_amount bigint;
  v_interval text;
  v_trial_days integer;
  v_paid_sales_starts_at timestamptz;
  v_paid_sales_ends_at timestamptz;
  v_trial_end timestamptz;
  v_free_fallback_plan_version_id uuid;
  v_mapping_count integer;
  v_active_mapping_count integer;
  v_existing_claim public.provider_subscription_trial_claims%rowtype;
  v_current_subscription_id uuid;
  v_current_status text;
  v_current_tier text;
  v_subscription_id uuid;
begin
  if v_actor is null then
    raise exception using errcode = '28000', message = 'authentication_required';
  end if;

  if p_provider_account_id is null or p_plan_version_id is null
     or p_terms_accepted is distinct from true
     or p_idempotency_key is null
     or char_length(btrim(p_idempotency_key)) not between 8 and 160 then
    raise exception using errcode = '22023', message = 'subscription_trial_request_invalid';
  end if;

  if not public.provider_account_can_manage_billing(p_provider_account_id) then
    raise exception using errcode = '42501', message = 'provider_billing_management_required';
  end if;

  select provider_record.provider_type, provider_record.status
    into v_provider_type, v_provider_status
  from public.provider_accounts provider_record
  where provider_record.id = p_provider_account_id
  for update;

  if not found or v_provider_status <> 'active' then
    raise exception using errcode = '42501', message = 'active_provider_account_required';
  end if;

  select *
    into v_existing_claim
  from public.provider_subscription_trial_claims
  where provider_account_id = p_provider_account_id
  for update;

  if found then
    if v_existing_claim.idempotency_key = btrim(p_idempotency_key)
       and v_existing_claim.plan_version_id = p_plan_version_id then
      return v_existing_claim.subscription_id;
    end if;
    raise exception using errcode = '23505', message = 'provider_trial_already_consumed';
  end if;

  -- Begin the trial clock only after the provider row lock has been acquired.
  v_now := clock_timestamp();

  select plan_record.id, plan_record.tier_code, plan_record.audience,
         price_record.currency_code, price_record.amount_minor,
         price_record.billing_interval, price_record.trial_days,
         price_record.sales_starts_at, price_record.sales_ends_at
    into v_plan_id, v_tier_code, v_audience, v_currency, v_amount,
         v_interval, v_trial_days, v_paid_sales_starts_at, v_paid_sales_ends_at
  from public.subscription_plan_versions price_record
  join public.subscription_plans plan_record
    on plan_record.id = price_record.plan_id
  where price_record.id = p_plan_version_id
    and plan_record.active
    and price_record.sales_enabled
    and price_record.sales_starts_at <= v_now
    and (price_record.sales_ends_at is null or price_record.sales_ends_at > v_now)
  for share of plan_record, price_record;

  if not found then
    raise exception using errcode = 'P0002', message = 'published_subscription_price_not_found';
  end if;

  -- Lock every paid-plan mapping and feature while the trial entitlement
  -- snapshot is created. Do not silently drop an inactive feature from a trial.
  perform 1
  from public.subscription_plan_version_features mapping_record
  join public.subscription_features feature_record
    on feature_record.id = mapping_record.feature_id
  where mapping_record.plan_version_id = p_plan_version_id
  order by feature_record.id
  for share of mapping_record, feature_record;

  select count(*), count(*) filter (where feature_record.active)
    into v_mapping_count, v_active_mapping_count
  from public.subscription_plan_version_features mapping_record
  join public.subscription_features feature_record
    on feature_record.id = mapping_record.feature_id
  where mapping_record.plan_version_id = p_plan_version_id;

  if v_mapping_count = 0 or v_mapping_count <> v_active_mapping_count then
    raise exception using errcode = '23514', message = 'paid_trial_plan_requires_all_active_entitlements';
  end if;

  if v_tier_code is null or v_tier_code not in ('bronze', 'silver', 'gold')
     or (v_audience <> 'both' and v_audience <> v_provider_type)
     or v_currency <> 'KES'
     or v_amount <= 0
     or v_trial_days < 1 or v_trial_days > 90 then
    raise exception using errcode = '22023', message = 'subscription_price_not_eligible_for_paid_trial';
  end if;

  -- Pin the trial to a specific perpetual Free price version. The expiry
  -- worker must not silently switch to a different Free offer if the owner
  -- publishes a replacement during the owner-configured trial.
  select free_price.id
    into v_free_fallback_plan_version_id
  from public.subscription_plans free_plan
  join public.subscription_plan_versions free_price
    on free_price.plan_id = free_plan.id
  where free_plan.tier_code = 'free'
    and free_plan.audience = v_provider_type
    and free_plan.active
    and free_price.billing_interval = 'monthly'
    and free_price.currency_code = 'KES'
    and free_price.amount_minor = 0
    and free_price.trial_days = 0
    and free_price.sales_enabled
    and free_price.sales_starts_at <= v_now
    and free_price.sales_ends_at is null
    and exists (
      select 1
      from public.subscription_plan_version_features free_mapping
      join public.subscription_features free_feature
        on free_feature.id = free_mapping.feature_id
      where free_mapping.plan_version_id = free_price.id
        and free_feature.active
    )
    and not exists (
      select 1
      from public.subscription_plan_version_features invalid_mapping
      join public.subscription_features invalid_feature
        on invalid_feature.id = invalid_mapping.feature_id
      where invalid_mapping.plan_version_id = free_price.id
        and not invalid_feature.active
    )
  order by free_price.version_number desc, free_price.created_at desc
  limit 1
  for share of free_plan, free_price;

  if not found then
    raise exception using errcode = '55000', message = 'published_free_fallback_required_before_trial';
  end if;

  -- Pin and lock every feature mapping and feature definition for the chosen
  -- Free version. The snapshot can be used only if every mapping is active.
  perform 1
  from public.subscription_plan_version_features mapping_record
  join public.subscription_features feature_record
    on feature_record.id = mapping_record.feature_id
  where mapping_record.plan_version_id = v_free_fallback_plan_version_id
  order by feature_record.id
  for share of mapping_record, feature_record;

  select count(*), count(*) filter (where feature_record.active)
    into v_mapping_count, v_active_mapping_count
  from public.subscription_plan_version_features mapping_record
  join public.subscription_features feature_record
    on feature_record.id = mapping_record.feature_id
  where mapping_record.plan_version_id = v_free_fallback_plan_version_id;

  if v_mapping_count = 0 or v_mapping_count <> v_active_mapping_count then
    raise exception using errcode = '55000', message = 'published_free_fallback_requires_all_active_entitlements';
  end if;

  -- Re-evaluate the paid price window after all provider/catalogue locks.
  v_now := clock_timestamp();
  if v_paid_sales_starts_at > v_now
     or (v_paid_sales_ends_at is not null and v_paid_sales_ends_at <= v_now) then
    raise exception using errcode = '55000', message = 'published_subscription_price_window_elapsed';
  end if;

  select subscription_record.id, subscription_record.status, current_plan.tier_code
    into v_current_subscription_id, v_current_status, v_current_tier
  from public.provider_subscriptions subscription_record
  left join public.subscription_plan_versions current_price
    on current_price.id = subscription_record.plan_version_id
  left join public.subscription_plans current_plan
    on current_plan.id = current_price.plan_id
  where subscription_record.provider_account_id = p_provider_account_id
    and subscription_record.status in (
      'pending', 'trialing', 'active', 'past_due', 'grace_period', 'incomplete'
    )
  order by subscription_record.created_at desc
  limit 1
  for update of subscription_record;

  v_now := clock_timestamp();
  if v_paid_sales_starts_at > v_now
     or (v_paid_sales_ends_at is not null and v_paid_sales_ends_at <= v_now) then
    raise exception using errcode = '55000', message = 'published_subscription_price_window_elapsed';
  end if;

  if v_current_subscription_id is not null then
    if v_current_status <> 'active' or v_current_tier is distinct from 'free' then
      raise exception using errcode = '55000', message = 'provider_subscription_already_current';
    end if;

    update public.provider_subscription_entitlements
    set effective_until = v_now
    where subscription_id = v_current_subscription_id
      and provider_account_id = p_provider_account_id
      and (effective_until is null or effective_until > v_now);

    update public.provider_subscriptions
    set status = 'expired',
        ended_at = v_now,
        updated_at = v_now
    where id = v_current_subscription_id
      and provider_account_id = p_provider_account_id;

    insert into public.subscription_events (
      provider_account_id, subscription_id, actor_user_id, event_type, event_data
    )
    values (
      p_provider_account_id, v_current_subscription_id, v_actor,
      'free_plan.replaced_by_trial',
      jsonb_build_object(
        'plan_version_id', p_plan_version_id,
        'replacement_at', v_now,
        'reason', 'provider_started_first_paid_trial'
      )
    );
  end if;

  v_trial_end := v_now + make_interval(days => v_trial_days);

  insert into public.provider_subscriptions (
    provider_account_id, plan_version_id, status,
    billing_interval, currency_code, amount_minor,
    started_at, current_period_start, current_period_end,
    trial_ends_at, created_by, created_at, updated_at
  )
  values (
    p_provider_account_id, p_plan_version_id, 'trialing',
    v_interval, v_currency, v_amount,
    v_now, v_now, v_trial_end,
    v_trial_end, v_actor, v_now, v_now
  )
  returning id into v_subscription_id;

  insert into public.provider_subscription_entitlements (
    subscription_id, provider_account_id, feature_key, feature_value,
    effective_from, effective_until
  )
  select
    v_subscription_id,
    p_provider_account_id,
    feature_record.feature_key,
    mapping_record.feature_value,
    v_now,
    null
  from public.subscription_plan_version_features mapping_record
  join public.subscription_features feature_record
    on feature_record.id = mapping_record.feature_id
  where mapping_record.plan_version_id = p_plan_version_id
    and feature_record.active;

  if not found then
    raise exception using errcode = '23514', message = 'paid_trial_plan_requires_active_entitlements';
  end if;

  insert into public.provider_subscription_trial_claims (
    provider_account_id, subscription_id, plan_version_id, free_fallback_plan_version_id,
    actor_user_id, idempotency_key, terms_version, terms_accepted_at,
    terms_acceptance_channel, trial_started_at, trial_ends_at, trial_days
  )
  values (
    p_provider_account_id, v_subscription_id, p_plan_version_id, v_free_fallback_plan_version_id,
    v_actor, btrim(p_idempotency_key), 'provider-trial-free-fallback-v1',
    v_now, 'provider_billing_workspace', v_now, v_trial_end, v_trial_days
  );

  insert into public.subscription_events (
    provider_account_id, subscription_id, actor_user_id, event_type, event_data
  )
  values (
    p_provider_account_id, v_subscription_id, v_actor,
    'trial.started',
    jsonb_build_object(
      'plan_version_id', p_plan_version_id,
      'billing_interval', v_interval,
      'currency_code', v_currency,
      'amount_minor', v_amount,
      'trial_started_at', v_now,
      'trial_ends_at', v_trial_end,
      'trial_duration_days', v_trial_days,
      'trial_duration_hours', v_trial_days * 24,
      'payment_attempted', false,
      'terms_version', 'provider-trial-free-fallback-v1',
      'terms_accepted_at', v_now,
      'terms_acceptance_channel', 'provider_billing_workspace',
      'payment_collected', false,
      'recurring_payment_authorized', false
    )
  );

  return v_subscription_id;
end;
$function$;

revoke all on function public.provider_start_subscription_trial(uuid, uuid, boolean, text)
  from public, anon, service_role;
grant execute on function public.provider_start_subscription_trial(uuid, uuid, boolean, text)
  to authenticated;

create or replace function public.expire_unpaid_provider_trial_to_free(
  p_subscription_id uuid,
  p_idempotency_key text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_role text := coalesce((select auth.jwt() ->> 'role'), '');
  v_now timestamptz := clock_timestamp();
  v_provider_account_id uuid;
  v_provider_type text;
  v_provider_status text;
  v_trial_status text;
  v_trial_end timestamptz;
  v_free_plan_version_id uuid;
  v_free_plan_id uuid;
  v_free_period_end timestamptz;
  v_mapping_count integer;
  v_active_mapping_count integer;
  v_new_subscription_id uuid;
  v_existing_operation public.provider_subscription_lifecycle_operations%rowtype;
begin
  if v_role <> 'service_role' and session_user not in ('postgres', 'supabase_admin') then
    raise exception using errcode = '42501', message = 'subscription_trial_expiry_worker_required';
  end if;

  if p_subscription_id is null or p_idempotency_key is null
     or char_length(btrim(p_idempotency_key)) not between 8 and 160 then
    raise exception using errcode = '22023', message = 'subscription_trial_expiry_request_invalid';
  end if;

  select *
    into v_existing_operation
  from public.provider_subscription_lifecycle_operations
  where source_subscription_id = p_subscription_id
    and operation_type = 'trial_to_free';

  if found then
    return v_existing_operation.target_subscription_id;
  end if;

  select subscription_record.provider_account_id,
         subscription_record.status,
         subscription_record.trial_ends_at,
         trial_claim.free_fallback_plan_version_id
    into v_provider_account_id, v_trial_status, v_trial_end, v_free_plan_version_id
  from public.provider_subscriptions subscription_record
  join public.provider_subscription_trial_claims trial_claim
    on trial_claim.subscription_id = subscription_record.id
   and trial_claim.provider_account_id = subscription_record.provider_account_id
  where subscription_record.id = p_subscription_id
  for update of subscription_record;

  if not found then
    raise exception using errcode = 'P0002', message = 'provider_trial_not_found';
  end if;

  -- Re-check after acquiring the subscription row lock so concurrent retries
  -- return the result committed by the first worker rather than failing stale state.
  select *
    into v_existing_operation
  from public.provider_subscription_lifecycle_operations
  where source_subscription_id = p_subscription_id
    and operation_type = 'trial_to_free';

  if found then
    return v_existing_operation.target_subscription_id;
  end if;

  if v_trial_status <> 'trialing' or v_trial_end is null or v_trial_end > v_now then
    raise exception using errcode = '55000', message = 'provider_trial_not_due_for_expiry';
  end if;

  select provider_record.provider_type, provider_record.status
    into v_provider_type, v_provider_status
  from public.provider_accounts provider_record
  where provider_record.id = v_provider_account_id
  for update;

  if not found or v_provider_status <> 'active' then
    raise exception using errcode = '55000', message = 'provider_account_not_active_for_free_conversion';
  end if;

  select free_plan.id
    into v_free_plan_id
  from public.subscription_plans free_plan
  join public.subscription_plan_versions free_price
    on free_price.plan_id = free_plan.id
  where free_price.id = v_free_plan_version_id
    and free_plan.tier_code = 'free'
    and free_plan.audience = v_provider_type
    and free_price.billing_interval = 'monthly'
    and free_price.currency_code = 'KES'
    and free_price.amount_minor = 0
    and free_price.trial_days = 0
    and exists (
      select 1
      from public.subscription_plan_version_features free_mapping
      join public.subscription_features free_feature
        on free_feature.id = free_mapping.feature_id
      where free_mapping.plan_version_id = free_price.id
        and free_feature.active
    )
  for share of free_plan, free_price;

  if not found then
    raise exception using errcode = '55000', message = 'published_free_plan_not_available_for_provider';
  end if;

  perform 1
  from public.subscription_plan_version_features mapping_record
  join public.subscription_features feature_record
    on feature_record.id = mapping_record.feature_id
  where mapping_record.plan_version_id = v_free_plan_version_id
  order by feature_record.id
  for share of mapping_record, feature_record;

  select count(*), count(*) filter (where feature_record.active)
    into v_mapping_count, v_active_mapping_count
  from public.subscription_plan_version_features mapping_record
  join public.subscription_features feature_record
    on feature_record.id = mapping_record.feature_id
  where mapping_record.plan_version_id = v_free_plan_version_id;

  if v_mapping_count = 0 or v_mapping_count <> v_active_mapping_count then
    raise exception using errcode = '55000', message = 'free_fallback_entitlements_changed';
  end if;

  v_now := clock_timestamp();
  if v_trial_end > v_now then
    raise exception using errcode = '55000', message = 'provider_trial_not_due_for_expiry';
  end if;

  -- The Free usage period is anchored to the conversion timestamp. Each
  -- monthly boundary is calculated from that original anchor, so Jan 31 ->
  -- Feb 28/29 -> Mar 31 rather than drifting permanently to day 28/29.
  v_free_period_end :=
    private.provider_subscription_monthly_period_boundary(v_now, 1);

  -- This release has no recurring-payment authorization or gateway writer.
  -- Therefore a trial reaching its end follows the no-authorization path only.
  update public.provider_subscription_entitlements
  set effective_until = v_now
  where subscription_id = p_subscription_id
    and provider_account_id = v_provider_account_id
    and (effective_until is null or effective_until > v_now);

  update public.provider_subscriptions
  set status = 'expired',
      ended_at = v_now,
      updated_at = v_now
  where id = p_subscription_id
    and provider_account_id = v_provider_account_id;

  insert into public.subscription_events (
    provider_account_id, subscription_id, actor_user_id, event_type, event_data
  )
  values (
    v_provider_account_id, p_subscription_id, null,
    'trial.expired',
    jsonb_build_object(
      'trial_ends_at', v_trial_end,
      'expired_at', v_now,
      'payment_attempted', false,
      'payment_collected', false,
      'reason', 'no_recurring_payment_authorization_or_gateway_available'
    )
  );

  insert into public.provider_subscriptions (
    provider_account_id, plan_version_id, status,
    billing_interval, currency_code, amount_minor,
    started_at, current_period_start, current_period_end,
    trial_ends_at, grace_ends_at, cancel_at_period_end,
    cancelled_at, ended_at, created_by, created_at, updated_at
  )
  values (
    v_provider_account_id, v_free_plan_version_id, 'active',
    'monthly', 'KES', 0,
    v_now, v_now, v_free_period_end,
    null, null, false,
    null, null, null, v_now, v_now
  )
  returning id into v_new_subscription_id;

  insert into public.provider_subscription_entitlements (
    subscription_id, provider_account_id, feature_key, feature_value,
    effective_from, effective_until
  )
  select
    v_new_subscription_id,
    v_provider_account_id,
    feature_record.feature_key,
    mapping_record.feature_value,
    v_now,
    null
  from public.subscription_plan_version_features mapping_record
  join public.subscription_features feature_record
    on feature_record.id = mapping_record.feature_id
  where mapping_record.plan_version_id = v_free_plan_version_id
    and feature_record.active;

  if not found then
    raise exception using errcode = '23514', message = 'free_plan_requires_active_entitlements';
  end if;

  insert into public.provider_subscription_lifecycle_operations (
    provider_account_id, operation_type, source_subscription_id,
    target_subscription_id, idempotency_key, operation_data
  )
  values (
    v_provider_account_id, 'trial_to_free', p_subscription_id,
    v_new_subscription_id, btrim(p_idempotency_key),
    jsonb_build_object(
      'free_plan_id', v_free_plan_id,
      'free_plan_version_id', v_free_plan_version_id,
      'trial_ended_at', v_trial_end,
      'converted_at', v_now,
      'currency_code', 'KES',
      'amount_minor', 0,
      'billing_interval', 'monthly',
      'payment_attempted', false,
      'payment_collected', false,
      'monthly_cycle_timezone', 'Africa/Nairobi'
    )
  );

  insert into public.subscription_events (
    provider_account_id, subscription_id, actor_user_id, event_type, event_data
  )
  values (
    v_provider_account_id, v_new_subscription_id, null,
    'subscription.downgraded_to_free',
    jsonb_build_object(
      'source_subscription_id', p_subscription_id,
      'plan_version_id', v_free_plan_version_id,
      'effective_at', v_now,
      'cycle_start', v_now,
      'cycle_end', v_free_period_end,
      'data_retained', true,
      'confirmed_appointments_cancelled', false
    )
  );

  return v_new_subscription_id;
end;
$function$;

revoke all on function public.expire_unpaid_provider_trial_to_free(uuid, text)
  from public, anon, authenticated;
grant execute on function public.expire_unpaid_provider_trial_to_free(uuid, text)
  to service_role;

create or replace function public.expire_due_provider_subscription_trials(
  p_batch_size integer default 100
)
returns integer
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_role text := coalesce((select auth.jwt() ->> 'role'), '');
  v_trial record;
  v_processed integer := 0;
  v_batch_size integer := least(greatest(coalesce(p_batch_size, 100), 1), 500);
begin
  if v_role <> 'service_role' and session_user not in ('postgres', 'supabase_admin') then
    raise exception using errcode = '42501', message = 'subscription_trial_expiry_worker_required';
  end if;

  for v_trial in
    select subscription_record.id
    from public.provider_subscriptions subscription_record
    where subscription_record.status = 'trialing'
      and subscription_record.trial_ends_at <= clock_timestamp()
    order by subscription_record.trial_ends_at, subscription_record.id
    limit v_batch_size
    for update skip locked
  loop
    begin
      perform public.expire_unpaid_provider_trial_to_free(
        v_trial.id,
        'trial-to-free:' || v_trial.id::text
      );
      v_processed := v_processed + 1;
    exception when others then
      raise warning 'trial_expiry_conversion_failed subscription_id=% sqlstate=%',
        v_trial.id, sqlstate;
    end;
  end loop;

  return v_processed;
end;
$function$;

revoke all on function public.expire_due_provider_subscription_trials(integer)
  from public, anon, authenticated;
grant execute on function public.expire_due_provider_subscription_trials(integer)
  to service_role;

create or replace function public.advance_due_provider_free_subscription_periods(
  p_batch_size integer default 100
)
returns integer
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_role text := coalesce((select auth.jwt() ->> 'role'), '');
  v_subscription record;
  v_now timestamptz;
  v_anchor_local timestamp without time zone;
  v_now_local timestamp without time zone;
  v_month_offset integer;
  v_new_period_start timestamptz;
  v_new_period_end timestamptz;
  v_advanced integer := 0;
  v_batch_size integer := least(greatest(coalesce(p_batch_size, 100), 1), 500);
begin
  if v_role <> 'service_role' and session_user not in ('postgres', 'supabase_admin') then
    raise exception using errcode = '42501', message = 'subscription_free_period_worker_required';
  end if;

  for v_subscription in
    select subscription_record.id,
           subscription_record.provider_account_id,
           subscription_record.started_at,
           subscription_record.current_period_start,
           subscription_record.current_period_end
    from public.provider_subscriptions subscription_record
    join public.subscription_plan_versions price_record
      on price_record.id = subscription_record.plan_version_id
    join public.subscription_plans plan_record
      on plan_record.id = price_record.plan_id
    where subscription_record.status = 'active'
      and plan_record.tier_code = 'free'
      and subscription_record.started_at is not null
      and subscription_record.current_period_end <= clock_timestamp()
    order by subscription_record.current_period_end, subscription_record.id
    limit v_batch_size
    for update of subscription_record skip locked
  loop
    begin
      v_now := clock_timestamp();
      v_anchor_local := v_subscription.started_at at time zone 'Africa/Nairobi';
      v_now_local := v_now at time zone 'Africa/Nairobi';

      v_month_offset :=
        (extract(year from v_now_local)::integer - extract(year from v_anchor_local)::integer) * 12
        + extract(month from v_now_local)::integer
        - extract(month from v_anchor_local)::integer;

      if v_month_offset < 0 then
        raise exception 'free_subscription_anchor_is_after_current_period';
      end if;

      v_new_period_start :=
        private.provider_subscription_monthly_period_boundary(
          v_subscription.started_at, v_month_offset
        );

      if v_new_period_start > v_now then
        v_month_offset := v_month_offset - 1;
      end if;

      if v_month_offset < 0 then
        raise exception 'free_subscription_period_offset_invalid';
      end if;

      v_new_period_start :=
        private.provider_subscription_monthly_period_boundary(
          v_subscription.started_at, v_month_offset
        );
      v_new_period_end :=
        private.provider_subscription_monthly_period_boundary(
          v_subscription.started_at, v_month_offset + 1
        );

      if v_new_period_start > v_now
         or v_new_period_start < v_subscription.current_period_end
         or v_new_period_end <= v_now
         or v_new_period_end <= v_subscription.current_period_end then
        raise exception 'free_subscription_period_rollover_invalid';
      end if;

      update public.provider_subscriptions
      set current_period_start = v_new_period_start,
          current_period_end = v_new_period_end,
          updated_at = v_now
      where id = v_subscription.id
        and provider_account_id = v_subscription.provider_account_id;

      insert into public.subscription_events (
        provider_account_id, subscription_id, actor_user_id, event_type, event_data
      )
      values (
        v_subscription.provider_account_id,
        v_subscription.id,
        null,
        'free_period.rolled_over',
        jsonb_build_object(
          'previous_period_start', v_subscription.current_period_start,
          'previous_period_end', v_subscription.current_period_end,
          'current_period_start', v_new_period_start,
          'current_period_end', v_new_period_end,
          'monthly_cycle_anchor', v_subscription.started_at,
          'monthly_cycle_timezone', 'Africa/Nairobi',
          'payment_attempted', false,
          'payment_collected', false
        )
      );

      v_advanced := v_advanced + 1;
    exception when others then
      raise warning 'free_period_rollover_failed subscription_id=% sqlstate=%',
        v_subscription.id, sqlstate;
    end;
  end loop;

  return v_advanced;
end;
$function$;

revoke all on function public.advance_due_provider_free_subscription_periods(integer)
  from public, anon, authenticated;
grant execute on function public.advance_due_provider_free_subscription_periods(integer)
  to service_role;

-- The one-minute cron job is dormant until this migration is approved and applied.
-- Every operation is idempotent; if no published Free plan exists, the worker logs
-- a warning and leaves the trial unchanged rather than destructively expiring access.
do $cron$
declare
  v_job_id bigint;
begin
  select jobid into v_job_id
  from cron.job
  where jobname = 'lilland-provider-trial-expiry-free-downgrade-v1';

  if v_job_id is not null then
    perform cron.unschedule(v_job_id);
  end if;

  perform cron.schedule(
    'lilland-provider-trial-expiry-free-downgrade-v1',
    '* * * * *',
    'select public.expire_due_provider_subscription_trials(100);'
  );

  select jobid into v_job_id
  from cron.job
  where jobname = 'lilland-provider-free-period-rollover-v1';

  if v_job_id is not null then
    perform cron.unschedule(v_job_id);
  end if;

  perform cron.schedule(
    'lilland-provider-free-period-rollover-v1',
    '* * * * *',
    'select public.advance_due_provider_free_subscription_periods(100);'
  );
end;
$cron$;

comment on table public.provider_subscription_trial_claims is
  'One immutable first-trial claim per provider account. A Free plan does not consume eligibility.';
comment on table public.provider_subscription_lifecycle_operations is
  'Append-only idempotency ledger for subscription lifecycle conversions, including trial-to-Free.';
comment on function public.provider_start_subscription_trial(uuid, uuid, boolean, text) is
  'Starts one owner-configured 1–90 day paid-plan trial (default seven days) after an authorized provider billing actor accepts the trial/Free fallback terms and selects a published price with a pinned published Free fallback. No payment is collected or attempted.';
comment on function public.expire_unpaid_provider_trial_to_free(uuid, text) is
  'Converts an expired unpaid trial to the matching published zero-price Free plan. No payment is attempted or collected.';
comment on function public.expire_due_provider_subscription_trials(integer) is
  'Service-role/cron batch worker for idempotent trial expiry and Free conversion.';
comment on function public.advance_due_provider_free_subscription_periods(integer) is
  'Service-role/cron batch worker that advances monthly Free usage periods from the original provider activation anchor without charging.';
comment on function private.provider_subscription_monthly_period_boundary(timestamptz, integer) is
  'Returns a Nairobi-local monthly boundary anchored to the original activation day/time and clamped to each month end.';

create or replace function public.provider_can_start_subscription_trial(
  p_provider_account_id uuid
)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := (select auth.uid());
  v_provider_type text;
  v_provider_status text;
  v_current_status text;
  v_current_tier text;
begin
  if v_actor is null or p_provider_account_id is null
     or not public.provider_account_can_manage_billing(p_provider_account_id) then
    return false;
  end if;

  select provider_record.provider_type, provider_record.status
    into v_provider_type, v_provider_status
  from public.provider_accounts provider_record
  where provider_record.id = p_provider_account_id;

  if not found or v_provider_status <> 'active' then
    return false;
  end if;

  if exists (
    select 1
    from public.provider_subscription_trial_claims trial_claim
    where trial_claim.provider_account_id = p_provider_account_id
  ) then
    return false;
  end if;

  select subscription_record.status, plan_record.tier_code
    into v_current_status, v_current_tier
  from public.provider_subscriptions subscription_record
  join public.subscription_plan_versions price_record
    on price_record.id = subscription_record.plan_version_id
  join public.subscription_plans plan_record
    on plan_record.id = price_record.plan_id
  where subscription_record.provider_account_id = p_provider_account_id
    and subscription_record.status in (
      'pending', 'trialing', 'active', 'past_due', 'grace_period', 'incomplete'
    )
  order by subscription_record.created_at desc
  limit 1;

  if found and not (v_current_status = 'active' and v_current_tier = 'free') then
    return false;
  end if;

  return exists (
    select 1
    from public.subscription_plans free_plan
    join public.subscription_plan_versions free_price
      on free_price.plan_id = free_plan.id
    where free_plan.tier_code = 'free'
      and free_plan.audience = v_provider_type
      and free_plan.active
      and free_price.billing_interval = 'monthly'
      and free_price.currency_code = 'KES'
      and free_price.amount_minor = 0
      and free_price.trial_days = 0
      and free_price.sales_enabled
      and free_price.sales_starts_at <= now()
      and free_price.sales_ends_at is null
      and exists (
        select 1
        from public.subscription_plan_version_features free_mapping
        join public.subscription_features free_feature
          on free_feature.id = free_mapping.feature_id
        where free_mapping.plan_version_id = free_price.id
          and free_feature.active
      )
      and not exists (
        select 1
        from public.subscription_plan_version_features invalid_mapping
        join public.subscription_features invalid_feature
          on invalid_feature.id = invalid_mapping.feature_id
        where invalid_mapping.plan_version_id = free_price.id
          and not invalid_feature.active
      )
  );
end;
$function$;

revoke all on function public.provider_can_start_subscription_trial(uuid)
  from public, anon, service_role;
grant execute on function public.provider_can_start_subscription_trial(uuid)
  to authenticated;

comment on function public.provider_can_start_subscription_trial(uuid) is
  'Request-bound UI eligibility hint for a provider billing owner/admin. The trial-start RPC repeats all authorization and eligibility checks.';
