-- Marketplace moderation RLS capability acceptance assertions.
-- Structural test only. Real allow/deny checks require authenticated JWT actors
-- and deterministic provider fixtures in a disposable Supabase environment.

do $$
declare
  v_policy text;
  v_expression text;
  v_required text[] := array[
    'professional_moderation_events_admin_read',
    'professional_portfolio_read',
    'professional_portfolio_update',
    'professional_profiles_read',
    'professional_profiles_update',
    'professional_verifications_read',
    'professional_verifications_update'
  ];
  v_preserved text[] := array[
    'professional_portfolio_owner_delete',
    'professional_portfolio_owner_insert',
    'professional_profiles_manager_delete',
    'professional_profiles_self_insert',
    'professional_verifications_owner_insert'
  ];
begin
  foreach v_policy in array v_required loop
    select coalesce(qual, '') || ' ' || coalesce(with_check, '')
      into v_expression
    from pg_policies
    where schemaname = 'public'
      and policyname = v_policy;

    if v_expression is null then
      raise exception 'marketplace_moderation_policy_missing: %', v_policy;
    end if;

    if v_expression not ilike '%has_platform_capability%'
       or v_expression ilike '%is_platform_admin%' then
      raise exception 'marketplace_moderation_policy_capability_guard_invalid: %', v_policy;
    end if;
  end loop;

  foreach v_policy in array v_preserved loop
    if not exists (
      select 1 from pg_policies
      where schemaname = 'public'
        and policyname = v_policy
    ) then
      raise exception 'marketplace_provider_self_service_policy_missing: %', v_policy;
    end if;
  end loop;

  if exists (
    select 1
    from pg_policies
    where schemaname = 'public'
      and policyname = any(v_required)
      and (coalesce(qual, '') || ' ' || coalesce(with_check, '')) ilike '%is_platform_admin%'
  ) then
    raise exception 'legacy_platform_admin_helper_remains_in_moderation_rls';
  end if;

  raise notice 'PASS — seven Marketplace moderation policies use capability authorization and five provider/self-service policies remain present';
end;
$$;

 
-- Moderation RPC and trigger capability assertions.
do $moderation$
declare
  v_signature regprocedure;
  v_definition text;
  v_name text;
begin
  foreach v_name in array array[
    'public.review_professional_application(uuid,text,text)',
    'private.get_independent_review_moderation_queue(integer)',
    'private.moderate_independent_appointment_review(uuid,text,text)'
  ] loop
    v_signature := v_name::regprocedure;
    v_definition := pg_get_functiondef(v_signature::oid);

    if v_definition not ilike '%private.has_platform_capability%'
       or v_definition ilike '%private.is_platform_admin%' then
      raise exception 'marketplace_moderation_rpc_capability_guard_invalid: %', v_name;
    end if;

    if has_function_privilege('anon', v_signature, 'EXECUTE')
       or has_function_privilege('service_role', v_signature, 'EXECUTE')
       or not has_function_privilege('authenticated', v_signature, 'EXECUTE') then
      raise exception 'marketplace_moderation_rpc_acl_invalid: %', v_name;
    end if;
  end loop;

  foreach v_name in array array[
    'public.get_independent_review_moderation_queue(integer)',
    'public.moderate_independent_appointment_review(uuid,text,text)'
  ] loop
    v_signature := v_name::regprocedure;
    if has_function_privilege('anon', v_signature, 'EXECUTE')
       or has_function_privilege('service_role', v_signature, 'EXECUTE')
       or not has_function_privilege('authenticated', v_signature, 'EXECUTE') then
      raise exception 'marketplace_moderation_wrapper_acl_invalid: %', v_name;
    end if;
  end loop;

  foreach v_name in array array[
    'public.guard_professional_publication_fields()',
    'public.guard_professional_verification_workflow()'
  ] loop
    v_signature := v_name::regprocedure;
    v_definition := pg_get_functiondef(v_signature::oid);
    if v_definition not ilike '%private.has_platform_capability%'
       or v_definition ilike '%private.is_platform_admin%' then
      raise exception 'marketplace_moderation_trigger_capability_guard_invalid: %', v_name;
    end if;
  end loop;

  v_signature := 'public.guard_professional_publication_fields()'::regprocedure;
  v_definition := pg_get_functiondef(v_signature::oid);
  if v_definition not ilike '%current_user = ''service_role''%'
     or (select prosecdef from pg_proc where oid = v_signature::oid) then
    raise exception 'publication_trigger_service_role_invoker_handling_invalid';
  end if;

  v_signature := 'private.guard_approved_portfolio_content_immutable()'::regprocedure;
  v_definition := pg_get_functiondef(v_signature::oid);
  if v_definition ilike '%private.is_platform_admin%'
     or v_definition ilike '%has_platform_capability%' then
    raise exception 'approved_portfolio_immutability_must_not_have_moderator_bypass';
  end if;

  raise notice 'PASS — moderation RPCs/triggers use explicit capability and approved portfolio content remains immutable';
end;
$moderation$;
