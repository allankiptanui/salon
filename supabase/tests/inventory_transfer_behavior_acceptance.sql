-- Behavioural acceptance for a cross-branch stock transfer.
-- Scenario: Rongai dispatches 8 shampoo units to Kilimani. Kilimani receives
-- 6 usable units and 1 damaged unit; the final unit remains in accountable
-- in-transit custody pending a later shortage reconciliation.
-- All tenant fixtures and inventory changes are rolled back.

begin;

insert into auth.users(id) values
 ('50000000-0000-4000-8000-000000000001'),
 ('50000000-0000-4000-8000-000000000002'),
 ('50000000-0000-4000-8000-000000000003'),
 ('50000000-0000-4000-8000-000000000021'),
 ('50000000-0000-4000-8000-000000000022'),
 ('50000000-0000-4000-8000-000000000023');

insert into public.profiles(id,email,full_name,role) values
 ('50000000-0000-4000-8000-000000000001','transfer-owner@ci.invalid','Transfer Requesting Owner','admin'),
 ('50000000-0000-4000-8000-000000000002','transfer-source-admin@ci.invalid','Rongai Transfer Admin','admin'),
 ('50000000-0000-4000-8000-000000000003','transfer-destination-admin@ci.invalid','Kilimani Transfer Admin','admin'),
 ('50000000-0000-4000-8000-000000000021','transfer-reconciliation-source@ci.invalid','Rongai Reconciliation Reviewer','admin'),
 ('50000000-0000-4000-8000-000000000022','transfer-reconciliation-destination@ci.invalid','Kilimani Reconciliation Reviewer','admin'),
 ('50000000-0000-4000-8000-000000000023','transfer-reconciliation-submitter@ci.invalid','Transfer Reconciliation Officer','admin');

insert into public.salon_branches(id,salon_id,name,code,is_primary)
values ('50000000-0000-4000-8000-000000000004',
 '10000000-0000-4000-8000-000000000001','Kilimani','KILIMANI',false);

insert into public.salon_memberships(salon_id,user_id,role) values
 ('10000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000001','owner'),
 ('10000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000002','admin'),
 ('10000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000003','admin'),
 ('10000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000021','admin'),
 ('10000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000022','admin'),
 ('10000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000023','admin');

insert into public.salon_branch_assignments(salon_id,branch_id,user_id,assigned_by,active) values
 ('10000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000002',
  '50000000-0000-4000-8000-000000000002','50000000-0000-4000-8000-000000000001',true),
 -- The source reviewer is deliberately assigned to both branches so the
 -- database-level distinct-reviewer guard is exercised, not just capability denial.
 ('10000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000004',
  '50000000-0000-4000-8000-000000000002','50000000-0000-4000-8000-000000000001',true),
 ('10000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000004',
  '50000000-0000-4000-8000-000000000003','50000000-0000-4000-8000-000000000001',true),
 ('10000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000002','50000000-0000-4000-8000-000000000021','50000000-0000-4000-8000-000000000001',true),
 ('10000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000004','50000000-0000-4000-8000-000000000022','50000000-0000-4000-8000-000000000001',true),
 ('10000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000002','50000000-0000-4000-8000-000000000023','50000000-0000-4000-8000-000000000001',true),
 ('10000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000004','50000000-0000-4000-8000-000000000023','50000000-0000-4000-8000-000000000001',true);

insert into public.inventory_units(id,salon_id,code,label,dimension,precision_scale)
values ('50000000-0000-4000-8000-000000000010',
 '10000000-0000-4000-8000-000000000001','each','Each','count',0);

insert into public.inventory_products(id,salon_id,name,product_type,created_by,updated_by)
values ('50000000-0000-4000-8000-000000000011',
 '10000000-0000-4000-8000-000000000001','CI Transfer Shampoo','retail',
 '50000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000001');

insert into public.inventory_variants(id,salon_id,product_id,sku,name,base_unit_id,tracking_mode)
values ('50000000-0000-4000-8000-000000000012',
 '10000000-0000-4000-8000-000000000001',
 '50000000-0000-4000-8000-000000000011','CI-TRANSFER-SHAMPOO','Shampoo 500ml',
 '50000000-0000-4000-8000-000000000010','none');

