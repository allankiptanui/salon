-- Behavioural acceptance for quarantine disposal and expired-stock release denial.
-- Runs only in the disposable PostgreSQL inventory CI fixture and rolls back.

begin;

insert into auth.users(id) values
 ('71000000-0000-4000-8000-000000000001'),
 ('71000000-0000-4000-8000-000000000002');

insert into public.profiles(id,email,full_name,role) values
 ('71000000-0000-4000-8000-000000000001','quarantine-owner@ci.invalid','Quarantine Owner','admin'),
 ('71000000-0000-4000-8000-000000000002','quarantine-staff@ci.invalid','Quarantine Staff','staff');

insert into public.salon_memberships(salon_id,user_id,role) values
 ('10000000-0000-4000-8000-000000000001','71000000-0000-4000-8000-000000000001','owner'),
 ('10000000-0000-4000-8000-000000000001','71000000-0000-4000-8000-000000000002','staff');

insert into public.salon_branch_assignments(salon_id,branch_id,user_id,assigned_by,active)
values ('10000000-0000-4000-8000-000000000001',
 '10000000-0000-4000-8000-000000000002',
 '71000000-0000-4000-8000-000000000002',
 '71000000-0000-4000-8000-000000000001',true);

insert into public.inventory_units(id,salon_id,code,label,dimension,precision_scale)
values ('71000000-0000-4000-8000-000000000010',
 '10000000-0000-4000-8000-000000000001','each','Each','count',0);

insert into public.inventory_products(id,salon_id,name,product_type,created_by,updated_by)
values ('71000000-0000-4000-8000-000000000011',
 '10000000-0000-4000-8000-000000000001','CI Quarantine Product','backbar',
 '71000000-0000-4000-8000-000000000001',
 '71000000-0000-4000-8000-000000000001');

insert into public.inventory_variants(id,salon_id,product_id,sku,name,base_unit_id,tracking_mode)
values ('71000000-0000-4000-8000-000000000012',
 '10000000-0000-4000-8000-000000000001',
 '71000000-0000-4000-8000-000000000011','CI-QUARANTINE-001',
 'Quarantine Product','71000000-0000-4000-8000-000000000010','batch');

insert into public.inventory_batches(id,salon_id,variant_id,batch_code,expires_on)
values ('71000000-0000-4000-8000-000000000020',
 '10000000-0000-4000-8000-000000000001',
 '71000000-0000-4000-8000-000000000012','CI-EXPIRED-BATCH',
 current_date - 1);

insert into public.inventory_locations(id,salon_id,branch_id,code,name,location_type)
values
 ('71000000-0000-4000-8000-000000000013',
  '10000000-0000-4000-8000-000000000001',
  '10000000-0000-4000-8000-000000000002','CI-STORE','CI Store','stockroom'),
 ('71000000-0000-4000-8000-000000000014',
  '10000000-0000-4000-8000-000000000001',
  '10000000-0000-4000-8000-000000000002','CI-BACKBAR','CI Backbar','backbar');

insert into public.inventory_custody_accounts(id,salon_id,branch_id,location_id,account_type,external_reference)
values
 ('71000000-0000-4000-8000-000000000015',
  '10000000-0000-4000-8000-000000000001',
  '10000000-0000-4000-8000-000000000002',
  '71000000-0000-4000-8000-000000000013','location','department:ci-store'),
 ('71000000-0000-4000-8000-000000000016',
  '10000000-0000-4000-8000-000000000001',
  '10000000-0000-4000-8000-000000000002',
  '71000000-0000-4000-8000-000000000014','location','department:ci-backbar');

-- Two damaged units and one expired batch unit are isolated in their own balances.
insert into public.inventory_quality_events(
 id,salon_id,branch_id,variant_id,batch_id,location_id,event_type,outcome,quantity,reason,actor_id
) values
 ('71000000-0000-4000-8000-000000000030',
  '10000000-0000-4000-8000-000000000001',
  '10000000-0000-4000-8000-000000000002',
  '71000000-0000-4000-8000-000000000012',null,
  '71000000-0000-4000-8000-000000000013',
  'damage','fail',2,'Damaged during handling',
  '71000000-0000-4000-8000-000000000002'),
 ('71000000-0000-4000-8000-000000000031',
  '10000000-0000-4000-8000-000000000001',
  '10000000-0000-4000-8000-000000000002',
  '71000000-0000-4000-8000-000000000012',
  '71000000-0000-4000-8000-000000000020',
  '71000000-0000-4000-8000-000000000013',
  'expiry','fail',1,'Expired batch identified',
  '71000000-0000-4000-8000-000000000002');

