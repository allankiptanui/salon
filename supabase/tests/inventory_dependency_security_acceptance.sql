-- Structural dependency/security acceptance for the complete inventory migration chain.
-- Run only after applying the inventory migrations to an isolated PostgreSQL database.
-- This file performs assertions only; it creates no fixtures and mutates no rows.

do $$
declare
  v_table text;
  v_fn regprocedure;
  v_def text;
  v_expected text[] := array[
    'inventory_units','inventory_categories','inventory_products','inventory_variants',
    'inventory_packaging','inventory_barcodes','inventory_price_history','inventory_locations',
    'inventory_custody_accounts','inventory_batches','inventory_quality_events',
    'inventory_movement_headers','inventory_movement_lines','inventory_stock_balances',
    'inventory_idempotency','inventory_branch_costing','inventory_control_events'
  ];
  v_public_functions text[] := array[
    'public.has_inventory_capability_v1(uuid,uuid,text)',
    'public.inventory_can_approve_v1(uuid,uuid,text,uuid,bigint)',
    'public.inventory_owner_update_authorization_policy_v1(uuid,text,text[],bigint,boolean)',
    'public.inventory_request_adjustment_v1(uuid,uuid,text,jsonb,text)',
    'public.inventory_review_adjustment_v1(uuid,uuid,text,text)',
    'public.inventory_post_approved_adjustment_v1(uuid,uuid)',
    'public.inventory_receive_delivery_v1(uuid,uuid,uuid,uuid,text,text,jsonb,text)',
    'public.inventory_request_transfer_v1(uuid,uuid,uuid,uuid,uuid,text,jsonb,text)',
    'public.inventory_approve_transfer_v1(uuid,uuid,text,text,text)',
    'public.inventory_dispatch_transfer_v1(uuid,uuid)',
    'public.inventory_receive_transfer_v1(uuid,uuid,uuid,uuid,uuid,uuid,jsonb,text)',
    'public.inventory_submit_transfer_reconciliation_v1(uuid,uuid,jsonb,text,text)',
    'public.inventory_approve_transfer_reconciliation_v1(uuid,uuid,text,text,text)',
    'public.inventory_submit_quarantine_disposition_v1(uuid,uuid,jsonb,text,text)',
    'public.inventory_review_quarantine_disposition_v1(uuid,uuid,text,text)',
    'public.inventory_identify_transfer_wrong_item_v1(uuid,uuid,uuid,integer,uuid,uuid,uuid,uuid,text,text)',
    'public.inventory_submit_wrong_item_acceptance_v1(uuid,uuid,text,date,bigint,text,text)',
    'public.inventory_review_wrong_item_acceptance_v1(uuid,uuid,text,uuid,uuid,text)',
    'public.inventory_submit_wrong_item_return_v1(uuid,uuid,text,text,text,text)',
    'public.inventory_review_dispatch_wrong_item_return_v1(uuid,uuid,text,uuid,uuid,text)',
    'public.inventory_confirm_wrong_item_return_receipt_v1(uuid,uuid,text,uuid,uuid,text)'
  ];
  v_signature text;
  v_constraint text;
  v_expected_constraints text[] := array[
    'inventory_locations_branch_fk',
    'inventory_custody_accounts_branch_fk',
    'inventory_custody_accounts_location_fk',
    'inventory_custody_accounts_shape_chk',
    'inventory_movement_headers_branch_fk',
    'inventory_movement_headers_source_branch_fk',
    'inventory_movement_headers_destination_branch_fk',
    'inventory_movement_headers_parent_fk',
    'inventory_movement_headers_movement_type_check',
    'inventory_movement_headers_lifecycle_state_check',
    'inventory_movement_headers_transfer_chk',
    'inventory_movement_lines_header_fk',
    'inventory_movement_lines_variant_fk',
    'inventory_movement_lines_batch_variant_fk',
    'inventory_movement_lines_source_location_fk',
    'inventory_movement_lines_destination_location_fk',
    'inventory_movement_lines_source_custody_fk',
    'inventory_movement_lines_destination_custody_fk',
    'inventory_movement_lines_source_shape_chk',
    'inventory_movement_lines_destination_shape_chk',
    'inventory_stock_balances_location_fk',
    'inventory_stock_balances_custody_fk',
    'inventory_stock_balances_variant_fk',
    'inventory_stock_balances_batch_variant_fk'
  ];
