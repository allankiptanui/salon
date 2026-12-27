-- Structural checks for wrong-item return corrective hardening.
do $$
declare v_sql text;
begin
  select pg_get_functiondef(to_regprocedure(
    'private.inventory_review_dispatch_wrong_item_return_v1(uuid,uuid,text,uuid,uuid,text)'
  )) into v_sql;
  if v_sql is null or position('p_decision is null' in v_sql)=0 then
    raise exception 'null return decision must fail closed';
  end if;
  select pg_get_functiondef(to_regprocedure(
    'private.inventory_confirm_wrong_item_return_receipt_v1(uuid,uuid,text,uuid,uuid,text)'
  )) into v_sql;
  if v_sql is null or position('inventory_wrong_item_return_independent_receipt_required' in v_sql)=0 then
    raise exception 'return receipt must be confirmed by an actor other than requester and dispatcher';
  end if;
end $$;
