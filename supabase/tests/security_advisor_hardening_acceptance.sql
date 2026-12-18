-- Read-only advisor-hardening assertions; creates no test rows.
do $$
declare
  v_name text;
  v_function regprocedure;
  v_trigger_count integer;
  v_policy text;
  v_extension_schema text;
begin
  foreach v_name in array array[
    'create_salon_branch_provider_location',
    'ensure_salon_provider_account',
    'provider_account_membership_guard',
    'provider_location_guard',
    'provider_service_area_guard',
    'subscription_invoice_guard',
    'subscription_invoice_line_draft_guard',
    'subscription_payment_invoice_guard',
    'subscription_validate_provider_plan'
  ] loop
    v_function := to_regprocedure(format('public.%I()', v_name));
    if v_function is null then
      raise exception 'missing_trigger_function: %', v_name;
    end if;
    if has_function_privilege('anon', v_function, 'EXECUTE')
       or has_function_privilege('authenticated', v_function, 'EXECUTE') then
      raise exception 'trigger_function_direct_execution_still_granted: %', v_name;
    end if;
    select count(*) into v_trigger_count
    from pg_trigger t
    where t.tgfoid = v_function and not t.tgisinternal;
    if v_trigger_count <> 1 then
      raise exception 'unexpected_trigger_attachment_count: % = %', v_name, v_trigger_count;
    end if;
  end loop;

  select n.nspname into v_extension_schema
  from pg_extension e
  join pg_namespace n on n.oid=e.extnamespace
  where e.extname='btree_gist';
  if v_extension_schema is distinct from 'extensions' then
    raise exception 'btree_gist_not_in_extensions_schema: %', v_extension_schema;
  end if;

  select pg_get_expr(polqual, polrelid) into v_policy
  from pg_policy
  where polrelid='public.appointments'::regclass
    and polname='read appointments in authorized salon scope'
    and polcmd='r'
    and polroles = array[(select oid from pg_roles where rolname='authenticated')::oid];
  if v_policy is null or v_policy not like '%SELECT auth.uid()%' then
    raise exception 'appointments_rls_auth_uid_not_statement_cached';
  end if;

  raise notice 'PASS — trigger-only grants revoked, trigger attachments preserved, btree_gist relocated and appointments RLS auth lookup optimized';
end;
$$;
