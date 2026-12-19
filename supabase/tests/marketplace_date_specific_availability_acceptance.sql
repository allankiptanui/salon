-- Phase 2B sequence 2 acceptance: public discovery receives only service IDs
-- that have a real bookable slot for the selected date.
do $$
declare
  v_filter oid;
  v_core oid;
  v_legacy oid;
  v_definition text;
begin
  select 'public.filter_independent_marketplace_available_services(date,uuid[])'::regprocedure into v_filter;
  select 'private.compute_independent_booking_slots_core(uuid,uuid,date,boolean)'::regprocedure into v_core;
  select 'private.compute_independent_booking_slots(uuid,uuid,date)'::regprocedure into v_legacy;

  if not (select prosecdef from pg_proc where oid=v_filter) then
    raise exception 'public_availability_filter_must_be_security_definer';
  end if;
  if not has_function_privilege('anon',v_filter,'EXECUTE')
     or not has_function_privilege('authenticated',v_filter,'EXECUTE') then
    raise exception 'public_availability_filter_grants_missing';
  end if;
  if exists (
    select 1 from pg_proc p,
      lateral aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) acl
    where p.oid=v_filter and acl.grantee=0 and acl.privilege_type='EXECUTE'
  ) then
    raise exception 'public_availability_filter_must_not_grant_public';
  end if;

  if has_function_privilege('anon',v_core,'EXECUTE')
     or has_function_privilege('authenticated',v_core,'EXECUTE') then
    raise exception 'private_slot_core_must_not_be_directly_executable';
  end if;
  if not has_function_privilege('authenticated',v_legacy,'EXECUTE')
     or has_function_privilege('anon',v_legacy,'EXECUTE') then
    raise exception 'legacy_authenticated_slot_contract_changed';
  end if;

  v_definition:=pg_get_functiondef(v_core);
  if position('professional_time_off' in v_definition)=0
     or position('independent_appointments' in v_definition)=0
     or position('independent_appointment_slot_holds' in v_definition)=0
     or position('buffer_before_minutes' in v_definition)=0
     or position('professional_availability_exceptions' in v_definition)=0 then
    raise exception 'shared_slot_engine_conflict_rules_missing';
  end if;
end $$;

do $$
begin
  begin
    perform * from public.filter_independent_marketplace_available_services(null,array[]::uuid[]);
    raise exception 'null_date_was_accepted';
  exception when others then
    if sqlerrm <> 'availability_date_required' then raise; end if;
  end;

  begin
    perform * from public.filter_independent_marketplace_available_services(
      current_date,array(select gen_random_uuid() from generate_series(1,51))
    );
    raise exception 'oversized_service_list_was_accepted';
  exception when others then
    if sqlerrm <> 'invalid_service_id_list' then raise; end if;
  end;

  if (select count(*) from public.filter_independent_marketplace_available_services(
    current_date,array[]::uuid[]
  )) <> 0 then
    raise exception 'empty_service_list_should_return_no_rows';
  end if;
end $$;