insert into public.inventory_stock_balances(
 salon_id,branch_id,location_id,custody_account_id,variant_id,batch_id,stock_condition,quantity_on_hand
) values
 ('10000000-0000-4000-8000-000000000001',
  '10000000-0000-4000-8000-000000000002',
  '71000000-0000-4000-8000-000000000013',
  '71000000-0000-4000-8000-000000000015',
  '71000000-0000-4000-8000-000000000012',null,'damaged',2),
 ('10000000-0000-4000-8000-000000000001',
  '10000000-0000-4000-8000-000000000002',
  '71000000-0000-4000-8000-000000000013',
  '71000000-0000-4000-8000-000000000015',
  '71000000-0000-4000-8000-000000000012',
  '71000000-0000-4000-8000-000000000020','expired',1);

insert into public.inventory_branch_costing(salon_id,branch_id,variant_id,average_unit_cost_minor,quantity_costed)
values ('10000000-0000-4000-8000-000000000001',
 '10000000-0000-4000-8000-000000000002',
 '71000000-0000-4000-8000-000000000012',900,2);

set local role authenticated;
select set_config('request.jwt.claim.sub','71000000-0000-4000-8000-000000000002',true);

-- Staff submits an idempotent disposal request for the damaged units.
do $submit_disposal$
declare v_first jsonb; v_retry jsonb;
begin
 v_first:=public.inventory_submit_quarantine_disposition_v1(
  '10000000-0000-4000-8000-000000000001',
  '10000000-0000-4000-8000-000000000002',
  '[{"quality_event_id":"71000000-0000-4000-8000-000000000030",
     "quantity":2,"disposition":"dispose",
     "inspection_outcome":"Failed inspection; dispose damaged units",
     "inspection_result":"fail"}]'::jsonb,
  'Dispose two damaged units after failed inspection',
  'ci-quarantine-disposal-key-001');
 v_retry:=public.inventory_submit_quarantine_disposition_v1(
  '10000000-0000-4000-8000-000000000001',
  '10000000-0000-4000-8000-000000000002',
  '[{"quality_event_id":"71000000-0000-4000-8000-000000000030",
     "quantity":2,"disposition":"dispose",
     "inspection_outcome":"Failed inspection; dispose damaged units",
     "inspection_result":"fail"}]'::jsonb,
  'Dispose two damaged units after failed inspection',
  'ci-quarantine-disposal-key-001');
 if v_first->>'state'<>'awaiting_independent_review'
    or v_retry->>'request_id' is distinct from v_first->>'request_id' then
  raise exception 'quarantine_exact_retry_did_not_replay';
 end if;
 perform set_config('lilland.quarantine_request_id',v_first->>'request_id',true);
 begin
  perform public.inventory_submit_quarantine_disposition_v1(
   '10000000-0000-4000-8000-000000000001',
   '10000000-0000-4000-8000-000000000002',
   '[{"quality_event_id":"71000000-0000-4000-8000-000000000030",
      "quantity":1,"disposition":"dispose",
      "inspection_outcome":"Changed payload",
      "inspection_result":"fail"}]'::jsonb,
   'Changed quarantine payload',
   'ci-quarantine-disposal-key-001');
  raise exception 'quarantine_changed_payload_retry_was_accepted';
 exception when sqlstate '22023' then
  if sqlerrm<>'inventory_idempotency_payload_mismatch' then raise; end if;
 end;
end
$submit_disposal$;

-- The submitter cannot approve their own disposition.
do $self_review$
begin
 begin
  perform public.inventory_review_quarantine_disposition_v1(
   '10000000-0000-4000-8000-000000000001',
   current_setting('lilland.quarantine_request_id')::uuid,
   'approve','Self approval attempt');
  raise exception 'quarantine_submitter_self_approval_was_accepted';
 exception when insufficient_privilege then
  if sqlerrm<>'inventory_quarantine_submitter_cannot_review' then raise; end if;
 end;
