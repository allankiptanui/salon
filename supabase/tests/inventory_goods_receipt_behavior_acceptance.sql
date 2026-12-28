-- Behavioural acceptance for supplier goods receipt posting.
-- Exercises the public authenticated RPC against a disposable CI tenant.
-- All setup and resulting inventory facts are rolled back after assertions.

begin;

insert into auth.users(id) values
 ('30000000-0000-4000-8000-000000000001'),
 ('30000000-0000-4000-8000-000000000002');

insert into public.profiles(id,email,full_name,role) values
 ('30000000-0000-4000-8000-000000000001',
  'receipt-owner@ci.invalid','Goods Receipt CI Owner','admin'),
 ('30000000-0000-4000-8000-000000000002',
  'receipt-stylist@ci.invalid','Goods Receipt CI Stylist','staff');

insert into public.salon_memberships(salon_id,user_id,role)
values ('10000000-0000-4000-8000-000000000001',
        '30000000-0000-4000-8000-000000000001','owner'),
       ('10000000-0000-4000-8000-000000000001',
        '30000000-0000-4000-8000-000000000002','staff');

insert into public.inventory_units(id,salon_id,code,label,dimension,precision_scale)
values ('30000000-0000-4000-8000-000000000010',
        '10000000-0000-4000-8000-000000000001','each','Each','count',0);

insert into public.inventory_products(id,salon_id,name,product_type,created_by,updated_by)
values ('30000000-0000-4000-8000-000000000011',
        '10000000-0000-4000-8000-000000000001',
        'CI Shampoo','retail',
        '30000000-0000-4000-8000-000000000001',
        '30000000-0000-4000-8000-000000000001');

insert into public.inventory_variants(
  id,salon_id,product_id,sku,name,base_unit_id,tracking_mode
) values (
 '30000000-0000-4000-8000-000000000012',
 '10000000-0000-4000-8000-000000000001',
 '30000000-0000-4000-8000-000000000011',
 'CI-SHAMPOO-500','Shampoo 500ml',
 '30000000-0000-4000-8000-000000000010','batch'
);

insert into public.inventory_locations(
  id,salon_id,branch_id,code,name,location_type
) values (
 '30000000-0000-4000-8000-000000000013',
 '10000000-0000-4000-8000-000000000001',
 '10000000-0000-4000-8000-000000000002',
 'RECEIVE','CI Receiving Bay','receiving'
);

insert into public.inventory_custody_accounts(
  id,salon_id,branch_id,location_id,account_type,external_reference
) values (
 '30000000-0000-4000-8000-000000000014',
 '10000000-0000-4000-8000-000000000001',
 '10000000-0000-4000-8000-000000000002',
 '30000000-0000-4000-8000-000000000013','location','department:receiving-team'
);

insert into public.salon_branch_assignments(salon_id,branch_id,user_id,assigned_by,active)
values ('10000000-0000-4000-8000-000000000001',
        '10000000-0000-4000-8000-000000000002',
        '30000000-0000-4000-8000-000000000002',
        '30000000-0000-4000-8000-000000000001',true);

set local role authenticated;
select set_config(
 'request.jwt.claim.sub',
 '30000000-0000-4000-8000-000000000001',true
);

-- First call posts 12 batch-tracked units at KES 1,250 per unit.
select public.inventory_receive_delivery_v1(
 '10000000-0000-4000-8000-000000000001',
 '10000000-0000-4000-8000-000000000002',
 '30000000-0000-4000-8000-000000000013',
 '30000000-0000-4000-8000-000000000014',
 'SUPPLIER-INV-CI-001',
 'CI receipt behaviour acceptance',
 '[{"variant_id":"30000000-0000-4000-8000-000000000012",
    "quantity":12,"unit_cost_minor":1250,
    "batch_code":"CI-BATCH-001","expires_on":"2030-12-31"}]'::jsonb,
 'ci-goods-receipt-key-001'
);

