-- Read-only authorization and privilege regression assertions for authenticated
-- SECURITY DEFINER application RPCs. No rows are created or modified.
do $$
declare
  v_expected text[] := array[
    'admin_create_subscription_feature',
    'admin_create_subscription_plan',
    'admin_create_subscription_plan_version',
    'admin_set_subscription_plan_active',
    'admin_set_subscription_plan_version_feature',
    'admin_set_subscription_plan_version_sales',
    'can_read_salon_branch',
    'create_independent_provider_account',
    'get_my_independent_notification_preferences',
    'provider_account_can_manage_billing',
    'provider_account_has_access',
    'provider_account_is_member',
    'provider_account_is_salon_member',
    'save_my_independent_notification_preferences'
  ];
  v_name text;
  v_oid oid;
  v_definition text;
  v_count integer;
begin
  foreach v_name in array v_expected loop
    select p.oid, pg_get_functiondef(p.oid)
      into v_oid, v_definition
    from pg_proc p
    join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public'
      and p.proname=v_name
      and p.prosecdef
    order by p.oid
    limit 1;

    if v_oid is null then
      raise exception 'missing_security_definer_application_function: %', v_name;
    end if;
    if not has_function_privilege('authenticated',v_oid,'EXECUTE') then
      raise exception 'authenticated_execution_missing: %', v_name;
    end if;
    if has_function_privilege('anon',v_oid,'EXECUTE') then
      raise exception 'anonymous_execution_unexpected: %', v_name;
    end if;
    if not exists (
      select 1 from pg_proc p
      where p.oid=v_oid
        and p.proconfig is not null
        and exists (
          select 1 from unnest(p.proconfig) setting
          where setting like 'search_path=%'
        )
    ) then
      raise exception 'fixed_search_path_missing: %', v_name;
    end if;

    if v_name in (
      'admin_create_subscription_feature',
      'admin_create_subscription_plan',
      'admin_create_subscription_plan_version',
      'admin_set_subscription_plan_version_feature'
    ) and (
      v_definition not ilike '%private.has_platform_capability%'
      or v_definition ilike '%private.is_platform_admin%'
    ) then
      raise exception 'catalogue_editor_capability_guard_missing: %', v_name;
    end if;

    if v_name in (
      'admin_set_subscription_plan_active',
      'admin_set_subscription_plan_version_sales'
    ) and (
      v_definition not ilike '%aal2%'
      or v_definition not ilike '%platform_owner_principal%'
    ) then
      raise exception 'platform_owner_publication_guard_missing: %', v_name;
    end if;
    if v_name='create_independent_provider_account'
       and (v_definition not ilike '%auth.uid()%' or v_definition not ilike '%active_profile_required%') then
      raise exception 'provider_account_identity_guard_missing';
    end if;
    if v_name in ('get_my_independent_notification_preferences','save_my_independent_notification_preferences')
       and (v_definition not ilike '%auth.uid()%' or v_definition not ilike '%active_profile_required%') then
      raise exception 'notification_preferences_identity_guard_missing: %', v_name;
    end if;
    if v_name in ('provider_account_is_member','provider_account_is_salon_member','provider_account_can_manage_billing')
       and v_definition not ilike '%auth.uid()%' then
      raise exception 'provider_membership_identity_guard_missing: %', v_name;
    end if;
    if v_name='provider_account_has_access'
       and (v_definition not ilike '%provider_account_is_member%'
            or v_definition not ilike '%provider_account_is_salon_member%') then
      raise exception 'provider_account_access_helper_chain_missing';
    end if;
    if v_name='can_read_salon_branch'
       and (v_definition not ilike '%auth.uid()%'
            or v_definition not ilike '%m.active%'
            or v_definition not ilike '%ba.active%') then
      raise exception 'salon_branch_membership_guard_missing';
    end if;
  end loop;

  select count(*) into v_count
  from pg_proc p
  join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='public'
    and p.prosecdef
    and has_function_privilege('authenticated',p.oid,'EXECUTE')
    and p.proname = any(v_expected);

  if v_count <> cardinality(v_expected) then
    raise exception 'unexpected_authenticated_security_definer_function_count: %',v_count;
  end if;

  raise notice 'PASS — 14 authenticated application SECURITY DEFINER functions have fixed search paths, no anon execution, and expected caller/admin authorization guards';
end;
$$;
