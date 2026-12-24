-- Structural acceptance for platform-owner-only subscription pricing.
-- Run after 20261224101500_subscription_price_owner_authority_v1.sql.

do $$
declare
  v_owner_oid oid;
  v_legacy_oid oid;
  v_definition text;
  v_trigger_definition text;
begin
  select procedure_record.oid, pg_get_functiondef(procedure_record.oid)
    into v_owner_oid, v_definition
  from pg_catalog.pg_proc procedure_record
  join pg_catalog.pg_namespace namespace_record
    on namespace_record.oid = procedure_record.pronamespace
  where namespace_record.nspname = 'public'
    and procedure_record.proname = 'platform_owner_create_subscription_plan_version';

  if v_owner_oid is null then
    raise exception 'platform_owner_price_creation_rpc_missing';
  end if;

  if not (select procedure_record.prosecdef
          from pg_catalog.pg_proc procedure_record
          where procedure_record.oid = v_owner_oid)
     or v_definition not ilike '%auth.uid%'
     or v_definition not ilike '%aal2%'
     or v_definition not ilike '%public.is_platform_owner%'
     or v_definition not ilike '%subscription_catalog_events%'
     or v_definition ilike '%private.has_platform_capability%'
     or v_definition not ilike '%trial_days,%'
     or v_definition not ilike '%    7,%' then
    raise exception 'platform_owner_price_creation_guard_invalid';
  end if;

  if not has_function_privilege('authenticated', v_owner_oid, 'EXECUTE')
     or has_function_privilege('anon', v_owner_oid, 'EXECUTE')
     or has_function_privilege('service_role', v_owner_oid, 'EXECUTE') then
    raise exception 'platform_owner_price_creation_rpc_acl_invalid';
  end if;

  if exists (
    select 1
    from pg_catalog.pg_proc procedure_record
    cross join lateral pg_catalog.aclexplode(
      coalesce(
        procedure_record.proacl,
        pg_catalog.acldefault('f', procedure_record.proowner)
      )
    ) acl_entry
    where procedure_record.oid = v_owner_oid
      and acl_entry.grantee = 0
      and acl_entry.privilege_type = 'EXECUTE'
  ) then
    raise exception 'platform_owner_price_creation_public_execute_not_revoked';
  end if;

  select procedure_record.oid
    into v_legacy_oid
  from pg_catalog.pg_proc procedure_record
  join pg_catalog.pg_namespace namespace_record
    on namespace_record.oid = procedure_record.pronamespace
  where namespace_record.nspname = 'public'
    and procedure_record.proname = 'admin_create_subscription_plan_version';

  if v_legacy_oid is null
     or has_function_privilege('authenticated', v_legacy_oid, 'EXECUTE')
     or has_function_privilege('anon', v_legacy_oid, 'EXECUTE')
     or has_function_privilege('service_role', v_legacy_oid, 'EXECUTE') then
    raise exception 'legacy_catalogue_editor_price_creation_rpc_still_callable';
  end if;

  select pg_catalog.pg_get_functiondef(procedure_record.oid)
    into v_definition
  from pg_catalog.pg_proc procedure_record
  join pg_catalog.pg_namespace namespace_record
    on namespace_record.oid = procedure_record.pronamespace
  where namespace_record.nspname = 'public'
    and procedure_record.proname = 'subscription_plan_version_guard';

  if v_definition is null
     or v_definition not ilike '%subscription_plan_version_insert_requires_platform_owner_rpc%'
     or v_definition not ilike '%subscription_plan_version_pricing_is_immutable%' then
    raise exception 'price_version_direct_insert_or_immutability_guard_missing';
  end if;

  select pg_catalog.pg_get_triggerdef(trigger_record.oid)
    into v_trigger_definition
  from pg_catalog.pg_trigger trigger_record
  join pg_catalog.pg_class table_record
    on table_record.oid = trigger_record.tgrelid
  join pg_catalog.pg_namespace namespace_record
    on namespace_record.oid = table_record.relnamespace
  where namespace_record.nspname = 'public'
    and table_record.relname = 'subscription_plan_versions'
    and trigger_record.tgname = 'subscription_plan_version_immutable_guard'
    and not trigger_record.tgisinternal;

  if v_trigger_definition is null
     or v_trigger_definition not ilike '%BEFORE%'
     or v_trigger_definition not ilike '%INSERT%'
     or v_trigger_definition not ilike '%UPDATE%'
     or v_trigger_definition not ilike '%DELETE%'
     or v_trigger_definition not ilike '%subscription_plan_version_guard%' then
    raise exception 'price_version_insert_update_delete_trigger_invalid';
  end if;

  raise notice 'PASS — only authenticated platform owner with aal2 can create a price version; legacy editor RPC is closed and direct inserts are guarded';
end;
$$;