-- Exact retry must return the prior result without creating another receipt.
select public.inventory_receive_delivery_v1(
 '10000000-0000-4000-8000-000000000001',
 '10000000-0000-4000-8000-000000000002',
 '30000000-0000-4000-8000-000000000013',
 '30000000-0000-4000-8000-000000000014',
 'SUPPLIER-INV-CI-001',
 'CI receipt behaviour acceptance',
 '[{"variant_id":"30000000-0000-4000-8000-000000000012",
    "quantity":12,"unit_cost_minor":1250,
    "batch_code":"CI-BATCH-001","expires_on":"2030-12-31"}]'::jsonb,
 'ci-goods-receipt-key-001'
);

-- Reusing the completed key with a different payload must be rejected.
do $assert_changed_payload_rejected$
begin
  begin
    perform public.inventory_receive_delivery_v1(
      '10000000-0000-4000-8000-000000000001',
      '10000000-0000-4000-8000-000000000002',
      '30000000-0000-4000-8000-000000000013',
      '30000000-0000-4000-8000-000000000014',
      'SUPPLIER-INV-CI-001',
      'CI receipt behaviour acceptance',
      '[{"variant_id":"30000000-0000-4000-8000-000000000012",
        "quantity":13,"unit_cost_minor":1250,
        "batch_code":"CI-BATCH-001","expires_on":"2030-12-31"}]'::jsonb,
      'ci-goods-receipt-key-001'
    );
    raise exception 'changed_payload_reuse_was_accepted';
  exception when sqlstate '22000' then
    if sqlerrm <> 'inventory_idempotency_key_payload_mismatch' then raise; end if;
  end;
end
$assert_changed_payload_rejected$;

-- An assigned stylist has no receive_delivery capability and cannot post stock.
select set_config('request.jwt.claim.sub',
  '30000000-0000-4000-8000-000000000002',true);
do $assert_unauthorized_receipt_rejected$
begin
  begin
    perform public.inventory_receive_delivery_v1(
      '10000000-0000-4000-8000-000000000001',
      '10000000-0000-4000-8000-000000000002',
      '30000000-0000-4000-8000-000000000013',
      '30000000-0000-4000-8000-000000000014',
      'SUPPLIER-INV-CI-UNAUTHORIZED',
      'Unauthorized CI receipt attempt',
      '[{"variant_id":"30000000-0000-4000-8000-000000000012",
        "quantity":1,"unit_cost_minor":1250,
        "batch_code":"CI-BATCH-UNAUTHORIZED"}]'::jsonb,
      'ci-goods-receipt-denied-001'
    );
    raise exception 'unauthorized_receipt_was_accepted';
  exception when insufficient_privilege then
    if sqlerrm <> 'inventory_delivery_receive_forbidden' then raise; end if;
  end;
end
$assert_unauthorized_receipt_rejected$;

reset role;

do $assert_goods_receipt$
declare
  v_header_id uuid;
  v_batch_id uuid;
  v_count integer;
