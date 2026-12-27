-- Structural acceptance for closing the original wrong-item return dispatch.
-- Run after the inventory foundation and return migrations in an isolated PostgreSQL database.
do $$
declare
  v_fn regprocedure := to_regprocedure(
    'private.inventory_confirm_wrong_item_return_receipt_v1(uuid,uuid,text,uuid,uuid,text)'
  );
  v_def text;
begin
  if v_fn is null then
    raise exception 'inventory_wrong_item_return_receipt_rpc_missing';
  end if;

  v_def:=lower(pg_get_functiondef(v_fn));
  if position('inventory_wrong_item_return_independent_receipt_required' in v_def)=0
     or position('v_actor=v_dispatch.actor_id' in v_def)=0
     or position('v_actor=v_request.actor_id' in v_def)=0 then
    raise exception 'inventory_wrong_item_return_independent_receipt_guard_missing';
  end if;

  if position('id=(v_dispatch.metadata->>''movement_id'')::uuid' in v_def)=0
     or position('lifecycle_state=''dispatched''' in v_def)=0
     or position('lifecycle_state=''completed''' in v_def)=0
     or position('inventory_wrong_item_return_dispatch_not_open' in v_def)=0 then
    raise exception 'original_return_dispatch_must_close_atomically_on_receipt';
  end if;

  if position('posted_at is null' in v_def)=0
     or position('get diagnostics v_rows=row_count' in v_def)=0 then
    raise exception 'original_return_dispatch_closure_must_be_guarded_and_exactly_one_row';
  end if;
end $$;