insert into public.inventory_locations(id,salon_id,branch_id,code,name,location_type) values
 ('50000000-0000-4000-8000-000000000013','10000000-0000-4000-8000-000000000001',
  '10000000-0000-4000-8000-000000000002','TRANSFER-STORE','Rongai Transfer Store','stockroom'),
 ('50000000-0000-4000-8000-000000000014','10000000-0000-4000-8000-000000000001',
  '10000000-0000-4000-8000-000000000002','TRANSIT-STORE','Rongai Transit Custody','stockroom'),
 ('50000000-0000-4000-8000-000000000015','10000000-0000-4000-8000-000000000001',
  '50000000-0000-4000-8000-000000000004','KILIMANI-RECEIVE','Kilimani Receiving Bay','receiving'),
 ('50000000-0000-4000-8000-000000000016','10000000-0000-4000-8000-000000000001',
  '50000000-0000-4000-8000-000000000004','KILIMANI-QUARANTINE','Kilimani Quarantine','quarantine');

insert into public.inventory_custody_accounts(id,salon_id,branch_id,location_id,account_type,custodian_user_id,external_reference) values
 ('50000000-0000-4000-8000-000000000017','10000000-0000-4000-8000-000000000001',
  '10000000-0000-4000-8000-000000000002','50000000-0000-4000-8000-000000000013','location',null,'department:rongai-store'),
 ('50000000-0000-4000-8000-000000000018','10000000-0000-4000-8000-000000000001',
  '10000000-0000-4000-8000-000000000002','50000000-0000-4000-8000-000000000014','in_transit',
  '50000000-0000-4000-8000-000000000002','named-transporter:rongai-dispatch'),
 ('50000000-0000-4000-8000-000000000019','10000000-0000-4000-8000-000000000001',
  '50000000-0000-4000-8000-000000000004','50000000-0000-4000-8000-000000000015','location',null,'department:kilimani-receiving'),
 ('50000000-0000-4000-8000-000000000020','10000000-0000-4000-8000-000000000001',
  '50000000-0000-4000-8000-000000000004','50000000-0000-4000-8000-000000000016','quarantine',null,'department:kilimani-quality');

set local role authenticated;
select set_config('request.jwt.claim.sub','50000000-0000-4000-8000-000000000001',true);

-- Opening stock: 8 units received at Rongai at KES 1,500 per unit.
select public.inventory_receive_delivery_v1(
 '10000000-0000-4000-8000-000000000001',
 '10000000-0000-4000-8000-000000000002',
 '50000000-0000-4000-8000-000000000013',
 '50000000-0000-4000-8000-000000000017',
 'SUPPLIER-TRANSFER-CI-001','Opening stock for transfer acceptance',
 '[{"variant_id":"50000000-0000-4000-8000-000000000012","quantity":8,"unit_cost_minor":1500}]'::jsonb,
 'ci-transfer-opening-key-001'
);

-- Owner requests transfer; the request does not move stock.
do $request_transfer$
declare v_result jsonb;
begin
 v_result:=public.inventory_request_transfer_v1(
  '10000000-0000-4000-8000-000000000001',
  '10000000-0000-4000-8000-000000000002',
  '50000000-0000-4000-8000-000000000004',
  '50000000-0000-4000-8000-000000000014',
  '50000000-0000-4000-8000-000000000018',
  'Replenish Kilimani salon shampoo stock',
  '[{"variant_id":"50000000-0000-4000-8000-000000000012","quantity_base":8,
    "source_location_id":"50000000-0000-4000-8000-000000000013",
    "source_custody_account_id":"50000000-0000-4000-8000-000000000017",
    "destination_location_id":"50000000-0000-4000-8000-000000000015",
    "destination_custody_account_id":"50000000-0000-4000-8000-000000000019"}]'::jsonb,
  'ci-transfer-request-key-001'
 );
 if v_result->>'state'<>'requested' then raise exception 'transfer_request_state_invalid'; end if;
 if nullif(v_result->>'movement_id','') is null then raise exception 'transfer_request_movement_id_missing'; end if;
 perform set_config('lilland.transfer_movement_id',v_result->>'movement_id',true);
 perform set_config('lilland.transfer_transit_custody_id',v_result->>'transit_custody_account_id',true);
 if nullif(v_result->>'transit_custody_account_id','') is null
   or (v_result->>'transit_custody_account_id')::uuid='50000000-0000-4000-8000-000000000018'::uuid then
   raise exception 'transfer_dedicated_transit_custody_not_created';
 end if;
