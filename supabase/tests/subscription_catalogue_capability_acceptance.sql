-- Structural acceptance for exclusive Lilland platform-owner subscription catalogue authority.
-- Catalogue editors no longer receive subscription configuration write access.

do $$
declare
  v_name text;
  v_oid oid;
  v_definition text;
  v_expected text[] := array[
    'platform_owner_create_subscription_plan',
    'platform_owner_update_subscription_plan',
    'platform_owner_create_subscription_feature',
    'platform_owner_update_subscription_feature',
    'platform_owner_set_subscription_plan_version_feature',
    'platform_owner_remove_subscription_plan_version_feature',
    'platform_owner_create_subscription_plan_version',
    'platform_owner_set_subscription_plan_active',
    'platform_owner_set_subscription_plan_version_sales',
    'platform_owner_set_subscription_feature_classification',
    'platform_owner_set_subscription_feature_active'
  ];
begin
  foreach v_name in array v_expected loop
    select p.oid, pg_get_functiondef(p.oid)
      into v_oid, v_definition
    from pg_proc p
    join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public' and p.proname=v_name and p.prosecdef
    order by p.oid desc limit 1;

    if v_oid is null
       or v_definition not ilike '%aal2%'
       or v_definition not ilike '%public.is_platform_owner%' then
      raise exception 'owner_catalogue_function_guard_invalid: %', v_name;
    end if;

    if not has_function_privilege('authenticated',v_oid,'EXECUTE')
       or has_function_privilege('anon',v_oid,'EXECUTE')
       or has_function_privilege('service_role',v_oid,'EXECUTE') then
      raise exception 'owner_catalogue_function_acl_invalid: %', v_name;
    end if;
  end loop;

  foreach v_name in array array[
    'admin_create_subscription_feature',
    'admin_create_subscription_plan',
    'admin_set_subscription_plan_version_feature',
    'admin_create_subscription_plan_version',
    'admin_set_subscription_plan_active',
    'admin_set_subscription_plan_version_sales'
  ] loop
    select p.oid into v_oid
    from pg_proc p
    join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public' and p.proname=v_name
    order by p.oid desc limit 1;
    if v_oid is null
       or has_function_privilege('authenticated',v_oid,'EXECUTE')
       or has_function_privilege('anon',v_oid,'EXECUTE')
       or has_function_privilege('service_role',v_oid,'EXECUTE') then
      raise exception 'legacy_subscription_catalogue_rpc_not_revoked: %', v_name;
    end if;
  end loop;

  foreach v_name in array array[
    'subscription_plans_owner_write_guard',
    'subscription_features_owner_write_guard',
    'subscription_plan_version_features_owner_write_guard'
  ] loop
    if not exists (
      select 1 from pg_trigger t
      where t.tgname=v_name and not t.tgisinternal
    ) then
      raise exception 'subscription_owner_write_trigger_missing: %', v_name;
    end if;
  end loop;

  select p.oid, pg_get_functiondef(p.oid)
    into v_oid, v_definition
  from pg_proc p
  join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='public' and p.proname='subscription_catalog_owner_write_guard';
  if v_oid is null
     or v_definition not ilike '%current_user not in%'
     or v_definition not ilike '%subscription_catalog_write_requires_platform_owner_rpc%' then
    raise exception 'subscription_catalog_direct_write_guard_invalid';
  end if;

  select p.oid, pg_get_functiondef(p.oid)
    into v_oid, v_definition
  from pg_proc p
  join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='public' and p.proname='subscription_plan_version_guard';
  if v_oid is null
     or v_definition not ilike '%subscription_plan_version_write_requires_platform_owner_rpc%' then
    raise exception 'subscription_price_direct_write_guard_invalid';
  end if;

  if not exists (
    select 1 from information_schema.columns
    where table_schema='public' and table_name='subscription_plans'
      and column_name='tier_code'
  ) then
    raise exception 'subscription_plan_tier_code_missing';
  end if;

  raise notice 'PASS — all subscription configuration writes are owner/MFA controlled; catalogue-editor and direct service-role paths are closed.';
end;
$$;
