-- Structural and privilege acceptance assertions for the platform security
-- foundations. Read-only: this test creates no fixtures and modifies no rows.

do $$
declare
  v_capability_table oid := 'private.platform_capability_grants'::regclass;
  v_audit_table oid := 'private.platform_security_audit_events'::regclass;
  v_audit_writer oid := 'private.append_platform_security_audit_event(text,uuid,text,jsonb)'::regprocedure;
  v_guard oid;
begin
  if not (select relrowsecurity from pg_class where oid = v_capability_table) then
    raise exception 'capability_grants_rls_not_enabled';
  end if;

  if not (select relrowsecurity from pg_class where oid = v_audit_table) then
    raise exception 'platform_security_audit_rls_not_enabled';
  end if;

  if has_table_privilege('anon', v_capability_table, 'SELECT')
     or has_table_privilege('authenticated', v_capability_table, 'SELECT')
     or has_table_privilege('service_role', v_capability_table, 'SELECT')
     or has_table_privilege('anon', v_capability_table, 'INSERT')
     or has_table_privilege('authenticated', v_capability_table, 'INSERT')
     or has_table_privilege('service_role', v_capability_table, 'INSERT') then
    raise exception 'capability_grant_table_client_or_service_access_unexpected';
  end if;

  if has_table_privilege('anon', v_audit_table, 'SELECT')
     or has_table_privilege('authenticated', v_audit_table, 'SELECT')
     or has_table_privilege('service_role', v_audit_table, 'SELECT')
     or has_table_privilege('anon', v_audit_table, 'INSERT')
     or has_table_privilege('authenticated', v_audit_table, 'INSERT')
     or has_table_privilege('service_role', v_audit_table, 'INSERT')
     or has_table_privilege('authenticated', v_audit_table, 'UPDATE')
     or has_table_privilege('authenticated', v_audit_table, 'DELETE') then
    raise exception 'platform_security_audit_table_access_unexpected';
  end if;

  if not has_function_privilege('authenticated', v_audit_writer, 'EXECUTE')
     or has_function_privilege('anon', v_audit_writer, 'EXECUTE')
     or has_function_privilege('service_role', v_audit_writer, 'EXECUTE') then
    raise exception 'platform_security_audit_writer_execute_grants_unexpected';
  end if;

  select p.oid into v_guard
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'private'
    and p.proname = 'guard_platform_capability_grant_history';

  if v_guard is null
     or not exists (
       select 1 from pg_trigger
       where tgrelid = v_capability_table
         and tgfoid = v_guard
         and not tgisinternal
     ) then
    raise exception 'capability_grant_history_guard_missing';
  end if;

  select p.oid into v_guard
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'private'
    and p.proname = 'guard_platform_security_audit_append_only';

  if v_guard is null
     or not exists (
       select 1 from pg_trigger
       where tgrelid = v_audit_table
         and tgfoid = v_guard
         and not tgisinternal
     ) then
    raise exception 'platform_security_audit_append_only_guard_missing';
  end if;

  if not exists (
    select 1 from pg_index
    where indrelid = v_capability_table
      and indisunique
      and pg_get_indexdef(indexrelid) ilike '%WHERE (revoked_at IS NULL)%'
  ) then
    raise exception 'one_active_capability_unique_index_missing';
  end if;

  if not exists (
    select 1
    from pg_constraint constraint_record
    where constraint_record.conrelid = 'private.platform_security_audit_events'::regclass
      and pg_get_constraintdef(constraint_record.oid) ilike '%capability.granted%'
      and pg_get_constraintdef(constraint_record.oid) ilike '%capability.revoked%'
      and pg_get_constraintdef(constraint_record.oid) ilike '%account.globally_suspended%'
      and pg_get_constraintdef(constraint_record.oid) ilike '%account.globally_restored%'
  ) then
    raise exception 'platform_security_audit_event_type_contract_incomplete';
  end if;

  if not has_function_privilege(
    'authenticated',
    'public.platform_owner_list_security_audit_events(integer)'::regprocedure,
    'EXECUTE'
  ) or has_function_privilege(
    'anon',
    'public.platform_owner_list_security_audit_events(integer)'::regprocedure,
    'EXECUTE'
  ) or has_function_privilege(
    'service_role',
    'public.platform_owner_list_security_audit_events(integer)'::regprocedure,
    'EXECUTE'
  ) then
    raise exception 'platform_security_audit_reader_acl_invalid';
  end if;

  raise notice 'PASS — platform capability and audit tables have RLS, no client/service-role table grants, guarded history, and expected writer privileges';
end;
$$;
