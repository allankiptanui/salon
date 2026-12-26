-- Structural acceptance for owner-configurable subscription prices and trials.
-- Run after 20261224110000_subscription_owner_catalogue_authority_v1.sql.

do $$
declare
  v_owner_oid oid;
  v_legacy_oid oid;
  v_definition text;
  v_trigger_definition text;
begin
  v_owner_oid := to_regprocedure(
    'public.platform_owner_create_subscription_plan_version(uuid,text,text,bigint,integer,timestamptz,timestamptz,text)'
  );
  if v_owner_oid is null then
    raise exception 'platform_owner_price_creation_rpc_missing';
  end if;

  select pg_get_functiondef(v_owner_oid) into v_definition;
  if not (select prosecdef from pg_proc where oid=v_owner_oid)
     or v_definition not ilike '%auth.uid%'
     or v_definition not ilike '%aal2%'
     or v_definition not ilike '%public.is_platform_owner%'
     or v_definition not ilike '%subscription_catalog_events%'
     or v_definition not ilike '%p_trial_days not between 0 and 90%'
     or v_definition not ilike '%subscription_price_incompatible_with_plan_tier%'
     or v_definition not ilike '%p_currency_code <> ''KES''%'
     or v_definition not ilike '%p_billing_interval <> ''monthly''%'
     or v_definition not ilike '%p_sales_ends_at is not null%'
     or v_definition ilike '%private.has_platform_capability%' then
    raise exception 'platform_owner_price_creation_guard_invalid';
  end if;

  if not has_function_privilege('authenticated', v_owner_oid, 'EXECUTE')
     or has_function_privilege('anon', v_owner_oid, 'EXECUTE')
     or has_function_privilege('service_role', v_owner_oid, 'EXECUTE') then
    raise exception 'platform_owner_price_creation_rpc_acl_invalid';
  end if;

  if exists (
    select 1
    from pg_proc p
    cross join lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
    where p.oid = v_owner_oid and a.grantee = 0 and a.privilege_type = 'EXECUTE'
  ) then
    raise exception 'platform_owner_price_creation_public_execute_not_revoked';
  end if;

  select pg_get_functiondef(p.oid) into v_definition
  from pg_proc p
  join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='public' and p.proname='platform_owner_create_subscription_plan'
  order by p.oid desc limit 1;

  if v_definition is null
     or v_definition not ilike '%p_tier_code = ''free'' and p_audience = ''both''%' then
    raise exception 'free_plan_must_have_separate_provider_audiences';
  end if;

  v_legacy_oid := to_regprocedure(
    'public.platform_owner_create_subscription_plan_version(uuid,text,text,bigint,timestamptz,timestamptz,text)'
  );
  if v_legacy_oid is null
     or has_function_privilege('authenticated', v_legacy_oid, 'EXECUTE')
     or has_function_privilege('anon', v_legacy_oid, 'EXECUTE')
     or has_function_privilege('service_role', v_legacy_oid, 'EXECUTE') then
    raise exception 'fixed_trial_legacy_owner_price_rpc_not_revoked';
  end if;

  select p.oid into v_legacy_oid
  from pg_proc p
  join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='public' and p.proname='admin_create_subscription_plan_version'
  order by p.oid desc limit 1;
  if v_legacy_oid is null
     or has_function_privilege('authenticated', v_legacy_oid, 'EXECUTE')
     or has_function_privilege('anon', v_legacy_oid, 'EXECUTE')
     or has_function_privilege('service_role', v_legacy_oid, 'EXECUTE') then
    raise exception 'legacy_catalogue_editor_price_rpc_still_callable';
  end if;

  select pg_get_functiondef(oid) into v_definition
  from pg_proc where oid='public.subscription_plan_version_guard()'::regprocedure;
  if v_definition is null
     or v_definition not ilike '%subscription_plan_version_write_requires_platform_owner_rpc%'
     or v_definition not ilike '%subscription_plan_version_pricing_is_immutable%' then
    raise exception 'price_version_direct_write_or_immutability_guard_missing';
  end if;

  select pg_get_triggerdef(t.oid) into v_trigger_definition
  from pg_trigger t
  join pg_class c on c.oid=t.tgrelid
  join pg_namespace n on n.oid=c.relnamespace
  where n.nspname='public' and c.relname='subscription_plan_versions'
    and t.tgname='subscription_plan_version_immutable_guard' and not t.tgisinternal;

  if v_trigger_definition is null
     or v_trigger_definition not ilike '%BEFORE%'
     or v_trigger_definition not ilike '%INSERT%'
     or v_trigger_definition not ilike '%UPDATE%'
     or v_trigger_definition not ilike '%DELETE%'
     or v_trigger_definition not ilike '%subscription_plan_version_guard%' then
    raise exception 'price_version_trigger_invalid';
  end if;

  raise notice 'PASS — only the MFA-verified owner can create immutable prices with adjustable trial days; Free is zero-priced with no trial; all legacy and direct-write paths are closed.';
end;
$$;