begin
  select h.id into v_header_id
  from public.inventory_movement_headers h
  where h.salon_id='10000000-0000-4000-8000-000000000001'
    and h.reference_code='SUPPLIER-INV-CI-001'
    and h.movement_type='receipt';

  if v_header_id is null then
    raise exception 'goods_receipt_header_missing';
  end if;

  select count(*) into v_count
  from public.inventory_movement_headers h
  where h.salon_id='10000000-0000-4000-8000-000000000001'
    and h.reference_code='SUPPLIER-INV-CI-001'
    and h.movement_type='receipt';
  if v_count <> 1 then
    raise exception 'goods_receipt_idempotent_retry_created_duplicate_header';
  end if;

  if not exists (
    select 1 from public.inventory_movement_headers h
    where h.id=v_header_id and h.lifecycle_state='completed'
      and h.posted_at is not null and h.completed_by=
        '30000000-0000-4000-8000-000000000001'
  ) then
    raise exception 'goods_receipt_header_not_atomically_posted';
  end if;

  select b.id into v_batch_id
  from public.inventory_batches b
  where b.salon_id='10000000-0000-4000-8000-000000000001'
    and b.variant_id='30000000-0000-4000-8000-000000000012'
    and b.batch_code='CI-BATCH-001'
    and b.supplier_reference='SUPPLIER-INV-CI-001'
    and b.expires_on='2030-12-31';
  if v_batch_id is null then
    raise exception 'goods_receipt_batch_traceability_missing';
  end if;

  if not exists (
    select 1 from public.inventory_movement_lines l
    where l.header_id=v_header_id and l.line_number=1
      and l.variant_id='30000000-0000-4000-8000-000000000012'
      and l.batch_id=v_batch_id and l.quantity=12
      and l.quantity_base=12 and l.unit_cost_minor=1250
      and l.destination_location_id='30000000-0000-4000-8000-000000000013'
      and l.destination_custody_account_id='30000000-0000-4000-8000-000000000014'
      and l.line_action='receive'
  ) then
    raise exception 'goods_receipt_movement_line_mismatch';
  end if;

  if not exists (
    select 1 from public.inventory_stock_balances b
    where b.salon_id='10000000-0000-4000-8000-000000000001'
      and b.branch_id='10000000-0000-4000-8000-000000000002'
      and b.location_id='30000000-0000-4000-8000-000000000013'
      and b.custody_account_id='30000000-0000-4000-8000-000000000014'
      and b.variant_id='30000000-0000-4000-8000-000000000012'
      and b.batch_id=v_batch_id and b.stock_condition='usable'
      and b.quantity_on_hand=12
  ) then
    raise exception 'goods_receipt_usable_stock_balance_incorrect';
  end if;

  if not exists (
    select 1 from public.inventory_branch_costing c
    where c.salon_id='10000000-0000-4000-8000-000000000001'
      and c.branch_id='10000000-0000-4000-8000-000000000002'
      and c.variant_id='30000000-0000-4000-8000-000000000012'
      and c.average_unit_cost_minor=1250 and c.quantity_costed=12
  ) then
    raise exception 'goods_receipt_branch_costing_incorrect';
  end if;

  if not exists (
    select 1 from public.inventory_price_history p
    where p.salon_id='10000000-0000-4000-8000-000000000001'
      and p.variant_id='30000000-0000-4000-8000-000000000012'
      and p.price_type='purchase' and p.amount_minor=1250
      and p.currency='KES'
      and p.changed_by='30000000-0000-4000-8000-000000000001'
  ) then
    raise exception 'goods_receipt_purchase_price_history_missing';
  end if;

  if not exists (
    select 1 from public.inventory_control_events e
    where e.salon_id='10000000-0000-4000-8000-000000000001'
      and e.branch_id='10000000-0000-4000-8000-000000000002'
      and e.actor_id='30000000-0000-4000-8000-000000000001'
      and e.event_type='delivery.received'
      and e.entity_id=v_header_id::text
  ) then
    raise exception 'goods_receipt_control_event_missing';
  end if;

  select count(*) into v_count
  from public.inventory_idempotency i
  where i.salon_id='10000000-0000-4000-8000-000000000001'
    and i.actor_id='30000000-0000-4000-8000-000000000001'
    and i.operation='receive_delivery_v1'
    and i.idempotency_key='ci-goods-receipt-key-001'
    and i.state='completed';
  if v_count <> 1 then
    raise exception 'goods_receipt_idempotency_record_incorrect';
  end if;

  if exists (
    select 1 from public.inventory_idempotency i
    where i.salon_id='10000000-0000-4000-8000-000000000001'
      and i.idempotency_key='ci-goods-receipt-denied-001'
  ) then
    raise exception 'unauthorized_receipt_created_idempotency_record';
  end if;

  select count(*) into v_count
  from public.inventory_movement_headers h
  where h.salon_id='10000000-0000-4000-8000-000000000001'
    and h.movement_type='receipt';
  if v_count <> 1 then
    raise exception 'rejected_receipt_attempt_created_movement';
  end if;
end
$assert_goods_receipt$;

rollback;
