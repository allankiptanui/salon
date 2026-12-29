-- Application mutation endpoints must use authenticated SECURITY INVOKER wrappers.
-- The underlying SECURITY DEFINER functions remain private and are not public APIs.
do $$
declare
  item record;
  public_oid oid;
  private_oid oid;
begin
  for item in
    select * from (values
      ('inventory_receive_delivery_v1','uuid,uuid,uuid,uuid,text,text,jsonb,text'),
      ('inventory_request_adjustment_v1','uuid,uuid,text,jsonb,text'),
      ('inventory_review_adjustment_v1','uuid,uuid,text,text'),
      ('inventory_post_approved_adjustment_v1','uuid,uuid')
    ) as functions(name, signature)
  loop
    public_oid := to_regprocedure('public.'||item.name||'('||item.signature||')');
    private_oid := to_regprocedure('private.'||item.name||'('||item.signature||')');
    if public_oid is null or private_oid is null then
      raise exception 'inventory_mutation_rpc_missing:%', item.name;
    end if;

    if (select prosecdef from pg_proc where oid=public_oid) then
      raise exception 'inventory_public_rpc_must_be_security_invoker:%', item.name;
    end if;
    if not (select prosecdef from pg_proc where oid=private_oid) then
      raise exception 'inventory_private_rpc_must_be_security_definer:%', item.name;
    end if;
    if not has_function_privilege('authenticated',public_oid,'EXECUTE')
       or has_function_privilege('anon',public_oid,'EXECUTE')
       or has_function_privilege('service_role',public_oid,'EXECUTE') then
      raise exception 'inventory_public_rpc_acl_invalid:%', item.name;
    end if;
    if not has_function_privilege('authenticated',private_oid,'EXECUTE')
       or has_function_privilege('anon',private_oid,'EXECUTE')
       or has_function_privilege('service_role',private_oid,'EXECUTE') then
      raise exception 'inventory_private_rpc_acl_invalid:%', item.name;
    end if;
    if not exists (
      select 1 from pg_proc p
      where p.oid=public_oid and coalesce(p.proconfig,'{}') @> array['search_path=""']
    ) or not exists (
      select 1 from pg_proc p
      where p.oid=private_oid and coalesce(p.proconfig,'{}') @> array['search_path=""']
    ) then
      raise exception 'inventory_rpc_search_path_not_pinned:%', item.name;
    end if;
  end loop;

  if has_table_privilege('authenticated','public.inventory_movement_headers','INSERT')
     or has_table_privilege('authenticated','public.inventory_movement_headers','UPDATE')
     or has_table_privilege('authenticated','public.inventory_movement_headers','DELETE')
     or has_table_privilege('authenticated','public.inventory_movement_lines','INSERT')
     or has_table_privilege('authenticated','public.inventory_movement_lines','UPDATE')
     or has_table_privilege('authenticated','public.inventory_movement_lines','DELETE')
     or has_table_privilege('authenticated','public.inventory_stock_balances','INSERT')
     or has_table_privilege('authenticated','public.inventory_stock_balances','UPDATE')
     or has_table_privilege('authenticated','public.inventory_stock_balances','DELETE')
     or has_table_privilege('authenticated','public.inventory_control_events','INSERT')
     or has_table_privilege('authenticated','public.inventory_control_events','UPDATE')
     or has_table_privilege('authenticated','public.inventory_control_events','DELETE')
     or has_table_privilege('authenticated','public.inventory_batches','INSERT')
     or has_table_privilege('authenticated','public.inventory_batches','UPDATE')
     or has_table_privilege('authenticated','public.inventory_batches','DELETE')
     or has_table_privilege('authenticated','public.inventory_idempotency','INSERT')
     or has_table_privilege('authenticated','public.inventory_idempotency','UPDATE')
     or has_table_privilege('authenticated','public.inventory_idempotency','DELETE')
     or has_table_privilege('authenticated','public.inventory_branch_costing','INSERT')
     or has_table_privilege('authenticated','public.inventory_branch_costing','UPDATE')
     or has_table_privilege('authenticated','public.inventory_branch_costing','DELETE')
     or has_table_privilege('authenticated','public.inventory_price_history','INSERT')
     or has_table_privilege('authenticated','public.inventory_price_history','UPDATE')
     or has_table_privilege('authenticated','public.inventory_price_history','DELETE')
     or has_table_privilege('authenticated','public.inventory_quality_events','INSERT')
     or has_table_privilege('authenticated','public.inventory_quality_events','UPDATE')
     or has_table_privilege('authenticated','public.inventory_quality_events','DELETE') then
    raise exception 'inventory_direct_table_mutation_must_remain_revoked';
  end if;
end $$;
