-- Subscription catalogue editor capability.
-- Editors can prepare inactive features, plans and unpublished plan versions.
-- Only the platform owner with aal2 can activate features/plans or publish sales.

create or replace function public.admin_create_subscription_feature(
  p_feature_key text,
  p_feature_name text,
  p_value_type text,
  p_description text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_id uuid;
  v_actor uuid := (select auth.uid());
begin
  if v_actor is null
     or not coalesce(private.has_platform_capability('catalogue_editor'), false) then
    raise exception using errcode = '42501', message = 'catalogue_editor_required';
  end if;

  if p_feature_key is null or p_feature_key !~ '^[a-z][a-z0-9_.]{1,99}$' then
    raise exception using errcode = '22023', message = 'invalid_feature_key';
  end if;

  if length(btrim(coalesce(p_feature_name, ''))) not between 1 and 120 then
    raise exception using errcode = '22023', message = 'invalid_feature_name';
  end if;

  if p_value_type is null or p_value_type not in ('boolean', 'integer', 'number', 'text') then
    raise exception using errcode = '22023', message = 'invalid_feature_value_type';
  end if;

  if p_description is not null and length(p_description) > 1000 then
    raise exception using errcode = '22023', message = 'feature_description_too_long';
  end if;

  insert into public.subscription_features (
    feature_key, feature_name, value_type, description, active
  )
  values (
    p_feature_key, btrim(p_feature_name), p_value_type,
    nullif(btrim(p_description), ''), false
  )
  returning id into v_id;

  insert into public.subscription_catalog_events (
    entity_type, entity_id, event_type, actor_user_id, event_data
  )
  values (
    'feature', v_id, 'feature.created', v_actor,
    jsonb_build_object(
      'feature_key', p_feature_key,
      'value_type', p_value_type,
      'active', false
    )
  );

  return v_id;
end;
$function$;

create or replace function public.admin_create_subscription_plan(
  p_plan_code text,
  p_plan_name text,
  p_audience text,
  p_description text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_id uuid;
  v_actor uuid := (select auth.uid());
begin
  if v_actor is null
     or not coalesce(private.has_platform_capability('catalogue_editor'), false) then
    raise exception using errcode = '42501', message = 'catalogue_editor_required';
  end if;

  if p_plan_code is null or p_plan_code !~ '^[a-z][a-z0-9_]{1,49}$' then
    raise exception using errcode = '22023', message = 'invalid_plan_code';
  end if;

  if length(btrim(coalesce(p_plan_name, ''))) not between 1 and 120 then
    raise exception using errcode = '22023', message = 'invalid_plan_name';
  end if;

  if p_audience is null or p_audience not in ('salon', 'independent', 'both') then
    raise exception using errcode = '22023', message = 'invalid_plan_audience';
  end if;

  if p_description is not null and length(p_description) > 1000 then
    raise exception using errcode = '22023', message = 'plan_description_too_long';
  end if;

  insert into public.subscription_plans (
    plan_code, plan_name, audience, description, active
  )
  values (
    p_plan_code, btrim(p_plan_name), p_audience,
    nullif(btrim(p_description), ''), false
  )
  returning id into v_id;

  insert into public.subscription_catalog_events (
    entity_type, entity_id, event_type, actor_user_id, event_data
  )
  values (
    'plan', v_id, 'plan.created', v_actor,
    jsonb_build_object(
      'plan_code', p_plan_code,
      'audience', p_audience,
      'active', false
    )
  );

  return v_id;
end;
$function$;

create or replace function public.admin_create_subscription_plan_version(
  p_plan_id uuid,
  p_billing_interval text,
  p_currency_code text,
  p_amount_minor bigint,
  p_trial_days integer default 0,
  p_sales_starts_at timestamptz default now(),
  p_sales_ends_at timestamptz default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_id uuid;
  v_version integer;
  v_actor uuid := (select auth.uid());
begin
  if v_actor is null
     or not coalesce(private.has_platform_capability('catalogue_editor'), false) then
    raise exception using errcode = '42501', message = 'catalogue_editor_required';
  end if;

  if p_plan_id is null then
    raise exception using errcode = '22023', message = 'subscription_plan_required';
  end if;

  if p_billing_interval is null or p_billing_interval not in ('monthly', 'annual') then
    raise exception using errcode = '22023', message = 'invalid_billing_interval';
  end if;

  if p_currency_code is null or p_currency_code !~ '^[A-Z]{3}$' then
    raise exception using errcode = '22023', message = 'invalid_currency_code';
  end if;

  if p_amount_minor is null or p_amount_minor < 0 then
    raise exception using errcode = '22023', message = 'invalid_plan_amount';
  end if;

  if p_trial_days is null or p_trial_days not between 0 and 90 then
    raise exception using errcode = '22023', message = 'invalid_trial_days';
  end if;

  if p_sales_starts_at is null
     or (p_sales_ends_at is not null and p_sales_ends_at <= p_sales_starts_at) then
    raise exception using errcode = '22023', message = 'invalid_sales_window';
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

  select coalesce(max(version_number), 0) + 1
    into v_version
  from public.subscription_plan_versions
  where plan_id = p_plan_id
    and billing_interval = p_billing_interval;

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
      'sales_enabled', false
    )
  );

  return v_id;
end;
$function$;

create or replace function public.admin_set_subscription_plan_version_feature(
  p_plan_version_id uuid,
  p_feature_id uuid,
  p_feature_value jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_id uuid;
  v_type text;
  v_sales_enabled boolean;
  v_actor uuid := (select auth.uid());
begin
  if v_actor is null
     or not coalesce(private.has_platform_capability('catalogue_editor'), false) then
    raise exception using errcode = '42501', message = 'catalogue_editor_required';
  end if;

  if p_plan_version_id is null or p_feature_id is null then
    raise exception using errcode = '22023', message = 'plan_version_and_feature_required';
  end if;

  select feature_record.value_type
    into v_type
  from public.subscription_features feature_record
  where feature_record.id = p_feature_id;

  if not found then
    raise exception using errcode = 'P0002', message = 'subscription_feature_not_found';
  end if;

  select version_record.sales_enabled
    into v_sales_enabled
  from public.subscription_plan_versions version_record
  where version_record.id = p_plan_version_id
  for update;

  if not found or v_sales_enabled then
    raise exception using errcode = '22023',
      message = 'plan_version_must_be_unpublished_to_edit_features';
  end if;

  if p_feature_value is null or jsonb_typeof(p_feature_value) = 'null'
     or (v_type = 'boolean' and jsonb_typeof(p_feature_value) <> 'boolean')
     or (v_type = 'integer' and (
       jsonb_typeof(p_feature_value) <> 'number'
       or p_feature_value::text !~ '^-?[0-9]+$'
     ))
     or (v_type = 'number' and jsonb_typeof(p_feature_value) <> 'number')
     or (v_type = 'text' and jsonb_typeof(p_feature_value) <> 'string') then
    raise exception using errcode = '22023', message = 'subscription_feature_value_type_mismatch';
  end if;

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
      'feature_active_at_edit', exists (
        select 1 from public.subscription_features feature_record
        where feature_record.id = p_feature_id and feature_record.active
      )
    )
  );

  return v_id;