begin
  foreach v_table in array v_expected loop
    if to_regclass('public.'||v_table) is null then
      raise exception 'inventory_required_table_missing:%',v_table;
    end if;
    if not (select c.relrowsecurity from pg_class c where c.oid=to_regclass('public.'||v_table)) then
      raise exception 'inventory_rls_not_enabled:%',v_table;
    end if;
    if has_table_privilege('anon','public.'||v_table,'SELECT')
       or has_table_privilege('anon','public.'||v_table,'INSERT')
       or has_table_privilege('anon','public.'||v_table,'UPDATE')
       or has_table_privilege('anon','public.'||v_table,'DELETE')
       or has_table_privilege('authenticated','public.'||v_table,'SELECT')
       or has_table_privilege('authenticated','public.'||v_table,'INSERT')
       or has_table_privilege('authenticated','public.'||v_table,'UPDATE')
       or has_table_privilege('authenticated','public.'||v_table,'DELETE') then
      raise exception 'inventory_browser_table_privilege_leak:%',v_table;
    end if;
    if not has_table_privilege('service_role','public.'||v_table,'SELECT') then
      raise exception 'inventory_service_read_grant_missing:%',v_table;
    end if;
  end loop;

  if to_regclass('public.inventory_authorization_policies') is null
     or not (select c.relrowsecurity from pg_class c
             where c.oid=to_regclass('public.inventory_authorization_policies')) then
    raise exception 'inventory_authorization_policy_table_or_rls_missing';
  end if;
  if has_table_privilege('anon','public.inventory_authorization_policies','SELECT')
     or has_table_privilege('authenticated','public.inventory_authorization_policies','SELECT')
     or has_table_privilege('service_role','public.inventory_authorization_policies','SELECT') then
    raise exception 'inventory_authorization_policy_direct_read_must_remain_revoked';
  end if;

  foreach v_constraint in array v_expected_constraints loop
    if not exists (select 1 from pg_constraint where conname=v_constraint) then
      raise exception 'inventory_required_constraint_missing:%',v_constraint;
    end if;
  end loop;

  if to_regclass('public.inventory_usable_stock_v1') is null then
    raise exception 'inventory_usable_stock_view_missing';
  end if;
  if has_table_privilege('authenticated','public.inventory_usable_stock_v1','SELECT')
     or not has_table_privilege('service_role','public.inventory_usable_stock_v1','SELECT') then
    raise exception 'inventory_usable_stock_view_acl_mismatch';
  end if;

  if not has_schema_privilege('authenticated','private','USAGE') then
    raise exception 'authenticated_private_schema_usage_missing';
  end if;

  foreach v_signature in array v_public_functions loop
    v_fn:=to_regprocedure(v_signature);
    if v_fn is null then
      raise exception 'inventory_public_rpc_missing:%',v_signature;
    end if;
    if not has_function_privilege('authenticated',v_fn,'EXECUTE') then
      raise exception 'inventory_authenticated_rpc_execute_missing:%',v_signature;
    end if;
    if has_function_privilege('anon',v_fn,'EXECUTE')
       or exists (
         select 1
         from pg_proc p
         cross join lateral aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a
         where p.oid=v_fn and a.grantee=0 and a.privilege_type='EXECUTE'
       ) then
      raise exception 'inventory_unauthenticated_rpc_execute_leak:%',v_signature;
    end if;
  end loop;

  v_fn:=to_regprocedure('private.inventory_confirm_wrong_item_return_receipt_v1(uuid,uuid,text,uuid,uuid,text)');
  v_def:=lower(pg_get_functiondef(v_fn));
  if position('inventory_wrong_item_return_independent_receipt_required' in v_def)=0
     or position('inventory_wrong_item_return_dispatch_not_open' in v_def)=0
     or position('lifecycle_state=''dispatched''' in v_def)=0 then
    raise exception 'inventory_wrong_item_return_receipt_lifecycle_controls_missing';
  end if;
end $$;
