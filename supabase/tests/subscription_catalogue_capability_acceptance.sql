-- Subscription catalogue editor capability structural assertions.
-- Behavioral tests require owner/editor/moderator JWTs and disposable catalogue fixtures.

do $$
declare
  v_name text;
  v_oid oid;
  v_definition text;
  v_expected text[] := array[
    'admin_create_subscription_feature',
    'admin_create_subscription_plan',
    'admin_set_subscription_plan_version_feature'
  ];
begin
  foreach v_name in array v_expected loop
    select p.oid, pg_get_functiondef(p.oid)
      into v_oid, v_definition
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname = v_name
      and p.prosecdef
    order by p.oid
    limit 1;

    if v_oid is null then
      raise exception 'catalogue_editor_function_missing: %', v_name;
    end if;

    if v_definition not ilike '%private.has_platform_capability%'
       or v_definition ilike '%private.is_platform_admin%' then
      raise exception 'catalogue_editor_guard_invalid: %', v_name;
    end if;

    if not has_function_privilege('authenticated', v_oid, 'EXECUTE')
       or has_function_privilege('anon', v_oid, 'EXECUTE')
       or has_function_privilege('service_role', v_oid, 'EXECUTE') then
      raise exception 'catalogue_editor_function_acl_invalid: %', v_name;
    end if;
  end loop;

  select p.oid, pg_get_functiondef(p.oid)
    into v_oid, v_definition
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.proname = 'platform_owner_set_subscription_feature_active'
    and p.prosecdef;

  if v_oid is null
     or v_definition not ilike '%aal2%'
     or v_definition not ilike '%public.is_platform_owner%'
     or v_definition not ilike '%subscription_catalog_events%' then
    raise exception 'owner_feature_activation_guard_invalid';
  end if;

  if not has_function_privilege('authenticated', v_oid, 'EXECUTE')
     or has_function_privilege('anon', v_oid, 'EXECUTE')
     or has_function_privilege('service_role', v_oid, 'EXECUTE') then
    raise exception 'owner_feature_activation_acl_invalid';
  end if;

  select p.oid, pg_get_functiondef(p.oid)
    into v_oid, v_definition
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.proname = 'admin_set_subscription_plan_version_sales'
    and p.prosecdef;

  if v_oid is null
     or v_definition not ilike '%aal2%'
     or v_definition not ilike '%public.is_platform_owner%'
     or v_definition not ilike '%inactive_feature_cannot_be_published_in_plan_version%' then
    raise exception 'owner_plan_publication_guard_invalid';
  end if;

  foreach v_name in array array[
    'subscription_feature_definition_guard',
    'subscription_plan_identity_guard',
    'subscription_plan_version_guard'
  ] loop
    select p.oid, pg_get_functiondef(p.oid)
      into v_oid, v_definition
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname = v_name;

    if v_oid is null or v_definition not ilike '%requires_platform_owner_rpc%' then
      raise exception 'catalogue_publication_trigger_guard_missing: %', v_name;
    end if;
  end loop;

  -- Catalogue editing no longer implies authority to create a price.
  select p.oid, pg_get_functiondef(p.oid)
    into v_oid, v_definition
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.proname = 'platform_owner_create_subscription_plan_version'
    and p.prosecdef;

  if v_oid is null
     or v_definition not ilike '%aal2%'
     or v_definition not ilike '%public.is_platform_owner%'
     or v_definition not ilike '%trial_days%'
     or v_definition not ilike '%subscription_catalog_events%'
     or v_definition ilike '%private.has_platform_capability%' then
    raise exception 'owner_price_creation_guard_invalid';
  end if;

  if not has_function_privilege('authenticated', v_oid, 'EXECUTE')
     or has_function_privilege('anon', v_oid, 'EXECUTE')
     or has_function_privilege('service_role', v_oid, 'EXECUTE') then
    raise exception 'owner_price_creation_acl_invalid';
  end if;

  select p.oid into v_oid
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.proname = 'admin_create_subscription_plan_version';

  if v_oid is null
     or has_function_privilege('authenticated', v_oid, 'EXECUTE')
     or has_function_privilege('anon', v_oid, 'EXECUTE')
     or has_function_privilege('service_role', v_oid, 'EXECUTE') then
    raise exception 'legacy_editor_price_rpc_not_revoked';
  end if;

  select p.oid, pg_get_functiondef(p.oid)
    into v_oid, v_definition
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.proname = 'subscription_plan_version_guard';

  if v_oid is null
     or v_definition not ilike '%subscription_plan_version_insert_requires_platform_owner_rpc%' then
    raise exception 'direct_price_version_insert_guard_missing';
  end if;

  raise notice 'PASS — catalogue editing is capability-gated and publication remains platform-owner/MFA controlled';
end;
$$;