end
$request_transfer$;

-- Source and destination managers approve independently; neither is requester.
select set_config('request.jwt.claim.sub','50000000-0000-4000-8000-000000000002',true);
do $source_approval$
declare v_result jsonb; v_id uuid:=current_setting('lilland.transfer_movement_id',true)::uuid;
begin
 v_result:=public.inventory_approve_transfer_v1(
  '10000000-0000-4000-8000-000000000001',v_id,'source','approve',
  'Rongai confirms available stock and dispatch readiness');
 if v_result->>'state'<>'awaiting_other_branch' then raise exception 'transfer_source_approval_state_invalid'; end if;
 -- The same actor has capability at both branches, but may not satisfy both
 -- independent approval sides for one transfer.
 begin
  perform public.inventory_approve_transfer_v1(
   '10000000-0000-4000-8000-000000000001',v_id,'destination','approve',
   'Attempted same-person dual approval');
  raise exception 'transfer_same_person_dual_approval_was_accepted';
 exception when sqlstate '42501' then
  if sqlerrm<>'inventory_transfer_dual_reviewers_must_be_distinct' then raise; end if;
 end;
end
$source_approval$;

select set_config('request.jwt.claim.sub','50000000-0000-4000-8000-000000000003',true);
do $destination_approval$
declare v_result jsonb; v_id uuid:=current_setting('lilland.transfer_movement_id',true)::uuid;
begin
 v_result:=public.inventory_approve_transfer_v1(
  '10000000-0000-4000-8000-000000000001',v_id,'destination','approve',
  'Kilimani confirms receiving capacity and destination accountability');
 if v_result->>'state'<>'approved' then raise exception 'transfer_dual_approval_state_invalid'; end if;
end
$destination_approval$;

-- Source admin dispatches. A retry must not move the stock twice.
select set_config('request.jwt.claim.sub','50000000-0000-4000-8000-000000000002',true);
do $dispatch_transfer$
declare v_result jsonb; v_id uuid:=current_setting('lilland.transfer_movement_id',true)::uuid;
begin
 v_result:=public.inventory_dispatch_transfer_v1(
  '10000000-0000-4000-8000-000000000001',v_id);
 if v_result->>'state'<>'dispatched' then raise exception 'transfer_dispatch_state_invalid'; end if;
 v_result:=public.inventory_dispatch_transfer_v1(
  '10000000-0000-4000-8000-000000000001',v_id);
 if v_result->>'already_dispatched'<>'true' then raise exception 'transfer_dispatch_retry_not_idempotent'; end if;
end
$dispatch_transfer$;

reset role;

-- At dispatch, all 8 units leave Rongai usable stock and enter the dedicated
-- transfer custody account in transit.
do $assert_dispatch$
declare v_id uuid:=current_setting('lilland.transfer_movement_id',true)::uuid;
begin
 if not exists(select 1 from public.inventory_stock_balances b
   where b.salon_id='10000000-0000-4000-8000-000000000001'
     and b.branch_id='10000000-0000-4000-8000-000000000002'
     and b.location_id='50000000-0000-4000-8000-000000000013'
     and b.custody_account_id='50000000-0000-4000-8000-000000000017'
     and b.variant_id='50000000-0000-4000-8000-000000000012'
     and b.stock_condition='usable' and b.quantity_on_hand=0) then
   raise exception 'transfer_source_usable_balance_not_decremented';
 end if;
 if not exists(select 1 from public.inventory_stock_balances b
   where b.salon_id='10000000-0000-4000-8000-000000000001'
     and b.branch_id='10000000-0000-4000-8000-000000000002'
     and b.location_id='50000000-0000-4000-8000-000000000014'
     and b.custody_account_id=current_setting('lilland.transfer_transit_custody_id',true)::uuid
     and b.variant_id='50000000-0000-4000-8000-000000000012'
     and b.stock_condition='in_transit' and b.quantity_on_hand=8) then
   raise exception 'transfer_dedicated_transit_balance_missing';
 end if;
 if not exists(select 1 from public.inventory_movement_headers h
   where h.id=v_id and h.lifecycle_state='dispatched'
     and h.dispatched_by='50000000-0000-4000-8000-000000000002'
     and h.dispatched_at is not null) then
   raise exception 'transfer_dispatch_header_actor_state_invalid';
 end if;
