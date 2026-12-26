-- Make the subscription catalogue exclusively configurable by the MFA-verified Lilland platform owner.
-- Add owner-authorized plan/feature/mapping RPCs and revoke the legacy catalogue-editor write paths.
-- No plans, features, prices, subscriptions or entitlement rows are seeded.

alter table public.subscription_plans
  add column if not exists tier_code text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.subscription_plans'::regclass
      and conname = 'subscription_plans_tier_code_check'
  ) then
    alter table public.subscription_plans
      add constraint subscription_plans_tier_code_check
      check (tier_code is null or tier_code in ('free', 'bronze', 'silver', 'gold'));
  end if;
end;
$$;

create unique index if not exists subscription_plans_tier_audience_unique_idx
  on public.subscription_plans(tier_code, audience)
  where tier_code is not null;

comment on column public.subscription_plans.tier_code is
  'Owner-managed stable tier identity: free, bronze, silver or gold. Plan audience has its own independently configured entry.';

create or replace function public.platform_owner_create_subscription_plan(
  p_tier_code text,
  p_plan_code text,
  p_plan_name text,
  p_audience text,
  p_description text,
  p_sort_order integer,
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
begin
  if v_actor is null
     or (select auth.jwt() ->> 'aal') is distinct from 'aal2'
     or not public.is_platform_owner(v_actor) then
    raise exception using errcode = '42501', message = 'platform_owner_mfa_required';
  end if;

  if p_tier_code is null or p_tier_code not in ('free', 'bronze', 'silver', 'gold')
     or p_plan_code is null or p_plan_code !~ '^[a-z][a-z0-9_]{1,49}$'
     or p_plan_name is null or char_length(btrim(p_plan_name)) not between 1 and 120
     or p_audience is null or p_audience not in ('salon', 'independent', 'both')
     or (p_tier_code = 'free' and p_audience = 'both')
     or p_sort_order is null or p_sort_order not between 0 and 100000
     or p_description is not null and char_length(p_description) > 1000
     or p_reason is null or char_length(btrim(p_reason)) not between 12 and 1000 then
    raise exception using errcode = '22023', message = 'subscription_plan_definition_invalid';
  end if;

  insert into public.subscription_plans (
    tier_code, plan_code, plan_name, audience, description, active, sort_order
  )
  values (
    p_tier_code, btrim(p_plan_code), btrim(p_plan_name), p_audience,
    nullif(btrim(p_description), ''), false, p_sort_order
  )
  returning id into v_id;

  insert into public.subscription_catalog_events (
    entity_type, entity_id, event_type, actor_user_id, event_data
  )
  values (
    'plan', v_id, 'plan.created', v_actor,
    jsonb_build_object(
      'tier_code', p_tier_code,
      'plan_code', p_plan_code,
      'plan_name', btrim(p_plan_name),
      'audience', p_audience,
      'sort_order', p_sort_order,
      'active', false,
      'reason', btrim(p_reason)
    )
  );

  return v_id;
end;
$function$;

create or replace function public.platform_owner_update_subscription_plan(
  p_plan_id uuid,
  p_plan_name text,
  p_description text,
  p_sort_order integer,
  p_reason text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := (select auth.uid());
  v_before jsonb;
begin
  if v_actor is null
     or (select auth.jwt() ->> 'aal') is distinct from 'aal2'
     or not public.is_platform_owner(v_actor) then
    raise exception using errcode = '42501', message = 'platform_owner_mfa_required';
  end if;

  if p_plan_id is null
     or p_plan_name is null or char_length(btrim(p_plan_name)) not between 1 and 120
     or p_description is not null and char_length(p_description) > 1000
     or p_sort_order is null or p_sort_order not between 0 and 100000
     or p_reason is null or char_length(btrim(p_reason)) not between 12 and 1000 then
    raise exception using errcode = '22023', message = 'subscription_plan_update_invalid';
  end if;

  select jsonb_build_object(
    'tier_code', tier_code, 'plan_code', plan_code, 'plan_name', plan_name,
    'audience', audience, 'description', description, 'sort_order', sort_order,
    'active', active
  )
  into v_before
  from public.subscription_plans
  where id = p_plan_id
  for update;

  if not found then
    raise exception using errcode = 'P0002', message = 'subscription_plan_not_found';
  end if;

  update public.subscription_plans
  set plan_name = btrim(p_plan_name),
      description = nullif(btrim(p_description), ''),
      sort_order = p_sort_order,
      updated_at = now()
  where id = p_plan_id;

  insert into public.subscription_catalog_events (
    entity_type, entity_id, event_type, actor_user_id, event_data
  )
  values (
    'plan', p_plan_id, 'plan.updated', v_actor,
    jsonb_build_object(
      'before', v_before,
      'after', jsonb_build_object(
        'plan_name', btrim(p_plan_name),
        'description', nullif(btrim(p_description), ''),
        'sort_order', p_sort_order
      ),
      'reason', btrim(p_reason)
    )
  );

  return true;
end;
$function$;

create or replace function public.platform_owner_create_subscription_feature(
  p_feature_key text,
  p_feature_name text,
  p_value_type text,
  p_description text,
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
begin
  if v_actor is null
     or (select auth.jwt() ->> 'aal') is distinct from 'aal2'
     or not public.is_platform_owner(v_actor) then
    raise exception using errcode = '42501', message = 'platform_owner_mfa_required';
  end if;

  if p_feature_key is null or p_feature_key !~ '^[a-z][a-z0-9_.]{1,99}$'
     or p_feature_name is null or char_length(btrim(p_feature_name)) not between 1 and 120
     or p_value_type is null or p_value_type not in ('boolean', 'integer', 'number', 'text')
     or p_description is not null and char_length(p_description) > 1000
     or p_reason is null or char_length(btrim(p_reason)) not between 12 and 1000 then
    raise exception using errcode = '22023', message = 'subscription_feature_definition_invalid';
  end if;

  insert into public.subscription_features (
    feature_key, feature_name, value_type, description, active, commercial_classification
  )
  values (
    btrim(p_feature_key), btrim(p_feature_name), p_value_type,
    nullif(btrim(p_description), ''), false, 'unclassified'
  )
  returning id into v_id;

  insert into public.subscription_catalog_events (
    entity_type, entity_id, event_type, actor_user_id, event_data
  )
  values (
    'feature', v_id, 'feature.created', v_actor,
    jsonb_build_object(
      'feature_key', btrim(p_feature_key),
      'feature_name', btrim(p_feature_name),
      'value_type', p_value_type,
      'active', false,
      'commercial_classification', 'unclassified',
      'reason', btrim(p_reason)
    )
  );

  return v_id;
end;
$function$;

create or replace function public.platform_owner_update_subscription_feature(
  p_feature_id uuid,
  p_feature_name text,
  p_description text,
  p_reason text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := (select auth.uid());
  v_before jsonb;
begin
  if v_actor is null
     or (select auth.jwt() ->> 'aal') is distinct from 'aal2'
     or not public.is_platform_owner(v_actor) then
    raise exception using errcode = '42501', message = 'platform_owner_mfa_required';
  end if;

  if p_feature_id is null
     or p_feature_name is null or char_length(btrim(p_feature_name)) not between 1 and 120
     or p_description is not null and char_length(p_description) > 1000
     or p_reason is null or char_length(btrim(p_reason)) not between 12 and 1000 then
    raise exception using errcode = '22023', message = 'subscription_feature_update_invalid';
  end if;

  select jsonb_build_object(
    'feature_key', feature_key, 'feature_name', feature_name,
    'value_type', value_type, 'description', description,
    'commercial_classification', commercial_classification, 'active', active
  )
  into v_before
  from public.subscription_features
  where id = p_feature_id
  for update;

  if not found then
    raise exception using errcode = 'P0002', message = 'subscription_feature_not_found';
  end if;

  update public.subscription_features
  set feature_name = btrim(p_feature_name),
      description = nullif(btrim(p_description), '')
  where id = p_feature_id;

  insert into public.subscription_catalog_events (
    entity_type, entity_id, event_type, actor_user_id, event_data
  )
  values (
    'feature', p_feature_id, 'feature.updated', v_actor,
    jsonb_build_object(
      'before', v_before,
      'after', jsonb_build_object(
        'feature_name', btrim(p_feature_name),
        'description', nullif(btrim(p_description), '')
      ),
      'reason', btrim(p_reason)
    )
  );

  return true;
end;
$function$;

create or replace function public.platform_owner_set_subscription_plan_version_feature(
  p_plan_version_id uuid,
  p_feature_id uuid,
  p_feature_value jsonb,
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
  v_type text;
  v_sales_enabled boolean;
  v_before jsonb;
begin
  if v_actor is null
     or (select auth.jwt() ->> 'aal') is distinct from 'aal2'
     or not public.is_platform_owner(v_actor) then
    raise exception using errcode = '42501', message = 'platform_owner_mfa_required';
  end if;

  if p_plan_version_id is null or p_feature_id is null
     or p_feature_value is null or jsonb_typeof(p_feature_value) = 'null'
     or p_reason is null or char_length(btrim(p_reason)) not between 12 and 1000 then
    raise exception using errcode = '22023', message = 'subscription_plan_feature_invalid';
  end if;

  select value_type into v_type
  from public.subscription_features
  where id = p_feature_id
  for update;

  if not found then
    raise exception using errcode = 'P0002', message = 'subscription_feature_not_found';
  end if;

  select sales_enabled into v_sales_enabled
  from public.subscription_plan_versions
  where id = p_plan_version_id
  for update;

  if not found or v_sales_enabled then
    raise exception using errcode = '22023', message = 'plan_version_must_be_unpublished_to_edit_features';
  end if;

  if (v_type = 'boolean' and jsonb_typeof(p_feature_value) <> 'boolean')
     or (v_type = 'integer' and (
       jsonb_typeof(p_feature_value) <> 'number'
       or p_feature_value::text !~ '^-?[0-9]+$'
     ))
     or (v_type = 'number' and jsonb_typeof(p_feature_value) <> 'number')
     or (v_type = 'text' and jsonb_typeof(p_feature_value) <> 'string') then
    raise exception using errcode = '22023', message = 'subscription_feature_value_type_mismatch';
  end if;

  select feature_value into v_before
  from public.subscription_plan_version_features
  where plan_version_id = p_plan_version_id and feature_id = p_feature_id
  for update;

  insert into public.subscription_plan_version_features (
    plan_version_id, feature_id, feature_value
  )
  values (p_plan_version_id, p_feature_id, p_feature_value)
  on conflict (plan_version_id, feature_id)
  do update set feature_value = excluded.feature_value
  returning id into v_id;

  insert into public.subscription_catalog_events (
    entity_type, entity_id, event_type, actor_user_id, event_data
  )
  values (
    'plan_version_feature', v_id, 'plan_version_feature.saved', v_actor,
    jsonb_build_object(
      'plan_version_id', p_plan_version_id,
      'feature_id', p_feature_id,
      'before', v_before,
      'after', p_feature_value,
      'reason', btrim(p_reason)
    )
  );

  return v_id;
end;
$function$;

-- Price-version creation now accepts an owner-configurable trial duration.
-- A zero-price Free plan has no trial; paid offers default to seven days in the UI.
create or replace function public.platform_owner_create_subscription_plan_version(
  p_plan_id uuid,
  p_billing_interval text,
  p_currency_code text,
  p_amount_minor bigint,
  p_trial_days integer,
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
  v_tier_code text;
begin
  if v_actor is null
     or (select auth.jwt() ->> 'aal') is distinct from 'aal2'
     or not public.is_platform_owner(v_actor) then
    raise exception using errcode = '42501', message = 'platform_owner_mfa_required';
  end if;

  if p_plan_id is null
     or p_billing_interval is null or p_billing_interval not in ('monthly', 'annual')
     or p_currency_code is null or p_currency_code !~ '^[A-Z]{3}$'
     or p_amount_minor is null or p_amount_minor < 0
     or p_trial_days is null or p_trial_days not between 0 and 90
     or p_amount_minor = 0 and p_trial_days <> 0
     or p_sales_starts_at is null
     or p_sales_ends_at is not null and p_sales_ends_at <= p_sales_starts_at
     or p_reason is null or char_length(btrim(p_reason)) not between 12 and 1000 then
    raise exception using errcode = '22023', message = 'subscription_price_version_invalid';
  end if;

  perform pg_advisory_xact_lock(
    hashtextextended(p_plan_id::text || ':' || p_billing_interval, 0)
  );

  select tier_code into v_tier_code from public.subscription_plans where id = p_plan_id for update;
  if not found or v_tier_code is null then
    raise exception using errcode = 'P0002', message = 'subscription_plan_tier_required';
  end if;
  if (v_tier_code = 'free' and (
        p_amount_minor <> 0 or p_trial_days <> 0 or p_currency_code <> 'KES'
        or p_billing_interval <> 'monthly'
        or p_sales_ends_at is not null
      ))
     or (v_tier_code in ('bronze', 'silver', 'gold')
         and (p_amount_minor = 0 or p_trial_days <> 7)) then
    raise exception using errcode = '22023', message = 'subscription_price_incompatible_with_plan_tier';
  end if;

  select coalesce(max(version_number), 0) + 1
  into v_version
  from public.subscription_plan_versions
  where plan_id = p_plan_id and billing_interval = p_billing_interval;

  insert into public.subscription_plan_versions (
    plan_id, version_number, billing_interval, currency_code,
    amount_minor, trial_days, sales_starts_at, sales_ends_at, sales_enabled
  )
  values (
    p_plan_id, v_version, p_billing_interval, p_currency_code,
    p_amount_minor, p_trial_days, p_sales_starts_at, p_sales_ends_at, false
  )
  returning id into v_id;

  insert into public.subscription_catalog_events (
    entity_type, entity_id, event_type, actor_user_id, event_data
  )
  values (
    'plan_version', v_id, 'plan_version.created', v_actor,
    jsonb_build_object(
      'plan_id', p_plan_id,
      'version_number', v_version,
      'billing_interval', p_billing_interval,
      'currency_code', p_currency_code,
      'amount_minor', p_amount_minor,
      'trial_days', p_trial_days,
      'sales_enabled', false,
      'reason', btrim(p_reason)
    )
  );

  return v_id;
end;
$function$;


-- Price-version rows can only be changed by trusted owner RPCs or migrations.
-- This prevents service-role table access from modifying the sales window directly.
create or replace function public.subscription_plan_version_guard()
returns trigger
language plpgsql
set search_path = 'pg_catalog', 'public'
as $function$
begin
  if current_user not in ('postgres', 'supabase_admin') then
    raise exception using
      errcode = '42501',
      message = 'subscription_plan_version_write_requires_platform_owner_rpc';
  end if;

  if tg_op = 'INSERT' then
    return new;
  end if;

  if tg_op = 'DELETE' then
    raise exception 'subscription_plan_versions_cannot_be_deleted';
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

-- No caller other than trusted owner RPCs may write subscription definitions or mappings.
create or replace function public.subscription_catalog_owner_write_guard()
returns trigger
language plpgsql
set search_path = 'pg_catalog', 'public'
as $function$
begin
  if current_user not in ('postgres', 'supabase_admin') then
    raise exception using
      errcode = '42501',
      message = 'subscription_catalog_write_requires_platform_owner_rpc';
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$function$;

drop trigger if exists subscription_plans_owner_write_guard on public.subscription_plans;
create trigger subscription_plans_owner_write_guard
before insert or update or delete on public.subscription_plans
for each row execute function public.subscription_catalog_owner_write_guard();

drop trigger if exists subscription_features_owner_write_guard on public.subscription_features;
create trigger subscription_features_owner_write_guard
before insert or update or delete on public.subscription_features
for each row execute function public.subscription_catalog_owner_write_guard();

drop trigger if exists subscription_plan_version_features_owner_write_guard on public.subscription_plan_version_features;
create trigger subscription_plan_version_features_owner_write_guard
before insert or update or delete on public.subscription_plan_version_features
for each row execute function public.subscription_catalog_owner_write_guard();

revoke all on function public.admin_create_subscription_plan(text, text, text, text)
  from public, anon, authenticated, service_role;
revoke all on function public.admin_create_subscription_feature(text, text, text, text)
  from public, anon, authenticated, service_role;
revoke all on function public.admin_set_subscription_plan_version_feature(uuid, uuid, jsonb)
  from public, anon, authenticated, service_role;
revoke all on function public.admin_create_subscription_plan_version(uuid, text, text, bigint, integer, timestamptz, timestamptz)
  from public, anon, authenticated, service_role;
revoke all on function public.platform_owner_create_subscription_plan_version(uuid, text, text, bigint, timestamptz, timestamptz, text)
  from public, anon, authenticated, service_role;

revoke all on function public.platform_owner_create_subscription_plan(text, text, text, text, text, integer, text)
  from public, anon, service_role;
grant execute on function public.platform_owner_create_subscription_plan(text, text, text, text, text, integer, text)
  to authenticated;
revoke all on function public.platform_owner_update_subscription_plan(uuid, text, text, integer, text)
  from public, anon, service_role;
grant execute on function public.platform_owner_update_subscription_plan(uuid, text, text, integer, text)
  to authenticated;
revoke all on function public.platform_owner_create_subscription_feature(text, text, text, text, text)
  from public, anon, service_role;
grant execute on function public.platform_owner_create_subscription_feature(text, text, text, text, text)
  to authenticated;
revoke all on function public.platform_owner_update_subscription_feature(uuid, text, text, text)
  from public, anon, service_role;
grant execute on function public.platform_owner_update_subscription_feature(uuid, text, text, text)
  to authenticated;
revoke all on function public.platform_owner_set_subscription_plan_version_feature(uuid, uuid, jsonb, text)
  from public, anon, service_role;
grant execute on function public.platform_owner_set_subscription_plan_version_feature(uuid, uuid, jsonb, text)
  to authenticated;
revoke all on function public.platform_owner_create_subscription_plan_version(uuid, text, text, bigint, integer, timestamptz, timestamptz, text)
  from public, anon, service_role;
grant execute on function public.platform_owner_create_subscription_plan_version(uuid, text, text, bigint, integer, timestamptz, timestamptz, text)
  to authenticated;

comment on function public.subscription_catalog_owner_write_guard() is
  'Blocks direct browser and service-role writes to subscription plan, feature and entitlement-mapping definitions. Configuration writes must use MFA-verified platform-owner RPCs.';

create or replace function public.platform_owner_set_subscription_plan_active(
  p_plan_id uuid,
  p_active boolean,
  p_reason text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := (select auth.uid());
  v_plan_code text;
  v_previous boolean;
begin
  if v_actor is null
     or (select auth.jwt() ->> 'aal') is distinct from 'aal2'
     or not public.is_platform_owner(v_actor) then
    raise exception using errcode = '42501', message = 'platform_owner_mfa_required';
  end if;
  if p_plan_id is null or p_active is null
     or p_reason is null or char_length(btrim(p_reason)) not between 12 and 1000 then
    raise exception using errcode = '22023', message = 'subscription_plan_activation_invalid';
  end if;

  select plan_code, active into v_plan_code, v_previous
  from public.subscription_plans where id = p_plan_id for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'subscription_plan_not_found';
  end if;
  if v_previous = p_active then
    raise exception using errcode = '22023', message = 'subscription_plan_activation_unchanged';
  end if;

  update public.subscription_plans
  set active = p_active, updated_at = now()
  where id = p_plan_id;

  insert into public.subscription_catalog_events (
    entity_type, entity_id, event_type, actor_user_id, event_data
  )
  values (
    'plan', p_plan_id,
    case when p_active then 'plan.activated' else 'plan.deactivated' end,
    v_actor,
    jsonb_build_object(
      'plan_code', v_plan_code, 'previous_active', v_previous,
      'active', p_active, 'reason', btrim(p_reason)
    )
  );
  return true;
end;
$function$;

create or replace function public.platform_owner_set_subscription_plan_version_sales(
  p_version_id uuid,
  p_sales_enabled boolean,
  p_reason text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := (select auth.uid());
  v_plan_id uuid;
  v_start timestamptz;
  v_end timestamptz;
  v_previous boolean;
begin
  if v_actor is null
     or (select auth.jwt() ->> 'aal') is distinct from 'aal2'
     or not public.is_platform_owner(v_actor) then
    raise exception using errcode = '42501', message = 'platform_owner_mfa_required';
  end if;
  if p_version_id is null or p_sales_enabled is null
     or p_reason is null or char_length(btrim(p_reason)) not between 12 and 1000 then
    raise exception using errcode = '22023', message = 'subscription_plan_sales_change_invalid';
  end if;

  select plan_id, sales_starts_at, sales_ends_at, sales_enabled
  into v_plan_id, v_start, v_end, v_previous
  from public.subscription_plan_versions
  where id = p_version_id
  for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'subscription_plan_version_not_found';
  end if;
  if v_previous = p_sales_enabled then
    raise exception using errcode = '22023', message = 'subscription_plan_sales_state_unchanged';
  end if;

  if p_sales_enabled then
    if not exists (
      select 1 from public.subscription_plans
      where id = v_plan_id and active
    ) then
      raise exception using errcode = '23514', message = 'active_plan_required';
    end if;
    if v_end is not null and v_end <= now() then
      raise exception using errcode = '22023', message = 'price_sales_window_expired';
    end if;
    if exists (
      select 1
      from public.subscription_plan_version_features mapping
      join public.subscription_features feature_record
        on feature_record.id = mapping.feature_id
      where mapping.plan_version_id = p_version_id
        and not feature_record.active
    ) then
      raise exception using errcode = '23514',
        message = 'inactive_feature_cannot_be_published_in_plan_version';
    end if;
  end if;

  update public.subscription_plan_versions
  set sales_enabled = p_sales_enabled
  where id = p_version_id;

  insert into public.subscription_catalog_events (
    entity_type, entity_id, event_type, actor_user_id, event_data
  )
  values (
    'plan_version', p_version_id,
    case when p_sales_enabled then 'plan_version.sales_enabled' else 'plan_version.sales_disabled' end,
    v_actor,
    jsonb_build_object(
      'plan_id', v_plan_id,
      'sales_starts_at', v_start,
      'sales_ends_at', v_end,
      'previous_sales_enabled', v_previous,
      'sales_enabled', p_sales_enabled,
      'reason', btrim(p_reason)
    )
  );
  return true;
end;
$function$;

revoke all on function public.admin_set_subscription_plan_active(uuid, boolean)
  from public, anon, authenticated, service_role;
revoke all on function public.admin_set_subscription_plan_version_sales(uuid, boolean, timestamptz, timestamptz)
  from public, anon, authenticated, service_role;

revoke all on function public.platform_owner_set_subscription_plan_active(uuid, boolean, text)
  from public, anon, service_role;
grant execute on function public.platform_owner_set_subscription_plan_active(uuid, boolean, text)
  to authenticated;
revoke all on function public.platform_owner_set_subscription_plan_version_sales(uuid, boolean, text)
  from public, anon, service_role;
grant execute on function public.platform_owner_set_subscription_plan_version_sales(uuid, boolean, text)
  to authenticated;


-- Audit records are inserted only by trusted owner RPC transactions (or migrations).
create or replace function public.subscription_catalog_event_insert_guard()
returns trigger
language plpgsql
set search_path = 'pg_catalog', 'public'
as $function$
begin
  if current_user not in ('postgres', 'supabase_admin') then
    raise exception using
      errcode = '42501',
      message = 'subscription_catalog_event_insert_requires_owner_rpc';
  end if;
  return new;
end;
$function$;

drop trigger if exists subscription_catalog_events_owner_insert_guard
  on public.subscription_catalog_events;
create trigger subscription_catalog_events_owner_insert_guard
before insert on public.subscription_catalog_events
for each row execute function public.subscription_catalog_event_insert_guard();


-- Legacy catalogue_editor is no longer an assignable or effective capability.
-- Historical grant rows remain available for audit/revocation, but fail closed.
create or replace function private.has_platform_capability(p_capability text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid;
begin
  v_user_id := (select auth.uid());

  if v_user_id is null or p_capability is distinct from 'marketplace_moderator' then
    return false;
  end if;

  if (select auth.jwt() ->> 'aal') is distinct from 'aal2' then
    return false;
  end if;

  if not exists (
    select 1
    from public.profiles profile_record
    where profile_record.id = v_user_id
      and profile_record.suspended_at is null
      and profile_record.deleted_at is null
  ) then
    return false;
  end if;

  if public.is_platform_owner(v_user_id) then
    return true;
  end if;

  return exists (
    select 1
    from private.platform_capability_grants capability_grant
    where capability_grant.user_id = v_user_id
      and capability_grant.capability = 'marketplace_moderator'
      and capability_grant.revoked_at is null
  );
end;
$function$;

create or replace function private.platform_owner_grant_capability(
  p_user_id uuid,
  p_capability text,
  p_reason text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid;
  v_target uuid;
  v_grant_id uuid;
begin
  v_actor := (select auth.uid());

  if v_actor is null then
    raise exception using errcode = '28000', message = 'authentication_required';
  end if;
  if (select auth.jwt() ->> 'aal') is distinct from 'aal2' then
    raise exception using errcode = '42501', message = 'multi_factor_authentication_required';
  end if;
  if not public.is_platform_owner(v_actor) then
    raise exception using errcode = '42501', message = 'platform_owner_required';
  end if;
  if p_user_id is null or p_user_id = v_actor then
    raise exception using errcode = '22023', message = 'capability_recipient_invalid';
  end if;
  if p_capability is distinct from 'marketplace_moderator' then
    raise exception using errcode = '22023', message = 'platform_capability_invalid';
  end if;
  if p_reason is null or char_length(btrim(p_reason)) not between 12 and 1000 then
    raise exception using errcode = '22023', message = 'platform_capability_grant_reason_invalid';
  end if;

  select profile_record.id
    into v_target
  from auth.users auth_user
  join public.profiles profile_record on profile_record.id = auth_user.id
  where auth_user.id = p_user_id
    and profile_record.suspended_at is null
    and profile_record.deleted_at is null
  for update of profile_record;

  if v_target is null then
    raise exception using errcode = 'P0002', message = 'active_capability_recipient_not_found';
  end if;

  insert into private.platform_capability_grants (
    user_id, capability, granted_by, grant_reason
  )
  values (
    p_user_id, p_capability, v_actor, btrim(p_reason)
  )
  returning id into v_grant_id;

  perform private.append_platform_security_audit_event(
    'capability.granted', p_user_id, btrim(p_reason),
    jsonb_build_object('capability', p_capability, 'grant_id', v_grant_id)
  );

  return v_grant_id;
end;
$function$;

comment on function private.has_platform_capability(text) is
  'Returns true only for the authenticated active platform owner or an active Marketplace moderator grant. catalogue_editor is retired and fails closed.';
comment on function private.platform_owner_grant_capability(uuid, text, text) is
  'Grants only marketplace_moderator. Subscription catalogue configuration is exclusively platform-owner controlled.';

create or replace function public.platform_owner_remove_subscription_plan_version_feature(
  p_plan_version_id uuid,
  p_feature_id uuid,
  p_reason text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := (select auth.uid());
  v_mapping_id uuid;
  v_before jsonb;
begin
  if v_actor is null
     or (select auth.jwt() ->> 'aal') is distinct from 'aal2'
     or not public.is_platform_owner(v_actor) then
    raise exception using errcode = '42501', message = 'platform_owner_mfa_required';
  end if;

  if p_plan_version_id is null or p_feature_id is null
     or p_reason is null or char_length(btrim(p_reason)) not between 12 and 1000 then
    raise exception using errcode = '22023', message = 'subscription_plan_feature_removal_invalid';
  end if;

  perform 1
  from public.subscription_plan_versions
  where id = p_plan_version_id and not sales_enabled
  for update;

  if not found then
    raise exception using errcode = '22023', message = 'plan_version_must_be_unpublished_to_edit_features';
  end if;

  if exists (
    select 1
    from public.provider_subscriptions
    where plan_version_id = p_plan_version_id
  ) then
    raise exception using errcode = '55000', message = 'plan_version_entitlements_are_in_use';
  end if;

  select id, feature_value
    into v_mapping_id, v_before
  from public.subscription_plan_version_features
  where plan_version_id = p_plan_version_id
    and feature_id = p_feature_id
  for update;

  if not found then
    raise exception using errcode = 'P0002', message = 'subscription_plan_feature_mapping_not_found';
  end if;

  delete from public.subscription_plan_version_features
  where id = v_mapping_id;

  insert into public.subscription_catalog_events (
    entity_type, entity_id, event_type, actor_user_id, event_data
  )
  values (
    'plan_version_feature', v_mapping_id, 'plan_version_feature.removed', v_actor,
    jsonb_build_object(
      'plan_version_id', p_plan_version_id,
      'feature_id', p_feature_id,
      'before', v_before,
      'after', null,
      'reason', btrim(p_reason)
    )
  );

  return true;
end;
$function$;

revoke all on function public.platform_owner_remove_subscription_plan_version_feature(uuid, uuid, text)
  from public, anon, service_role;
grant execute on function public.platform_owner_remove_subscription_plan_version_feature(uuid, uuid, text)
  to authenticated;

