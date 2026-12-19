-- Read-only acceptance checks for the independent-professional legal-consent store.
-- No rows are created or changed by this test.
do $test$
declare
  v_rls boolean;
begin
  if to_regclass('public.professional_signup_consents') is null then
    raise exception 'professional_signup_consents_table_missing';
  end if;

  select c.relrowsecurity into v_rls
  from pg_class c
  where c.oid = 'public.professional_signup_consents'::regclass;

  if v_rls is distinct from true then
    raise exception 'professional_signup_consents_rls_not_enabled';
  end if;

  if has_table_privilege('anon', 'public.professional_signup_consents', 'SELECT')
    or has_table_privilege('authenticated', 'public.professional_signup_consents', 'SELECT')
    or has_table_privilege('anon', 'public.professional_signup_consents', 'INSERT')
    or has_table_privilege('authenticated', 'public.professional_signup_consents', 'INSERT')
    or has_table_privilege('anon', 'public.professional_signup_consents', 'UPDATE')
    or has_table_privilege('authenticated', 'public.professional_signup_consents', 'UPDATE')
    or has_table_privilege('anon', 'public.professional_signup_consents', 'DELETE')
    or has_table_privilege('authenticated', 'public.professional_signup_consents', 'DELETE') then
    raise exception 'professional_signup_consents_client_privileges_present';
  end if;

  if not has_table_privilege('service_role', 'public.professional_signup_consents', 'INSERT') then
    raise exception 'professional_signup_consents_service_insert_missing';
  end if;

  raise notice 'PASS — legal consent store exists, RLS is enabled, client roles have no table privileges, and service role can insert';
end
$test$;
