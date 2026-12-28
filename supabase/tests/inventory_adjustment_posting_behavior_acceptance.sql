-- Behavioural acceptance for the approved adjustment posting lifecycle.
-- Realistic case: Rongai receives 12 bottles; a stock count finds 2 excess
-- units on the ledger, so the owner requests a decrease and a distinct admin
-- approves and posts it. All test facts are rolled back.
begin;

insert into auth.users(id) values
 ('40000000-0000-4000-8000-000000000001'),
 ('40000000-0000-4000-8000-000000000002');

insert into public.profiles(id,email,full_name,role) values
 ('40000000-0000-4000-8000-000000000001','adjust-owner@ci.invalid','Adjustment Owner','admin'),
 ('40000000-0000-4000-8000-000000000002','adjust-admin@ci.invalid','Adjustment Reviewer','admin');

insert into public.salon_memberships(salon_id,user_id,role) values
 ('10000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000001','owner'),
 ('10000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000002','admin');

insert into public.salon_branch_assignments(salon_id,branch_id,user_id,assigned_by,active) values
 ('10000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000002',
  '40000000-0000-4000-8000-000000000002','40000000-0000-4000-8000-000000000001',true);

insert into public.inventory_units(id,salon_id,code,label,dimension,precision_scale)
values ('40000000-0000-4000-8000-000000000010',
 '10000000-0000-4000-8000-000000000001','bottle','Bottle','count',0);

insert into public.inventory_products(id,salon_id,name,product_type,created_by,updated_by)
values ('40000000-0000-4000-8000-000000000011',
 '10000000-0000-4000-8000-000000000001','CI Conditioner','retail',
 '40000000-0000-4000-8000-000000000001',
 '40000000-0000-4000-8000-000000000001');

insert into public.inventory_variants(id,salon_id,product_id,sku,name,base_unit_id,tracking_mode)
values ('40000000-0000-4000-8000-000000000012',
 '10000000-0000-4000-8000-000000000001',
 '40000000-0000-4000-8000-000000000011','CI-CONDITIONER-500',
 'Conditioner 500ml','40000000-0000-4000-8000-000000000010','none');

insert into public.inventory_locations(id,salon_id,branch_id,code,name,location_type)
values ('40000000-0000-4000-8000-000000000013',
 '10000000-0000-4000-8000-000000000001',
 '10000000-0000-4000-8000-000000000002','STORE','Rongai Store','stockroom');

insert into public.inventory_custody_accounts(id,salon_id,branch_id,location_id,account_type,external_reference)
values ('40000000-0000-4000-8000-000000000014',
 '10000000-0000-4000-8000-000000000001',
 '10000000-0000-4000-8000-000000000002',
 '40000000-0000-4000-8000-000000000013','location','department:store-team');

set local role authenticated;

-- Owner records an opening supplier receipt: 12 bottles at KES 800 each.
select set_config('request.jwt.claim.sub','40000000-0000-4000-8000-000000000001',true);
select public.inventory_receive_delivery_v1(
 '10000000-0000-4000-8000-000000000001',
 '10000000-0000-4000-8000-000000000002',
 '40000000-0000-4000-8000-000000000013',
 '40000000-0000-4000-8000-000000000014',
 'CI-ADJUST-OPENING-001','Opening stock for adjustment behaviour test',
 '[{"variant_id":"40000000-0000-4000-8000-000000000012",
   "quantity":12,"unit_cost_minor":800}]'::jsonb,
 'ci-adjust-opening-key-001'
);