end
$assert_dispatch$;

-- Destination admin records a partial receipt: 6 accepted, 1 damaged,
-- 1 still outstanding in transit. Damaged stock is quarantined.
set local role authenticated;
select set_config('request.jwt.claim.sub','50000000-0000-4000-8000-000000000003',true);
do $receive_transfer$
declare v_result jsonb; v_id uuid:=current_setting('lilland.transfer_movement_id',true)::uuid;
begin
 v_result:=public.inventory_receive_transfer_v1(
  '10000000-0000-4000-8000-000000000001',v_id,
  '50000000-0000-4000-8000-000000000015',
  '50000000-0000-4000-8000-000000000019',
  '50000000-0000-4000-8000-000000000016',
  '50000000-0000-4000-8000-000000000020',
  '[{"line_number":1,"accepted_quantity":6,"damaged_quantity":1,
    "discrepancy_reason":"One bottle arrived with a cracked seal"}]'::jsonb,
  'ci-transfer-receipt-key-001'
 );
 if v_result->>'state'<>'partially_received'
    or (v_result->>'received_quantity')::numeric<>7
    or (v_result->>'accepted_quantity')::numeric<>6
    or (v_result->>'exception_quantity')::numeric<>1
 then raise exception 'transfer_partial_receipt_result_invalid'; end if;
end
$receive_transfer$;
reset role;

do $assert_transfer_receipt$
declare v_id uuid:=current_setting('lilland.transfer_movement_id',true)::uuid; v_count integer;
begin
 if not exists(select 1 from public.inventory_movement_headers h
   where h.id=v_id and h.lifecycle_state='partially_received') then
   raise exception 'transfer_header_partial_receipt_state_invalid';
 end if;
 if not exists(select 1 from public.inventory_stock_balances b
   where b.salon_id='10000000-0000-4000-8000-000000000001'
     and b.branch_id='50000000-0000-4000-8000-000000000004'
     and b.location_id='50000000-0000-4000-8000-000000000015'
     and b.custody_account_id='50000000-0000-4000-8000-000000000019'
     and b.variant_id='50000000-0000-4000-8000-000000000012'
     and b.stock_condition='usable' and b.quantity_on_hand=6) then
   raise exception 'transfer_destination_usable_balance_incorrect';
 end if;
 if not exists(select 1 from public.inventory_stock_balances b
   where b.salon_id='10000000-0000-4000-8000-000000000001'
     and b.branch_id='50000000-0000-4000-8000-000000000004'
     and b.location_id='50000000-0000-4000-8000-000000000016'
     and b.custody_account_id='50000000-0000-4000-8000-000000000020'
     and b.variant_id='50000000-0000-4000-8000-000000000012'
     and b.stock_condition='damaged' and b.quantity_on_hand=1) then
   raise exception 'transfer_damaged_quantity_not_quarantined';
 end if;
 if not exists(select 1 from public.inventory_stock_balances b
   where b.salon_id='10000000-0000-4000-8000-000000000001'
     and b.branch_id='10000000-0000-4000-8000-000000000002'
     and b.location_id='50000000-0000-4000-8000-000000000014'
     and b.variant_id='50000000-0000-4000-8000-000000000012'
     and b.stock_condition='in_transit' and b.quantity_on_hand=1) then
   raise exception 'transfer_outstanding_quantity_not_retained_in_transit';
 end if;
 select count(*) into v_count from public.inventory_quality_events q
 where q.salon_id='10000000-0000-4000-8000-000000000001'
   and q.branch_id='50000000-0000-4000-8000-000000000004'
   and q.variant_id='50000000-0000-4000-8000-000000000012'
   and q.event_type='damage' and q.outcome='fail' and q.quantity=1;
 if v_count<>1 then raise exception 'transfer_damage_quality_event_missing'; end if;
 if not exists(select 1 from public.inventory_control_events e
   where e.salon_id='10000000-0000-4000-8000-000000000001'
     and e.entity_id=v_id::text and e.event_type='transfer.receipt_recorded') then
   raise exception 'transfer_receipt_audit_event_missing';
 end if;
 select count(*) into v_count from public.inventory_idempotency i
 where i.salon_id='10000000-0000-4000-8000-000000000001'
   and i.actor_id='50000000-0000-4000-8000-000000000003'
   and i.operation='receive_transfer_v1'
   and i.idempotency_key='ci-transfer-receipt-key-001' and i.state='completed';
 if v_count<>1 then raise exception 'transfer_receipt_idempotency_record_invalid'; end if;