end;
$function$;

-- Feature activation is a publication authority, not a catalogue-editor action.
create or replace function public.platform_owner_set_subscription_feature_active(
  p_feature_id uuid,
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
  v_previous boolean;
  v_feature_key text;
begin
  if v_actor is null
     or (select auth.jwt() ->> 'aal') is distinct from 'aal2'
     or not public.is_platform_owner(v_actor) then
    raise exception using errcode = '42501', message = 'platform_owner_mfa_required';
  end if;

  if p_feature_id is null or p_active is null
     or p_reason is null
     or char_length(btrim(p_reason)) not between 12 and 1000 then
    raise exception using errcode = '22023', message = 'invalid_subscription_feature_activation';
  end if;

  select feature_record.active, feature_record.feature_key
    into v_previous, v_feature_key
  from public.subscription_features feature_record
  where feature_record.id = p_feature_id
  for update;

  if not found then
    raise exception using errcode = 'P0002', message = 'subscription_feature_not_found';
  end if;

  if v_previous = p_active then
    raise exception using errcode = '22023', message = 'subscription_feature_activation_unchanged';
  end if;

  if exists (
    select 1
    from public.subscription_plan_version_features mapping
    join public.subscription_plan_versions version_record
      on version_record.id = mapping.plan_version_id
    where mapping.feature_id = p_feature_id
      and version_record.sales_enabled
  ) then
    raise exception using errcode = '23514',
      message = 'cannot_change_feature_activation_while_used_by_sales_enabled_plan_version';
  end if;

  update public.subscription_features
  set active = p_active
  where id = p_feature_id;

  insert into public.subscription_catalog_events (
    entity_type, entity_id, event_type, actor_user_id, event_data
  )
  values (
    'feature', p_feature_id,
    case when p_active then 'feature.activated' else 'feature.deactivated' end,
    v_actor,
    jsonb_build_object(
      'feature_key', v_feature_key,
      'previous_active', v_previous,
      'active', p_active,
      'reason', btrim(p_reason)
    )
  );

  return true;
end;
$function$;


-- Prevent service-role/direct table writes from bypassing the owner publication RPCs.
-- The owner RPCs execute as the migration/function owner (postgres); browser and
-- service-role direct updates do not receive this exception.
create or replace function public.subscription_feature_definition_guard()
returns trigger
language plpgsql
set search_path = 'pg_catalog', 'public'
as $function$
begin
  if tg_op = 'DELETE' then
    if exists (
      select 1 from public.subscription_plan_version_features mapping
      where mapping.feature_id = old.id
    ) then
      raise exception 'subscription_feature_in_use';
    end if;
    return old;
  end if;

  if new.active is distinct from old.active
     and current_user not in ('postgres', 'supabase_admin') then
    raise exception 'subscription_feature_activation_requires_platform_owner_rpc';
  end if;

  if (
    new.feature_key is distinct from old.feature_key
    or new.value_type is distinct from old.value_type
  ) and exists (
    select 1 from public.subscription_plan_version_features mapping
    where mapping.feature_id = old.id
  ) then
    raise exception 'subscription_feature_contract_is_immutable_after_use';
  end if;

  return new;
end;
$function$;

create or replace function public.subscription_plan_identity_guard()
returns trigger
language plpgsql
set search_path = 'pg_catalog', 'public'
as $function$
begin
  if new.active is distinct from old.active
     and current_user not in ('postgres', 'supabase_admin') then
    raise exception 'subscription_plan_activation_requires_platform_owner_rpc';
  end if;

  if (
    new.plan_code is distinct from old.plan_code
    or new.audience is distinct from old.audience
  ) and exists (
    select 1 from public.subscription_plan_versions version_record
    where version_record.plan_id = old.id
  ) then
    raise exception 'subscription_plan_identity_is_immutable_after_versioning';
  end if;

  return new;
end;
$function$;

create or replace function public.subscription_plan_version_guard()
returns trigger
language plpgsql
set search_path = 'pg_catalog', 'public'
as $function$
begin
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

-- Owner-only publication remains distinct from catalogue editing.
create or replace function public.admin_set_subscription_plan_version_sales(
  p_version_id uuid,
  p_sales_enabled boolean,
  p_sales_starts_at timestamptz default null,
  p_sales_ends_at timestamptz default null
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
begin
  if v_actor is null
     or (select auth.jwt() ->> 'aal') is distinct from 'aal2'
     or not public.is_platform_owner(v_actor) then
    raise exception using errcode = '42501', message = 'platform_owner_mfa_required';
  end if;

  if p_sales_enabled is null then
    raise exception using errcode = '22023', message = 'sales_enabled_value_required';
  end if;

  select
    version_record.plan_id,
    coalesce(p_sales_starts_at, version_record.sales_starts_at),
    coalesce(p_sales_ends_at, version_record.sales_ends_at)
  into v_plan_id, v_start, v_end
  from public.subscription_plan_versions version_record
  where version_record.id = p_version_id
  for update;

  if not found then
    raise exception using errcode = 'P0002', message = 'subscription_plan_version_not_found';
  end if;

  if p_sales_enabled and not exists (
    select 1
    from public.subscription_plans plan_record
    where plan_record.id = v_plan_id
      and plan_record.active
  ) then
    raise exception using errcode = '23514', message = 'active_plan_required';
  end if;

  if p_sales_enabled and exists (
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

  if v_end is not null and v_end <= v_start then
    raise exception using errcode = '22023', message = 'invalid_sales_window';
  end if;

  update public.subscription_plan_versions
  set sales_enabled = p_sales_enabled,
      sales_starts_at = v_start,
      sales_ends_at = v_end
  where id = p_version_id;

  insert into public.subscription_catalog_events (
    entity_type, entity_id, event_type, actor_user_id, event_data
  )
  values (
    'plan_version',
    p_version_id,
    case when p_sales_enabled
      then 'plan_version.sales_enabled'
      else 'plan_version.sales_disabled'
    end,
    v_actor,
    jsonb_build_object(
      'plan_id', v_plan_id,
      'sales_starts_at', v_start,
      'sales_ends_at', v_end
    )
  );

  return true;
end;
$function$;

revoke all on function public.admin_create_subscription_feature(text, text, text, text)
  from public, anon, service_role;
grant execute on function public.admin_create_subscription_feature(text, text, text, text)
  to authenticated;

revoke all on function public.admin_create_subscription_plan(text, text, text, text)
  from public, anon, service_role;
grant execute on function public.admin_create_subscription_plan(text, text, text, text)
  to authenticated;

revoke all on function public.admin_create_subscription_plan_version(uuid, text, text, bigint, integer, timestamptz, timestamptz)
  from public, anon, service_role;
grant execute on function public.admin_create_subscription_plan_version(uuid, text, text, bigint, integer, timestamptz, timestamptz)
  to authenticated;

revoke all on function public.admin_set_subscription_plan_version_feature(uuid, uuid, jsonb)
  from public, anon, service_role;
grant execute on function public.admin_set_subscription_plan_version_feature(uuid, uuid, jsonb)
  to authenticated;

revoke all on function public.platform_owner_set_subscription_feature_active(uuid, boolean, text)
  from public, anon, authenticated, service_role;
grant execute on function public.platform_owner_set_subscription_feature_active(uuid, boolean, text)
  to authenticated;

revoke all on function public.admin_set_subscription_plan_version_sales(uuid, boolean, timestamptz, timestamptz)
  from public, anon, service_role;
grant execute on function public.admin_set_subscription_plan_version_sales(uuid, boolean, timestamptz, timestamptz)
  to authenticated;

comment on function public.platform_owner_set_subscription_feature_active(uuid, boolean, text) is
  'Activates or deactivates a subscription feature only for the authenticated platform owner with aal2. Writes a catalogue event in the same transaction.';
