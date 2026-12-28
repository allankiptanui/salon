-- Structural acceptance for controlled quarantine disposition.
-- Run only after the inventory foundation and quarantine migration are applied
-- to an isolated database with the required inventory authorization functions.
do $$
declare
  v_submit regprocedure := to_regprocedure(
    'private.inventory_submit_quarantine_disposition_v1(uuid,uuid,jsonb,text,text)'
  );
  v_review regprocedure := to_regprocedure(
    'private.inventory_review_quarantine_disposition_v1(uuid,uuid,text,text)'
  );
  v_submit_def text;
  v_review_def text;
begin
  if v_submit is null or v_review is null then
    raise exception 'inventory_quarantine_disposition_rpc_missing';
  end if;

  v_submit_def:=lower(pg_get_functiondef(v_submit));
  v_review_def:=lower(pg_get_functiondef(v_review));

  if position('security definer' in v_submit_def)=0
     or position('set search_path' in v_submit_def)=0
     or position('auth.uid()' in v_submit_def)=0
     or position('report_quality_issue' in v_submit_def)=0
     or position('inventory_idempotency' in v_submit_def)=0
     or position('request_sha256' in v_submit_def)=0
     or position('for update' in v_submit_def)=0 then
    raise exception 'inventory_quarantine_submission_security_or_idempotency_missing';
  end if;

  if position('release' in v_submit_def)=0
     or position('dispose' in v_submit_def)=0
     or position('inspection_result' in v_submit_def)=0
     or position('inventory_quarantine_release_blocked' in v_submit_def)=0
     or position('inventory_quarantine_quality_event_quantity_exceeded' in v_submit_def)=0
     or position('inventory_quarantine_duplicate_quality_event' in v_submit_def)=0
     or position('group by lower' in v_submit_def)=0
     or position('inventory_quarantine_release_custody_invalid' in v_submit_def)=0 then
    raise exception 'inventory_quarantine_submission_validation_missing';
  end if;

  if position('security definer' in v_review_def)=0
     or position('auth.uid()' in v_review_def)=0
     or position('for update' in v_review_def)=0
     or position('v_actor=v_request.actor_id' in v_review_def)=0
     or position('inventory_can_approve_v1' in v_review_def)=0
     or position('p_decision is null' in v_review_def)=0
     or position('release_quarantine' in v_review_def)=0
     or position('writeoff_stock' in v_review_def)=0 then
    raise exception 'inventory_quarantine_independent_approval_missing';
  end if;

  if position('inventory_stock_balances' in v_review_def)=0
     or position('quantity_on_hand-v_quantity' in v_review_def)=0
     or position('release_quarantine' in v_review_def)=0
     or position('writeoff' in v_review_def)=0
     or position('inventory_movement_lines' in v_review_def)=0
     or position('inventory_quality_events' in v_review_def)=0
     or position('quarantine.disposition_posted' in v_review_def)=0
     or position('inventory_branch_costing' in v_review_def)=0
     or position('quantity_costed-v_quantity' in v_review_def)=0 then
    raise exception 'inventory_quarantine_atomic_posting_or_audit_missing';
  end if;

  if position('recalled_at is not null' in v_review_def)=0
     or position('v_batch.expires_on<current_date' in v_review_def)=0
     or position('inventory_quarantine_batch_not_releasable' in v_review_def)=0
     or position('for update' in v_review_def)=0 then
    raise exception 'inventory_quarantine_expiry_recall_release_guard_missing';
  end if;
end $$;
