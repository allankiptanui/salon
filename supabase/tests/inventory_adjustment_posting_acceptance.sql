do $$
declare
  d text;
begin
  if to_regprocedure('public.inventory_post_approved_adjustment_v1(uuid,uuid)') is null
     or to_regprocedure('private.inventory_post_approved_adjustment_v1(uuid,uuid)') is null then
    raise exception 'inventory_adjustment_posting_rpc_missing';
  end if;

  select pg_get_functiondef(
    'private.inventory_post_approved_adjustment_v1(uuid,uuid)'::regprocedure
  ) into d;

  if position('for update' in lower(d)) = 0
     or position('posted_at' in lower(d)) = 0
     or position('lifecycle_state' in lower(d)) = 0
     or position('inventory_stock_balances' in lower(d)) = 0
     or position('quantity_on_hand >= v_line.quantity_base' in lower(d)) = 0
     or position('inventory_control_events' in lower(d)) = 0
     or position('has_inventory_capability_v1' in lower(d)) = 0
     or position('inventory_adjustment_insufficient_stock' in lower(d)) = 0 then
    raise exception 'inventory_adjustment_posting_guards_missing';
  end if;

  if not exists (
    select 1 from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'private'
      and p.proname = 'inventory_post_approved_adjustment_v1'
      and has_function_privilege('authenticated', p.oid, 'EXECUTE')
  ) then
    raise exception 'inventory_adjustment_posting_authenticated_execute_missing';
  end if;

  if has_table_privilege('authenticated', 'public.inventory_stock_balances', 'INSERT')
     or has_table_privilege('authenticated', 'public.inventory_stock_balances', 'UPDATE')
     or has_table_privilege('authenticated', 'public.inventory_stock_balances', 'DELETE') then
    raise exception 'inventory_stock_balance_direct_write_must_remain_revoked';
  end if;
end $$;
