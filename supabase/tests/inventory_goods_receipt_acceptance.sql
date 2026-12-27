do $$
declare
  d text;
begin
  if to_regprocedure('public.inventory_receive_delivery_v1(uuid,uuid,uuid,uuid,text,text,jsonb,text)') is null
     or to_regprocedure('private.inventory_receive_delivery_v1(uuid,uuid,uuid,uuid,text,text,jsonb,text)') is null then
    raise exception 'inventory_goods_receipt_rpc_missing';
  end if;

  select pg_get_functiondef(
    'private.inventory_receive_delivery_v1(uuid,uuid,uuid,uuid,text,text,jsonb,text)'::regprocedure
  ) into d;

  if position('receive_delivery' in lower(d))=0
     or position('inventory_idempotency' in lower(d))=0
     or position('request_sha256' in lower(d))=0
     or position('inventory_movement_headers' in lower(d))=0
     or position('inventory_movement_lines' in lower(d))=0
     or position('inventory_batches' in lower(d))=0
     or position('tracking_mode' in lower(d))=0
     or position('inventory_stock_balances' in lower(d))=0
     or position('inventory_branch_costing' in lower(d))=0
     or position('inventory_price_history' in lower(d))=0
     or position('inventory_control_events' in lower(d))=0
     or position('inventory_serial_tracking_not_yet_supported' in lower(d))=0 then
    raise exception 'inventory_goods_receipt_guards_missing';
  end if;

  if has_table_privilege('authenticated','public.inventory_stock_balances','INSERT')
     or has_table_privilege('authenticated','public.inventory_stock_balances','UPDATE')
     or has_table_privilege('authenticated','public.inventory_stock_balances','DELETE') then
    raise exception 'inventory_stock_balance_direct_write_must_remain_revoked';
  end if;
end $$;