end
$assert_transfer_receipt$;

-- Reconcile the final missing bottle only after independent branch review.
-- First prove that an understated write-off (0.5 instead of 1) is rejected.
set local role authenticated;
select set_config('request.jwt.claim.sub','50000000-0000-4000-8000-000000000023',true);
do $reject_inexact_shortage$
declare v_id uuid:=current_setting('lilland.transfer_movement_id',true)::uuid;
begin
 begin
  perform public.inventory_submit_transfer_reconciliation_v1(
   '10000000-0000-4000-8000-000000000001',v_id,
   '[{"line_number":1,"shortage_writeoff_quantity":0.5,"reason":"Only half the missing bottle"}]'::jsonb,
   'Attempted incomplete shortage reconciliation','ci-transfer-reconcile-bad-key-001');
  raise exception 'transfer_inexact_shortage_was_accepted';
 exception when sqlstate '23514' then
  if sqlerrm<>'inventory_transfer_writeoff_must_match_full_shortage' then raise; end if;
 end;
end
$reject_inexact_shortage$;

do $submit_exact_shortage$
declare v_result jsonb; v_retry jsonb; v_events integer; v_id uuid:=current_setting('lilland.transfer_movement_id',true)::uuid;
begin
 v_result:=public.inventory_submit_transfer_reconciliation_v1(
  '10000000-0000-4000-8000-000000000001',v_id,
  '[{"line_number":1,"shortage_writeoff_quantity":1,"reason":"Carrier and receiving team jointly confirmed one bottle missing"}]'::jsonb,
  'Reconcile one shampoo bottle missing between dispatch and receipt','ci-transfer-reconcile-key-001');
 if v_result->>'state'<>'awaiting_dual_reconciliation_approval' then
  raise exception 'transfer_reconciliation_submission_state_invalid';
 end if;
 -- A byte-for-byte retry returns the original result and does not add another event.
  v_retry:=public.inventory_submit_transfer_reconciliation_v1(
   '10000000-0000-4000-8000-000000000001',v_id,
   '[{"line_number":1,"shortage_writeoff_quantity":1,"reason":"Carrier and receiving team jointly confirmed one bottle missing"}]'::jsonb,
   'Reconcile one shampoo bottle missing between dispatch and receipt','ci-transfer-reconcile-key-001');
  if v_retry is distinct from v_result then raise exception 'transfer_reconciliation_exact_retry_result_changed'; end if;
 -- Reusing the key with a changed payload must be rejected, without a second event.
 begin
  perform public.inventory_submit_transfer_reconciliation_v1(
   '10000000-0000-4000-8000-000000000001',v_id,
   '[{"line_number":1,"shortage_writeoff_quantity":0.9,"reason":"Changed payload retry"}]'::jsonb,
   'Reconcile one shampoo bottle missing between dispatch and receipt','ci-transfer-reconcile-key-001');
  raise exception 'transfer_reconciliation_changed_payload_retry_was_accepted';
 exception when sqlstate '22000' then
  if sqlerrm<>'inventory_idempotency_key_payload_mismatch' then raise; end if;
 end;
end
$submit_exact_shortage$;

-- Inspect the private audit ledger as the database test owner, not as an app user.
reset role;
do $assert_exact_shortage_audit$
declare v_events integer; v_id uuid:=current_setting('lilland.transfer_movement_id',true)::uuid;
begin
 select count(*) into v_events from public.inventory_control_events e
 where e.salon_id='10000000-0000-4000-8000-000000000001'
   and e.entity_id=v_id::text and e.event_type='transfer.reconciliation_submitted';
 if v_events<>1 then raise exception 'transfer_reconciliation_exact_retry_duplicated_submission'; end if;
end
$assert_exact_shortage_audit$;
set local role authenticated;


