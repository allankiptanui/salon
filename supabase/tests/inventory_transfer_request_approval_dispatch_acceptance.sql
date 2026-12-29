-- Structural acceptance for inter-branch transfer request/approval/dispatch.
-- Execute only after applying the migration in an isolated database.
do $$
declare
  v_def text;
begin
  if to_regprocedure('private.inventory_request_transfer_v1(uuid,uuid,uuid,uuid,uuid,text,jsonb,text)') is null
     or to_regprocedure('private.inventory_approve_transfer_v1(uuid,uuid,text,text,text)') is null
     or to_regprocedure('private.inventory_dispatch_transfer_v1(uuid,uuid)') is null then
    raise exception 'inventory_transfer_rpc_missing';
  end if;
  select pg_get_functiondef('private.inventory_request_transfer_v1(uuid,uuid,uuid,uuid,uuid,text,jsonb,text)'::regprocedure) into v_def;
  if position('request_transfer' in v_def)=0 or position('receive_transfer' in v_def)=0
     or position('inventory_idempotency' in v_def)=0 or position('transfer.requested' in v_def)=0 then
    raise exception 'inventory_transfer_request_guards_missing';
  end if;
  select pg_get_functiondef('private.inventory_approve_transfer_v1(uuid,uuid,text,text,text)'::regprocedure) into v_def;
  if position('source_approved' in v_def)=0 or position('destination_approved' in v_def)=0
     or position('inventory_can_approve_v1' in v_def)=0
     or position('inventory_self_approval_forbidden' in v_def)=0
     or position('inventory_transfer_dual_reviewers_must_be_distinct' in v_def)=0 then
    raise exception 'inventory_transfer_dual_approval_guards_missing';
  end if;
  select pg_get_functiondef('private.inventory_dispatch_transfer_v1(uuid,uuid)'::regprocedure) into v_def;
  if position('FOR UPDATE' in upper(v_def))=0 or position('transfer_out' in v_def)=0
     or position('in_transit' in v_def)=0
     or position('inventory_transfer_insufficient_source_stock' in v_def)=0
     or position('WITH ORDINALITY' in upper(v_def))=0
     or position('ORDER BY X.ORDINAL' in upper(v_def))=0 then
    raise exception 'inventory_transfer_dispatch_guards_or_line_identity_missing';
  end if;

  select pg_get_functiondef('private.inventory_request_transfer_v1(uuid,uuid,uuid,uuid,uuid,text,jsonb,text)'::regprocedure) into v_def;
  if position('v_transit_custody_id' in v_def)=0
     or position('transfer:' in v_def)=0
     or position('inventory_custody_accounts' in v_def)=0 then
    raise exception 'inventory_transfer_dedicated_transit_custody_missing';
  end if;
end $$;
