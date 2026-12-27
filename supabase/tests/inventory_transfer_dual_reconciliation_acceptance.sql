-- Structural acceptance for independent dual-branch transfer reconciliation.
do $$
declare v_submit text; v_approve text;
begin
 if to_regprocedure('private.inventory_submit_transfer_reconciliation_v1(uuid,uuid,jsonb,text,text)') is null
 or to_regprocedure('private.inventory_approve_transfer_reconciliation_v1(uuid,uuid,text,text,text)') is null then
   raise exception 'inventory_transfer_reconciliation_rpc_missing';
 end if;
 select pg_get_functiondef('private.inventory_submit_transfer_reconciliation_v1(uuid,uuid,jsonb,text,text)'::regprocedure) into v_submit;
 select pg_get_functiondef('private.inventory_approve_transfer_reconciliation_v1(uuid,uuid,text,text,text)'::regprocedure) into v_approve;
 if position('approve_transfer' in v_submit)=0 or position('inventory_idempotency' in v_submit)=0
 or position('inventory_transfer_writeoff_must_match_full_shortage' in v_submit)=0
 or position('inventory_transfer_all_shortages_must_be_reconciled' in v_submit)=0
 or position('transfer.reconciliation_submitted' in v_submit)=0 then
   raise exception 'transfer_reconciliation_submission_guards_missing';
 end if;
 if position('source' in v_approve)=0 or position('destination' in v_approve)=0
 or position('inventory_transfer_operational_actor_cannot_reconcile' in v_approve)=0
 or position('inventory_transfer_dual_reviewers_must_be_distinct' in v_approve)=0
 or position('inventory_transfer_reconciliation_previously_rejected' in v_approve)=0
 or position('transfer.reconciliation_posted' in v_approve)=0
 or position('FOR UPDATE' in upper(v_approve))=0 then
   raise exception 'transfer_reconciliation_dual_review_or_independence_missing';
 end if;
 if position('inventory_stock_balances' in v_approve)=0
 or position('in_transit' in v_approve)=0
 or position('line_action' in v_approve)=0
 or position('inventory_quality_events' in v_approve)=0 then
   raise exception 'transfer_reconciliation_stock_writeoff_audit_missing';
 end if;
end $$;
