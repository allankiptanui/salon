-- Global suspension structural and privilege acceptance assertions.
-- Runtime behavior must be exercised with real owner/non-owner JWTs in a
-- disposable Supabase environment; this file does not modify production data.

do $$
declare
  v_oid oid := 'public.platform_owner_set_global_suspension(uuid,boolean,text)'::regprocedure;
  v_definition text;
begin
  select pg_get_functiondef(v_oid) into v_definition;

  if not has_function_privilege('authenticated', v_oid, 'EXECUTE')
     or has_function_privilege('anon', v_oid, 'EXECUTE')
     or has_function_privilege('service_role', v_oid, 'EXECUTE') then
    raise exception 'global_suspension_function_acl_invalid';
  end if;

  if v_definition not ilike '%auth.uid()%'
     or v_definition not ilike '%aal2%'
     or v_definition not ilike '%public.is_platform_owner%'
     or v_definition not ilike '%private.append_platform_security_audit_event%'
     or v_definition not ilike '%for update%'
     or v_definition not ilike '%platform_owner_principal%' then
    raise exception 'global_suspension_function_security_guards_missing';
  end if;

  if v_definition ilike '%staff_profiles%'
     or v_definition ilike '%appointments%' then
    raise exception 'global_suspension_must_not_mutate_tenant_staff_or_booking_records';
  end if;

  raise notice 'PASS — global suspension is authenticated owner/MFA-only, row-locked, audited, and isolated from Salon operational records';
end;
$$;