-- Rongai reviewer approves. The same reviewer cannot approve Kilimani's side.
select set_config('request.jwt.claim.sub','50000000-0000-4000-8000-000000000021',true);
do $source_reconciliation_approval$
declare v_result jsonb; v_id uuid:=current_setting('lilland.transfer_movement_id',true)::uuid;
begin
 v_result:=public.inventory_approve_transfer_reconciliation_v1(
  '10000000-0000-4000-8000-000000000001',v_id,'source','approve',
  'Rongai verifies the dispatch record and carrier handover');
 if v_result->>'state'<>'awaiting_other_branch' then
  raise exception 'transfer_source_reconciliation_state_invalid';
 end if;
 begin
  perform public.inventory_approve_transfer_reconciliation_v1(
   '10000000-0000-4000-8000-000000000001',v_id,'destination','approve',
   'Attempted same-person dual approval');
  raise exception 'transfer_same_person_dual_approval_was_accepted';
 exception when sqlstate '42501' then
  if sqlerrm<>'inventory_transfer_dual_reviewers_must_be_distinct' then raise; end if;
 end;
end
$source_reconciliation_approval$;

-- Kilimani's independent reviewer completes the second approval.
select set_config('request.jwt.claim.sub','50000000-0000-4000-8000-000000000022',true);
do $destination_reconciliation_approval$
declare v_result jsonb; v_id uuid:=current_setting('lilland.transfer_movement_id',true)::uuid;
begin
 v_result:=public.inventory_approve_transfer_reconciliation_v1(
  '10000000-0000-4000-8000-000000000001',v_id,'destination','approve',
  'Kilimani independently confirms one unit was not received');
 if v_result->>'state'<>'completed'
   or v_result->>'source_approved'<>'true'
   or v_result->>'destination_approved'<>'true' then
  raise exception 'transfer_dual_reconciliation_completion_invalid';
 end if;
end
$destination_reconciliation_approval$;
reset role;

do $assert_shortage_reconciliation$
declare
 v_id uuid:=current_setting('lilland.transfer_movement_id',true)::uuid;
 v_count integer;
begin
 if not exists(select 1 from public.inventory_movement_headers h
   where h.id=v_id and h.lifecycle_state='completed'
     and h.completed_by='50000000-0000-4000-8000-000000000022'
     and h.completed_at is not null) then
  raise exception 'transfer_reconciliation_header_not_completed';
 end if;
 if not exists(select 1 from public.inventory_stock_balances b
   where b.salon_id='10000000-0000-4000-8000-000000000001'
     and b.branch_id='10000000-0000-4000-8000-000000000002'
     and b.location_id='50000000-0000-4000-8000-000000000014'
     and b.custody_account_id=current_setting('lilland.transfer_transit_custody_id',true)::uuid
     and b.variant_id='50000000-0000-4000-8000-000000000012'
     and b.stock_condition='in_transit' and b.quantity_on_hand=0) then
  raise exception 'transfer_reconciled_transit_balance_not_zero';
 end if;
 select count(*) into v_count from public.inventory_movement_lines ml
 where ml.salon_id='10000000-0000-4000-8000-000000000001'
   and ml.header_id=v_id and ml.line_action='writeoff'
   and ml.quantity_base=1 and ml.created_by='50000000-0000-4000-8000-000000000022';
 if v_count<>1 then raise exception 'transfer_shortage_writeoff_line_invalid'; end if;
 select count(*) into v_count from public.inventory_control_events e
 where e.salon_id='10000000-0000-4000-8000-000000000001'
   and e.entity_id=v_id::text and e.event_type='transfer.reconciliation_posted'
   and e.actor_id='50000000-0000-4000-8000-000000000022';
 if v_count<>1 then raise exception 'transfer_reconciliation_posted_audit_missing'; end if;
 select count(*) into v_count from public.inventory_control_events e
 where e.salon_id='10000000-0000-4000-8000-000000000001'
   and e.entity_id=v_id::text
   and e.event_type in ('transfer.reconciliation_source_approved','transfer.reconciliation_destination_approved');
 if v_count<>2 then raise exception 'transfer_reconciliation_dual_approval_audit_invalid'; end if;
 select count(*) into v_count from public.inventory_idempotency i
 where i.salon_id='10000000-0000-4000-8000-000000000001'
   and i.actor_id='50000000-0000-4000-8000-000000000023'
   and i.operation='submit_transfer_reconciliation_v1'
   and i.idempotency_key='ci-transfer-reconcile-key-001' and i.state='completed';
 if v_count<>1 then raise exception 'transfer_reconciliation_idempotency_record_invalid'; end if;
end
$assert_shortage_reconciliation$;

rollback;
