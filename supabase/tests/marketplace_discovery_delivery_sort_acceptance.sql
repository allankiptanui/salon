-- Phase 2B discovery RPC acceptance. Run against the Lilland Salon project.
do $$
declare
  v_oid oid;
begin
  select p.oid into v_oid
  from pg_proc p
  join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='public'
    and p.proname='search_independent_marketplace_discovery'
    and pg_get_function_identity_arguments(p.oid) =
      'p_query text, p_category text, p_latitude double precision, p_longitude double precision, p_radius_meters integer, p_min_price_minor bigint, p_max_price_minor bigint, p_delivery_mode text, p_sort_by text, p_limit integer, p_offset integer';

  if v_oid is null then raise exception 'discovery_rpc_missing'; end if;
  if (select prosecdef from pg_proc where oid=v_oid) then
    raise exception 'discovery_rpc_must_not_be_security_definer';
  end if;
  if not has_function_privilege('anon',v_oid,'EXECUTE')
     or not has_function_privilege('authenticated',v_oid,'EXECUTE') then
    raise exception 'discovery_rpc_grants_missing';
  end if;
  if exists (
    select 1 from pg_proc p, lateral aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) acl
    where p.oid=v_oid and acl.grantee=0 and acl.privilege_type='EXECUTE'
  ) then
    raise exception 'public_role_must_not_have_direct_execute';
  end if;
end $$;

do $$
begin
  begin
    perform * from public.search_independent_marketplace_discovery(p_delivery_mode=>'invalid');
    raise exception 'invalid_delivery_mode_was_accepted';
  exception when others then
    if sqlerrm <> 'invalid_delivery_mode' then raise; end if;
  end;
  begin
    perform * from public.search_independent_marketplace_discovery(p_sort_by=>'random');
    raise exception 'invalid_sort_order_was_accepted';
  exception when others then
    if sqlerrm <> 'invalid_sort_order' then raise; end if;
  end;
end $$;
