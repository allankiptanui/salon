-- Structural acceptance for identifying wrong items received on an inter-branch transfer.
-- Run only after the inventory foundation and this forward migration are applied
-- to an isolated database with the required authorization helpers.
do $$
declare
  v_fn regprocedure := to_regprocedure(
    'private.inventory_identify_transfer_wrong_item_v1(uuid,uuid,uuid,integer,uuid,uuid,uuid,uuid,text,text)'
  );
  v_def text;
begin
  if v_fn is null then
    raise exception 'inventory_wrong_item_identification_rpc_missing';
  end if;
  v_def:=lower(pg_get_functiondef(v_fn));

  if position('security definer' in v_def)=0
     or position('set search_path' in v_def)=0
     or position('auth.uid()' in v_def)=0
     or position('for update' in v_def)=0
     or position('receive_transfer' in v_def)=0
     or position('report_quality_issue' in v_def)=0 then
    raise exception 'inventory_wrong_item_actor_or_branch_authorization_missing';
  end if;

  if position('transfer.receipt_recorded' in v_def)=0
     or position('wrong_item_quantity' in v_def)=0
     or position('wrong_item_description' in v_def)=0
     or position('actual_variant_id' in v_def)=0
     or position('inventory_wrong_item_actual_identity_matches_expected' in v_def)=0
     or position('tracking_mode=''batch''' in v_def)=0
     or position('inventory_wrong_item_serial_tracking_unsupported' in v_def)=0
     or position('inventory_wrong_item_already_identified' in v_def)=0 then
    raise exception 'inventory_wrong_item_receipt_identity_validation_missing';
  end if;

  if position('inventory_idempotency' in v_def)=0
     or position('request_sha256' in v_def)=0
     or position('inventory_idempotency_payload_mismatch' in v_def)=0 then
    raise exception 'inventory_wrong_item_idempotency_missing';
  end if;

  if position('inventory_locations' in v_def)=0
     or position('location_type=''quarantine''' in v_def)=0
     or position('account_type=''quarantine''' in v_def)=0
     or position('stock_condition' in v_def)=0
     or position('''quarantined''' in v_def)=0 then
    raise exception 'inventory_wrong_item_quarantine_custody_missing';
  end if;

  if position('inventory_stock_balances' in v_def)=0
     or position('inventory_movement_lines' in v_def)=0
     or position('line_action' in v_def)=0
     or position('inventory_quality_events' in v_def)=0
     or position('ownership_state' in v_def)=0
     or position('costing_state' in v_def)=0
     or position('transfer.wrong_item_identified' in v_def)=0 then
    raise exception 'inventory_wrong_item_stock_fact_or_audit_missing';
  end if;

  if position('inventory_branch_costing' in v_def)>0
     or position('stock_condition=''usable''' in v_def)>0 then
    raise exception 'inventory_wrong_item_must_not_become_usable_or_costed';
  end if;
end $$;