-- Owner requests a decrease of two bottles after a physical count.
do $request_adjustment$
declare v_result jsonb;
begin
 v_result:=public.inventory_request_adjustment_v1(
  '10000000-0000-4000-8000-000000000001',
  '10000000-0000-4000-8000-000000000002',
  'Physical count correction: two bottles were damaged before stock capture',
  '[{"variant_id":"40000000-0000-4000-8000-000000000012",
    "location_id":"40000000-0000-4000-8000-000000000013",
    "custody_account_id":"40000000-0000-4000-8000-000000000014",
    "quantity_base":2,"direction":"decrease"}]'::jsonb,
  'ci-adjust-request-key-001'
 );
 if v_result->>'state'<>'requested' then raise exception 'adjustment_request_state_invalid'; end if;
 if nullif(v_result->>'movement_id','') is null then raise exception 'adjustment_request_movement_id_missing'; end if;
 perform set_config('lilland.adjustment_movement_id',v_result->>'movement_id',true);
end
$request_adjustment$;

-- A distinct assigned admin reviews and approves; the requester cannot self-approve.
select set_config('request.jwt.claim.sub','40000000-0000-4000-8000-000000000002',true);
do $review_adjustment$
declare v_movement uuid := current_setting('lilland.adjustment_movement_id',true)::uuid; v_result jsonb;
begin
 if v_movement is null then raise exception 'adjustment_request_header_missing'; end if;
 v_result:=public.inventory_review_adjustment_v1(
  '10000000-0000-4000-8000-000000000001',v_movement,'approve',
  'Independent admin review of physical count evidence');
 if v_result->>'state'<>'approved' then raise exception 'adjustment_review_not_approved'; end if;
 v_result:=public.inventory_post_approved_adjustment_v1(
  '10000000-0000-4000-8000-000000000001',v_movement);
 if v_result->>'state'<>'completed' or (v_result->>'quantity_decreased_base')::numeric<>2
 then raise exception 'adjustment_post_result_incorrect'; end if;

 -- Retry is read-only and must not post the adjustment a second time.
 v_result:=public.inventory_post_approved_adjustment_v1(
  '10000000-0000-4000-8000-000000000001',v_movement);
 if v_result->>'already_posted'<>'true' then
  raise exception 'adjustment_retry_not_reported_as_already_posted';
 end if;
end
$review_adjustment$;

reset role;

do $assert_adjustment_posting$
declare v_movement uuid; v_count integer; v_quantity numeric;
begin
 select h.id into v_movement
 from public.inventory_movement_headers h
 where h.salon_id='10000000-0000-4000-8000-000000000001'
   and h.movement_type='adjustment'
   and h.reason like 'Physical count correction:%';

 if not exists(select 1 from public.inventory_movement_headers h
   where h.id=v_movement and h.lifecycle_state='completed'
     and h.posted_at is not null
     and h.requested_by='40000000-0000-4000-8000-000000000001'
     and h.approved_by='40000000-0000-4000-8000-000000000002'
     and h.completed_by='40000000-0000-4000-8000-000000000002') then
   raise exception 'adjustment_header_actor_or_lifecycle_mismatch';
 end if;

 select b.quantity_on_hand into v_quantity
 from public.inventory_stock_balances b
 where b.salon_id='10000000-0000-4000-8000-000000000001'
   and b.branch_id='10000000-0000-4000-8000-000000000002'
   and b.location_id='40000000-0000-4000-8000-000000000013'
   and b.custody_account_id='40000000-0000-4000-8000-000000000014'
   and b.variant_id='40000000-0000-4000-8000-000000000012'
   and b.stock_condition='usable';
 if v_quantity<>10 then raise exception 'adjustment_stock_balance_not_decreased_once'; end if;

 select count(*) into v_count from public.inventory_control_events e
 where e.salon_id='10000000-0000-4000-8000-000000000001'
   and e.entity_id=v_movement::text and e.event_type='adjustment.posted';
 if v_count<>1 then raise exception 'adjustment_post_audit_event_count_invalid'; end if;

 select count(*) into v_count from public.inventory_idempotency i
 where i.salon_id='10000000-0000-4000-8000-000000000001'
   and i.operation='request_adjustment_v1'
   and i.idempotency_key='ci-adjust-request-key-001' and i.state='completed';
 if v_count<>1 then raise exception 'adjustment_request_idempotency_record_invalid'; end if;
end
$assert_adjustment_posting$;

rollback;
