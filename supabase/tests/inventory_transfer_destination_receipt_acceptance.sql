-- Structural acceptance for destination-side partial transfer receipt.
-- Execute only after applying all prerequisite inventory migrations in an isolated DB.
do $$
declare
  v_def text;
begin
  if to_regprocedure('private.inventory_receive_transfer_v1(uuid,uuid,uuid,uuid,uuid,uuid,jsonb,text)') is null
     or to_regprocedure('public.inventory_receive_transfer_v1(uuid,uuid,uuid,uuid,uuid,uuid,jsonb,text)') is null then
    raise exception 'inventory_transfer_receipt_rpc_missing';
  end if;

  select pg_get_functiondef(
    'private.inventory_receive_transfer_v1(uuid,uuid,uuid,uuid,uuid,uuid,jsonb,text)'::regprocedure
  ) into v_def;

  if position('receive_transfer' in v_def)=0
     or position('FOR UPDATE' in upper(v_def))=0
     or position('inventory_idempotency' in v_def)=0
     or position('inventory_transfer_receipt_exceeds_outstanding' in v_def)=0
     or position('transfer.receipt_recorded' in v_def)=0 then
    raise exception 'inventory_transfer_receipt_authorization_idempotency_or_outstanding_guard_missing';
  end if;

  if position('transfer_in' in v_def)=0
     or position('stock_condition' in v_def)=0
     or position('in_transit' in v_def)=0
     or position('inventory_branch_costing' in v_def)=0 then
    raise exception 'inventory_transfer_receipt_stock_or_costing_posting_missing';
  end if;

  if position('inventory_quality_events' in v_def)=0
     or position('wrong_item_description' in v_def)=0
     or position('damaged' in v_def)=0
     or position('expired' in v_def)=0
     or position('recalled' in v_def)=0
     or position('inventory_transfer_receipt_requires_expected_goods' in v_def)>0 then
    raise exception 'inventory_transfer_discrepancy_handling_missing';
  end if;

  if position('partially_received' in v_def)=0
     or position('reconciling' in v_def)=0
     or position('WITH ORDINALITY' in upper(v_def))=0
     or position('parent_header_id' in v_def)=0
     or position('posted_at' in v_def)=0 then
    raise exception 'inventory_transfer_partial_receipt_audit_lifecycle_missing';
  end if;
end $$;
