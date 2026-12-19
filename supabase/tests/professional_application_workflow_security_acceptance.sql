-- Read-only acceptance checks for the independent-professional application foundation.
do $test$
declare
  v_table text;
  v_rls boolean;
begin
  foreach v_table in array array[
    'professional_applications',
    'professional_application_sections',
    'professional_application_events',
    'professional_qualifications',
    'professional_booking_policies',
    'professional_payout_readiness'
  ] loop
    if to_regclass('public.' || v_table) is null then
      raise exception 'required_professional_onboarding_table_missing:%', v_table;
    end if;
    select c.relrowsecurity into v_rls
    from pg_class c where c.oid = to_regclass('public.' || v_table);
    if v_rls is distinct from true then
      raise exception 'professional_onboarding_rls_not_enabled:%', v_table;
    end if;
    if has_table_privilege('anon', 'public.' || v_table, 'SELECT')
      or has_table_privilege('authenticated', 'public.' || v_table, 'SELECT')
      or has_table_privilege('anon', 'public.' || v_table, 'INSERT')
      or has_table_privilege('authenticated', 'public.' || v_table, 'INSERT')
      or has_table_privilege('anon', 'public.' || v_table, 'UPDATE')
      or has_table_privilege('authenticated', 'public.' || v_table, 'UPDATE')
      or has_table_privilege('anon', 'public.' || v_table, 'DELETE')
      or has_table_privilege('authenticated', 'public.' || v_table, 'DELETE') then
      raise exception 'professional_onboarding_client_privileges_present:%', v_table;
    end if;
    if not has_table_privilege('service_role', 'public.' || v_table, 'INSERT') then
      raise exception 'professional_onboarding_service_insert_missing:%', v_table;
    end if;
  end loop;

  if not has_function_privilege('service_role', 'public.create_professional_application(uuid,text[])', 'EXECUTE') then
    raise exception 'professional_application_initializer_service_execute_missing';
  end if;
  if has_function_privilege('anon', 'public.create_professional_application(uuid,text[])', 'EXECUTE')
    or has_function_privilege('authenticated', 'public.create_professional_application(uuid,text[])', 'EXECUTE') then
    raise exception 'professional_application_initializer_client_execute_present';
  end if;

  raise notice 'PASS — onboarding tables are RLS-protected, client roles have no direct access, and only service_role can initialize an application';
end
$test$;
