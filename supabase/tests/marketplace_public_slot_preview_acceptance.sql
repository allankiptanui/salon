-- Public slot preview must expose only bounded slot starts and service IDs.
do $$
declare
  v_preview oid := 'public.preview_independent_marketplace_service_slots(date,uuid[])'::regprocedure;
  v_core oid := 'private.compute_independent_booking_slots_core(uuid,uuid,date,boolean)'::regprocedure;
begin
  if not (select prosecdef from pg_proc where oid=v_preview) then
    raise exception 'slot_preview_must_be_security_definer';
  end if;
  if not has_function_privilege('anon',v_preview,'EXECUTE')
     or not has_function_privilege('authenticated',v_preview,'EXECUTE') then
    raise exception 'slot_preview_grants_missing';
  end if;
  if exists (
    select 1 from pg_proc p,
      lateral aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) acl
    where p.oid=v_preview and acl.grantee=0 and acl.privilege_type='EXECUTE'
  ) then raise exception 'slot_preview_must_not_grant_public'; end if;
  if has_function_privilege('anon',v_core,'EXECUTE')
     or has_function_privilege('authenticated',v_core,'EXECUTE') then
    raise exception 'private_slot_core_direct_access_detected';
  end if;
  if pg_get_function_result(v_preview)<>'TABLE(service_id uuid, slots timestamp with time zone[])' then
    raise exception 'slot_preview_return_shape_changed';
  end if;
  if position('limit 3' in lower(pg_get_functiondef(v_preview)))=0 then
    raise exception 'slot_preview_not_bounded_to_three';
  end if;
end $$;

do $$
begin
  begin
    perform * from public.preview_independent_marketplace_service_slots(null,array[]::uuid[]);
    raise exception 'null_date_was_accepted';
  exception when others then
    if sqlerrm<>'availability_date_required' then raise; end if;
  end;

  begin
    perform * from public.preview_independent_marketplace_service_slots(
      current_date,array(select gen_random_uuid() from generate_series(1,31))
    );
    raise exception 'oversized_service_list_was_accepted';
  exception when others then
    if sqlerrm<>'invalid_service_id_list' then raise; end if;
  end;

  if (select count(*) from public.preview_independent_marketplace_service_slots(
    current_date,array[]::uuid[]
  ))<>0 then
    raise exception 'empty_service_list_should_return_no_rows';
  end if;
end $$;
