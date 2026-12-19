-- Phase 2A structural/privacy acceptance. Safe to run against the live schema:
-- uses a guaranteed-missing UUID and makes no data changes.
do $$
declare
  v_profile jsonb;
  v_options jsonb;
  v_public_profile_definer boolean;
  v_qualifications_rls boolean;
  v_portfolio_private boolean;
  v_verification_private boolean;
begin
  select p.prosecdef into v_public_profile_definer
  from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='public' and p.proname='get_independent_professional_public_profile'
    and pg_get_function_identity_arguments(p.oid)='p_professional_profile_id uuid';
  if v_public_profile_definer is distinct from true then
    raise exception 'public_profile_rpc_must_be_security_definer';
  end if;

  if not has_function_privilege('anon','public.get_independent_professional_public_profile(uuid)','EXECUTE')
     or not has_function_privilege('authenticated','public.get_independent_professional_public_profile(uuid)','EXECUTE') then
    raise exception 'public_profile_rpc_execute_grants_missing';
  end if;

  select c.relrowsecurity into v_qualifications_rls
  from pg_class c join pg_namespace n on n.oid=c.relnamespace
  where n.nspname='public' and c.relname='professional_qualifications';
  if v_qualifications_rls is distinct from true then
    raise exception 'professional_qualifications_rls_must_remain_enabled';
  end if;

  if has_table_privilege('anon','public.professional_qualifications','SELECT')
     or has_table_privilege('authenticated','public.professional_qualifications','SELECT') then
    raise exception 'qualification_table_must_not_be_directly_readable';
  end if;

  select not public into v_portfolio_private from storage.buckets where id='professional-portfolio';
  select not public into v_verification_private from storage.buckets where id='professional-verification';
  if v_portfolio_private is distinct from true or v_verification_private is distinct from true then
    raise exception 'professional_storage_buckets_must_remain_private';
  end if;

  v_profile := public.get_independent_professional_public_profile('00000000-0000-4000-8000-000000000000'::uuid);
  v_options := public.get_independent_professional_booking_options('00000000-0000-4000-8000-000000000000'::uuid);
  if v_profile is not null or v_options is not null then
    raise exception 'unknown_or_ineligible_professional_must_not_be_public';
  end if;
end;
$$;
