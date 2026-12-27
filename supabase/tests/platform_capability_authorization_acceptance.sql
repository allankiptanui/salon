-- Structural privilege checks for platform capability authorization.
-- Behavioral owner/MFA/grant/revoke tests require authenticated JWT fixtures
-- and run only in a disposable Supabase environment.

do $$
declare
  v_oid oid;
  v_definition text;
  v_name text;
  v_signature regprocedure;
begin
  foreach v_name in array array[
    'has_platform_capability',
    'platform_owner_grant_capability',
    'platform_owner_revoke_capability'
  ] loop
    select p.oid, pg_get_functiondef(p.oid)
      into v_oid, v_definition
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'private'
      and p.proname = v_name
      and p.prosecdef
    order by p.oid
    limit 1;

    if v_oid is null then
      raise exception 'platform_capability_function_missing: %', v_name;
    end if;

    if not exists (
      select 1
      from pg_proc p
      where p.oid = v_oid
        and p.proconfig is not null
        and exists (
          select 1 from unnest(p.proconfig) setting
          where setting = 'search_path=""'
        )
    ) then
      raise exception 'platform_capability_fixed_search_path_missing: %', v_name;
    end if;

    if has_function_privilege('anon', v_oid, 'EXECUTE')
       or has_function_privilege('service_role', v_oid, 'EXECUTE')
       or not has_function_privilege('authenticated', v_oid, 'EXECUTE') then
      raise exception 'platform_capability_function_acl_unexpected: %', v_name;
    end if;

    if v_definition not ilike '%auth.uid()%'
       or v_definition not ilike '%aal2%'
       or v_definition not ilike '%public.is_platform_owner%' then
      raise exception 'platform_capability_actor_guard_missing: %', v_name;
    end if;
  end loop;

  select 'private.has_platform_capability(text)'::regprocedure into v_signature;
  select pg_get_functiondef(v_signature::oid) into v_definition;

  if v_definition ilike '%profiles.role%'
     or v_definition ilike '%private.is_platform_admin%' then
    raise exception 'legacy_global_admin_role_used_by_capability_helper';
  end if;

  v_signature := 'public.has_platform_capability(text)'::regprocedure;
  if not has_function_privilege('authenticated', v_signature, 'EXECUTE')
     or has_function_privilege('anon', v_signature, 'EXECUTE')
     or has_function_privilege('service_role', v_signature, 'EXECUTE') then
    raise exception 'public_capability_wrapper_acl_invalid';
  end if;
  v_definition := pg_get_functiondef(v_signature::oid);
  if v_definition not ilike '%private.has_platform_capability%'
     or v_definition ilike '%security definer%' then
    raise exception 'public_capability_wrapper_must_be_invoker_and_delegate_to_private_helper';
  end if;

  foreach v_name in array array[
    'public.platform_owner_grant_capability(uuid,text,text)',
    'public.platform_owner_revoke_capability(uuid,text,text)',
    'public.platform_owner_list_capability_grants()'
  ] loop
    v_signature := v_name::regprocedure;
    if not has_function_privilege('authenticated', v_signature, 'EXECUTE')
       or has_function_privilege('anon', v_signature, 'EXECUTE')
       or has_function_privilege('service_role', v_signature, 'EXECUTE') then
      raise exception 'public_owner_capability_rpc_acl_invalid: %', v_name;
    end if;
    v_definition := pg_get_functiondef(v_signature::oid);
    if v_definition not ilike '%search_path%' then
      raise exception 'public_owner_capability_rpc_fixed_search_path_missing: %', v_name;
    end if;
  end loop;

  v_signature := 'private.platform_owner_grant_capability(uuid,text,text)'::regprocedure;
  v_definition := pg_get_functiondef(v_signature::oid);
  if v_definition ilike '%catalogue_editor%'
     or v_definition not ilike '%marketplace_moderator%' then
    raise exception 'legacy_catalogue_editor_grant_not_retired';
  end if;

  v_signature := 'private.has_platform_capability(text)'::regprocedure;
  v_definition := pg_get_functiondef(v_signature::oid);
  if v_definition ilike '%catalogue_editor%'
     or v_definition not ilike '%marketplace_moderator%' then
    raise exception 'legacy_catalogue_editor_capability_not_fail_closed';
  end if;

  v_signature := 'private.platform_owner_revoke_capability(uuid,text,text)'::regprocedure;
  v_definition := pg_get_functiondef(v_signature::oid);
  if v_definition not ilike '%catalogue_editor%' then
    raise exception 'legacy_catalogue_editor_grants_not_revocable';
  end if;

  raise notice 'PASS — capability helper and owner grant/revoke functions are private, fixed-search-path, authenticated-only, and owner/MFA guarded; catalogue_editor is fail-closed and only legacy revocation remains supported';
end;
$$;
