-- Structural acceptance checks for controlled wrong-item returns.
-- Not executed against PostgreSQL in this source-only reconciliation.
do $$
declare v_sql text;
begin
  select pg_get_constraintdef(oid) into v_sql
  from pg_constraint
  where conrelid='public.inventory_authorization_policies'::regclass
    and conname='inventory_authorization_policies_capability_check';
  if v_sql is null or position('approve_wrong_item_return' in v_sql)=0 then
    raise exception 'wrong-item return approval capability missing';
  end if;
  if to_regprocedure('private.inventory_submit_wrong_item_return_v1(uuid,uuid,text,text,text,text)') is null
     or to_regprocedure('private.inventory_review_dispatch_wrong_item_return_v1(uuid,uuid,text,uuid,uuid,text)') is null
     or to_regprocedure('private.inventory_confirm_wrong_item_return_receipt_v1(uuid,uuid,text,uuid,uuid,text)') is null then
    raise exception 'one or more wrong-item return RPCs are missing';
  end if;
  select pg_get_functiondef(to_regprocedure(
    'private.inventory_confirm_wrong_item_return_receipt_v1(uuid,uuid,text,uuid,uuid,text)'
  )) into v_sql;
  if position('wrong_item_return_dispatched' in v_sql)=0
     or position('wrong_item_return_received' in v_sql)=0
     or position('receive_transfer' in v_sql)=0
     or position('stock_condition' in v_sql)=0 then
    raise exception 'return receipt lacks dispatch, confirmation or stock custody controls';
  end if;
end $$;
