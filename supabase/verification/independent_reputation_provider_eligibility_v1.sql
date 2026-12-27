-- Structural verification for 20261227140000_independent_reputation_provider_eligibility_v1.sql
-- Run only after applying the migration in a disposable Supabase test project.

do $$
declare
  v_definition text;
begin
  select pg_get_functiondef(
    'private.get_independent_professional_reputation(uuid)'::regprocedure
  )
  into v_definition;

  if v_definition is null then
    raise exception 'independent_professional_reputation_function_missing';
  end if;

  if position('public.provider_accounts' in v_definition) = 0
     or position('pa.provider_type = ''independent''' in v_definition) = 0
     or position('pa.status = ''active''' in v_definition) = 0 then
    raise exception 'reputation_provider_account_eligibility_missing';
  end if;

  if position('public.independent_services' in v_definition) = 0
     or position('s.active = true' in v_definition) = 0
     or position('s.publication_status = ''published''' in v_definition) = 0 then
    raise exception 'reputation_published_service_eligibility_missing';
  end if;

  if position('r.status = ''published''' in v_definition) = 0
     or position('a.status = ''completed''' in v_definition) = 0
     or position('pp.publication_status = ''published''' in v_definition) = 0
     or position('pp.discoverable' in v_definition) = 0 then
    raise exception 'reputation_review_or_profile_eligibility_regressed';
  end if;

  if has_function_privilege('anon', 'private.get_independent_professional_reputation(uuid)', 'EXECUTE') is not true
     or has_function_privilege('authenticated', 'private.get_independent_professional_reputation(uuid)', 'EXECUTE') is not true then
    raise exception 'public_reputation_execute_acl_changed';
  end if;
end;
$$;