end
$self_review$;

-- Expired stock must not be released even after a passing inspection.
do $expired_release$
begin
 begin
  perform public.inventory_submit_quarantine_disposition_v1(
   '10000000-0000-4000-8000-000000000001',
   '10000000-0000-4000-8000-000000000002',
   '[{"quality_event_id":"71000000-0000-4000-8000-000000000031",
      "quantity":1,"disposition":"release",
      "inspection_outcome":"Visual inspection passed",
      "inspection_result":"pass",
      "destination_location_id":"71000000-0000-4000-8000-000000000014",
      "destination_custody_account_id":"71000000-0000-4000-8000-000000000016"}]'::jsonb,
   'Attempted release of expired batch',
   'ci-expired-release-key-001');
  raise exception 'expired_inventory_release_was_accepted';
 exception when check_violation then
  if sqlerrm<>'inventory_quarantine_release_blocked' then raise; end if;
 end;
end
$expired_release$;

-- Independent salon owner approves and posts the disposal atomically.
select set_config('request.jwt.claim.sub','71000000-0000-4000-8000-000000000001',true);
do $owner_review$
declare v_result jsonb;
begin
 v_result:=public.inventory_review_quarantine_disposition_v1(
  '10000000-0000-4000-8000-000000000001',
  current_setting('lilland.quarantine_request_id')::uuid,
  'approve','Owner approved disposal after inspection');
 if v_result->>'state'<>'posted' then
  raise exception 'quarantine_owner_approval_did_not_post';
 end if;
 perform set_config('lilland.quarantine_movement_id',v_result->>'movement_id',true);
end
$owner_review$;

reset role;

do $assert_quarantine_disposal$
declare v_count integer; v_quantity numeric; v_movement uuid;
begin
 v_movement:=current_setting('lilland.quarantine_movement_id')::uuid;
 select quantity_on_hand into v_quantity
 from public.inventory_stock_balances
 where salon_id='10000000-0000-4000-8000-000000000001'
  and branch_id='10000000-0000-4000-8000-000000000002'
  and location_id='71000000-0000-4000-8000-000000000013'
  and custody_account_id='71000000-0000-4000-8000-000000000015'
  and variant_id='71000000-0000-4000-8000-000000000012'
  and batch_id is null and stock_condition='damaged';
 if v_quantity<>0 then raise exception 'quarantine_disposal_damaged_balance_not_decremented'; end if;

 select quantity_costed into v_quantity
 from public.inventory_branch_costing
 where salon_id='10000000-0000-4000-8000-000000000001'
  and branch_id='10000000-0000-4000-8000-000000000002'
  and variant_id='71000000-0000-4000-8000-000000000012';
 if v_quantity<>0 then raise exception 'quarantine_disposal_costed_quantity_not_decremented'; end if;

 if not exists(select 1 from public.inventory_movement_headers
  where id=v_movement and movement_type='wastage'
   and lifecycle_state='completed' and posted_at is not null
   and requested_by='71000000-0000-4000-8000-000000000002'
   and completed_by='71000000-0000-4000-8000-000000000001') then
  raise exception 'quarantine_disposal_movement_lifecycle_or_actor_invalid';
 end if;

 select count(*) into v_count from public.inventory_movement_lines
 where header_id=v_movement and line_action='writeoff'
  and quantity_base=2 and created_by='71000000-0000-4000-8000-000000000001';
 if v_count<>1 then raise exception 'quarantine_disposal_writeoff_line_invalid'; end if;

 select count(*) into v_count from public.inventory_control_events
 where salon_id='10000000-0000-4000-8000-000000000001'
  and entity_id=current_setting('lilland.quarantine_request_id')
  and event_type in ('quarantine.disposition_submitted',
                     'quarantine.disposition_approved',
                     'quarantine.disposition_posted');
 if v_count<>3 then raise exception 'quarantine_disposal_audit_chain_incomplete'; end if;
end
$assert_quarantine_disposal$;

rollback;
