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
