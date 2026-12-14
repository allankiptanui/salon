-- Inventory foundation database tests. Runs inside one transaction that is rolled back.
-- Every check raises 'FAIL: ...' on error; a clean run prints PASS notices only.
\set ON_ERROR_STOP on
begin;

create temp table ids (k text primary key, v uuid);
create function pg_temp.id(p text) returns uuid language sql as $$ select v from ids where k = p $$;
create function pg_temp.ok(p_name text, p_cond boolean) returns void language plpgsql as $$
begin
  if p_cond is not true then raise exception 'FAIL: %', p_name; end if;
  raise notice 'PASS: %', p_name;
end $$;
-- the statement must raise an error whose message contains p_expect
create function pg_temp.raises(p_name text, p_sql text, p_expect text) returns void language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    if sqlerrm like '%' || p_expect || '%' then raise notice 'PASS: %', p_name; return; end if;
    raise exception 'FAIL: % (expected "%", got "%")', p_name, p_expect, sqlerrm;
  end;
  raise exception 'FAIL: % (no error raised, expected "%")', p_name, p_expect;
end $$;

-- wrappers taking fixture names instead of uuids
create function pg_temp.sc(p_salon text, p_actor text, p_loc text, p_prod text, p_type text,
  p_delta numeric, p_cost numeric, p_reason text, p_key text) returns jsonb language sql as $$
  select public.record_inventory_stock_change_for_salon(pg_temp.id(p_actor), pg_temp.id(p_salon), pg_temp.id(p_loc),
    pg_temp.id(p_prod), p_type, p_delta, p_cost, p_reason, p_key) $$;
create function pg_temp.tr(p_salon text, p_actor text, p_from text, p_to text, p_prod text,
  p_qty numeric, p_reason text, p_key text) returns jsonb language sql as $$
  select public.transfer_inventory_stock_for_salon(pg_temp.id(p_actor), pg_temp.id(p_salon), pg_temp.id(p_from),
    pg_temp.id(p_to), pg_temp.id(p_prod), p_qty, p_reason, p_key) $$;
create function pg_temp.bal(p_loc text, p_prod text) returns numeric language sql as $$
  select coalesce((select quantity_on_hand from inventory_stock_balances
    where location_id = pg_temp.id(p_loc) and product_id = pg_temp.id(p_prod)), 0) $$;
create function pg_temp.avgcost(p_branch text, p_prod text) returns numeric language sql as $$
  select avg_unit_cost_minor from inventory_branch_costs where branch_id = pg_temp.id(p_branch) and product_id = pg_temp.id(p_prod) $$;
create function pg_temp.mcount() returns bigint language sql as $$ select count(*) from inventory_movements $$;
create function pg_temp.mkuser(p_key text, p_salon text, p_role text, p_branch text default null) returns void language plpgsql as $$
declare v uuid;
begin
  insert into profiles default values returning id into v;
  insert into ids values (p_key, v);
  insert into salon_memberships(salon_id, user_id, role) values (pg_temp.id(p_salon), v, p_role);
  if p_branch is not null then
    insert into salon_branch_assignments(salon_id, branch_id, user_id) values (pg_temp.id(p_salon), pg_temp.id(p_branch), v);
  end if;
end $$;

-- ---------------------------------------------------------------- fixtures
insert into ids select k, gen_random_uuid() from unnest(array[
  'sa','sb','a1','a2','b1','catA','catB','P1','P2','PB','LA1','LA2','LB1']) k;
insert into salons(id, slug) values (pg_temp.id('sa'), 'salon-a'), (pg_temp.id('sb'), 'salon-b');
insert into salon_branches(id, salon_id, name) values
  (pg_temp.id('a1'), pg_temp.id('sa'), 'A1'), (pg_temp.id('a2'), pg_temp.id('sa'), 'A2'), (pg_temp.id('b1'), pg_temp.id('sb'), 'B1');
select pg_temp.mkuser('adminA', 'sa', 'admin');
select pg_temp.mkuser('ownerA', 'sa', 'owner');
select pg_temp.mkuser('managerA1', 'sa', 'manager', 'a1');
select pg_temp.mkuser('recepA1', 'sa', 'receptionist', 'a1');
select pg_temp.mkuser('staffA1', 'sa', 'staff', 'a1');
select pg_temp.mkuser('managerB1', 'sb', 'manager', 'b1');
insert into inventory_categories(id, salon_id, name) values
  (pg_temp.id('catA'), pg_temp.id('sa'), 'Hair treatments'), (pg_temp.id('catB'), pg_temp.id('sb'), 'Hair treatments');
insert into inventory_products(id, salon_id, sku, barcode, name, category_id, unit_of_measure, product_type,
  purchase_cost_minor, retail_price_minor, reorder_level, created_by) values
  (pg_temp.id('P1'), pg_temp.id('sa'), 'TRT-001', '6001234567890', 'Repair mask', pg_temp.id('catA'), 'each', 'both', 10000, 25000, 5, pg_temp.id('adminA')),
  (pg_temp.id('P2'), pg_temp.id('sa'), 'SHP-001', null, 'Shampoo 5L', pg_temp.id('catA'), 'ml', 'backbar', 800, 0, 1000, pg_temp.id('adminA'));
insert into inventory_locations(id, salon_id, branch_id, name, location_type) values
  (pg_temp.id('LA1'), pg_temp.id('sa'), pg_temp.id('a1'), 'Main stockroom', 'stockroom'),
  (pg_temp.id('LA2'), pg_temp.id('sa'), pg_temp.id('a2'), 'Main stockroom', 'stockroom'),
  (pg_temp.id('LB1'), pg_temp.id('sb'), pg_temp.id('b1'), 'Main stockroom', 'stockroom');

-- ------------------------------------------------- 1. catalogue constraints
select pg_temp.raises('duplicate SKU in same salon is rejected (case-insensitive)',
  $q$insert into inventory_products(salon_id,sku,name,unit_of_measure,product_type)
     values (pg_temp.id('sa'),' trt-001 ','Copy','each','retail')$q$, 'inventory_products_sku_uq');
select pg_temp.raises('duplicate barcode in same salon is rejected',
  $q$insert into inventory_products(salon_id,sku,barcode,name,unit_of_measure,product_type)
     values (pg_temp.id('sa'),'X1','6001234567890','Copy','each','retail')$q$, 'inventory_products_barcode_uq');
insert into inventory_products(salon_id, sku, barcode, name, unit_of_measure, product_type)
  values (pg_temp.id('sb'), 'TRT-001', '6001234567890', 'Other salon same codes', 'each', 'retail');
select pg_temp.ok('same SKU and barcode are allowed in a different salon', true);
select pg_temp.raises('negative purchase cost rejected',
  $q$insert into inventory_products(salon_id,sku,name,unit_of_measure,product_type,purchase_cost_minor)
     values (pg_temp.id('sa'),'N1','Neg','each','retail',-1)$q$, 'purchase_cost_minor');
select pg_temp.raises('negative reorder level rejected',
  $q$insert into inventory_products(salon_id,sku,name,unit_of_measure,product_type,reorder_level)
     values (pg_temp.id('sa'),'N2','Neg','each','retail',-1)$q$ , 'reorder_level');
select pg_temp.raises('unsupported unit rejected',
  $q$insert into inventory_products(salon_id,sku,name,unit_of_measure,product_type)
     values (pg_temp.id('sa'),'N3','Bad unit','gallon','retail')$q$, 'unit_of_measure');
select pg_temp.raises('duplicate active category name rejected',
  $q$insert into inventory_categories(salon_id,name) values (pg_temp.id('sa'),' hair TREATMENTS ')$q$, 'inventory_categories_active_name_uq');
select pg_temp.raises('duplicate active location name in a branch rejected',
  $q$insert into inventory_locations(salon_id,branch_id,name) values (pg_temp.id('sa'),pg_temp.id('a1'),'main stockroom')$q$, 'inventory_locations_active_name_uq');
select pg_temp.ok('price history captured on insert',
  (select count(*) from inventory_product_price_history where product_id = pg_temp.id('P1')) = 1);
update inventory_products set retail_price_minor = 27500, updated_by = pg_temp.id('adminA') where id = pg_temp.id('P1');
select pg_temp.ok('price history captured on price change',
  (select count(*) from inventory_product_price_history where product_id = pg_temp.id('P1')) = 2);
update inventory_products set description = 'x' where id = pg_temp.id('P1');
select pg_temp.ok('price history not written for unrelated edits',
  (select count(*) from inventory_product_price_history where product_id = pg_temp.id('P1')) = 2);

-- ------------------------------------------------ 2. tenant/branch isolation
select pg_temp.raises('product cannot reference another salon''s category',
  $q$insert into inventory_products(salon_id,sku,name,unit_of_measure,product_type,category_id)
     values (pg_temp.id('sa'),'X9','Cross','each','retail',pg_temp.id('catB'))$q$, 'inventory_products_category_fk');
select pg_temp.raises('location cannot use another salon''s branch',
  $q$insert into inventory_locations(salon_id,branch_id,name) values (pg_temp.id('sa'),pg_temp.id('b1'),'Cross')$q$, 'inventory_locations_branch_fk');
select pg_temp.raises('balance cannot pair a location with the wrong branch',
  $q$insert into inventory_stock_balances(salon_id,branch_id,location_id,product_id,quantity_on_hand)
     values (pg_temp.id('sa'),pg_temp.id('a2'),pg_temp.id('LA1'),pg_temp.id('P1'),1)$q$, 'inventory_balances_location_fk');
select pg_temp.raises('movement cannot pair a location with the wrong branch',
  $q$insert into inventory_movements(salon_id,branch_id,location_id,product_id,movement_type,quantity_delta,unit_cost_minor,balance_after,idempotency_key,actor_id)
     values (pg_temp.id('sa'),pg_temp.id('a2'),pg_temp.id('LA1'),pg_temp.id('P1'),'opening',1,1,1,'cross-branch-1',pg_temp.id('adminA'))$q$, 'inventory_movements_location_fk');
select pg_temp.raises('stock change on another salon''s location is rejected',
  $q$select pg_temp.sc('sb','managerB1','LA1','P1','opening',5,10000,null,'k-xsalon-1')$q$, 'location_not_found');
select pg_temp.raises('stock change for another salon''s product is rejected',
  $q$select pg_temp.sc('sb','managerB1','LB1','P1','opening',5,10000,null,'k-xsalon-2')$q$, 'product_not_found');

-- ---------------------------------------------------------- 3. authorisation
select pg_temp.raises('manager of another salon is forbidden',
  $q$select pg_temp.sc('sa','managerB1','LA1','P1','opening',5,10000,null,'k-auth-0001')$q$, 'forbidden');
select pg_temp.raises('manager not assigned to the branch is forbidden',
  $q$select pg_temp.sc('sa','managerA1','LA2','P1','opening',5,10000,null,'k-auth-0002')$q$, 'forbidden');
select pg_temp.raises('receptionist cannot change stock',
  $q$select pg_temp.sc('sa','recepA1','LA1','P1','opening',5,10000,null,'k-auth-0003')$q$, 'forbidden');
select pg_temp.raises('staff cannot change stock',
  $q$select pg_temp.sc('sa','staffA1','LA1','P1','opening',5,10000,null,'k-auth-0004')$q$, 'forbidden');
select pg_temp.raises('unknown actor is forbidden',
  $q$select public.record_inventory_stock_change_for_salon(gen_random_uuid(),pg_temp.id('sa'),pg_temp.id('LA1'),pg_temp.id('P1'),'opening',5,10000,null,'k-auth-0005')$q$, 'forbidden');
update profiles set suspended_at = now() where id = pg_temp.id('managerA1');
select pg_temp.raises('suspended manager is forbidden',
  $q$select pg_temp.sc('sa','managerA1','LA1','P1','opening',5,10000,null,'k-auth-0006')$q$, 'forbidden');
update profiles set suspended_at = null where id = pg_temp.id('managerA1');
select pg_temp.ok('no movements were written by rejected calls', pg_temp.mcount() = 0);

-- ----------------------------------------------- 4. stock changes and costing
select pg_temp.sc('sa', 'managerA1', 'LA1', 'P1', 'opening', 10, 10000, null, 'k-open-0001');
select pg_temp.ok('opening balance posts 10 units', pg_temp.bal('LA1', 'P1') = 10);
select pg_temp.ok('opening balance sets average cost', pg_temp.avgcost('a1', 'P1') = 10000);
select pg_temp.raises('second opening balance for same product/location is rejected',
  $q$select pg_temp.sc('sa','managerA1','LA1','P1','opening',3,10000,null,'k-open-0002')$q$, 'opening_already_recorded');
select pg_temp.sc('sa', 'managerA1', 'LA1', 'P1', 'adjustment', 10, 12000, 'Stock count correction', 'k-adj-00001');
select pg_temp.ok('positive adjustment adds 10 units', pg_temp.bal('LA1', 'P1') = 20);
select pg_temp.ok('weighted average cost = (10*10000 + 10*12000)/20 = 11000', pg_temp.avgcost('a1', 'P1') = 11000);
select pg_temp.sc('sa', 'ownerA', 'LA1', 'P1', 'wastage', -2, null, 'Spilled during mixing', 'k-wst-00001');
select pg_temp.ok('wastage reduces stock to 18', pg_temp.bal('LA1', 'P1') = 18);
select pg_temp.ok('outbound movement does not change average cost', pg_temp.avgcost('a1', 'P1') = 11000);
select pg_temp.ok('outbound movement records the average cost snapshot',
  (select unit_cost_minor from inventory_movements where idempotency_key = 'k-wst-00001') = 11000);
select pg_temp.ok('movement stores balance_after',
  (select balance_after from inventory_movements where idempotency_key = 'k-wst-00001') = 18);
select pg_temp.sc('sa', 'adminA', 'LA1', 'P1', 'damaged', -1, null, 'Bottle cracked in delivery', 'k-dmg-00001');
select pg_temp.ok('damaged stock reduces to 17', pg_temp.bal('LA1', 'P1') = 17);

select pg_temp.raises('negative stock is rejected',
  $q$select pg_temp.sc('sa','adminA','LA1','P1','wastage',-100,null,'too many','k-neg-00001')$q$, 'insufficient_stock');
select pg_temp.ok('rejected negative stock leaves the balance unchanged', pg_temp.bal('LA1', 'P1') = 17);
select pg_temp.raises('adjustment without reason is rejected',
  $q$select pg_temp.sc('sa','adminA','LA1','P1','adjustment',1,null,'  ','k-rsn-00001')$q$, 'reason_required');
select pg_temp.raises('wastage without reason is rejected',
  $q$select pg_temp.sc('sa','adminA','LA1','P1','wastage',-1,null,null,'k-rsn-00002')$q$, 'reason_required');
select pg_temp.raises('wastage must be negative',
  $q$select pg_temp.sc('sa','adminA','LA1','P1','wastage',1,null,'wrong sign','k-sgn-00001')$q$, 'invalid_quantity');
select pg_temp.raises('quantity with more than 3 decimals is rejected',
  $q$select pg_temp.sc('sa','adminA','LA1','P1','adjustment',0.0001,5,'tiny','k-prc-00001')$q$, 'invalid_quantity');
select pg_temp.raises('zero quantity is rejected',
  $q$select pg_temp.sc('sa','adminA','LA1','P1','adjustment',0,5,'zero','k-zero-0001')$q$, 'invalid_quantity');
select pg_temp.raises('opening balance requires a unit cost',
  $q$select pg_temp.sc('sa','adminA','LA2','P1','opening',5,null,null,'k-cost-0001')$q$, 'unit_cost_required');
select pg_temp.raises('invalid movement type is rejected',
  $q$select pg_temp.sc('sa','adminA','LA1','P1','sale',-1,null,'nope','k-typ-00001')$q$, 'invalid_movement_type');
select pg_temp.sc('sa', 'adminA', 'LA1', 'P2', 'opening', 2500.5, 0.8, null, 'k-frac-0001');
select pg_temp.ok('fractional quantities (ml) and sub-shilling costs are supported',
  pg_temp.bal('LA1', 'P2') = 2500.500 and pg_temp.avgcost('a1', 'P2') = 0.8);

-- ----------------------------------------------------------- 5. idempotency
select pg_temp.ok('baseline ledger count before idempotency tests', pg_temp.mcount() = 5);
select pg_temp.ok('identical retry replays the original result',
  (pg_temp.sc('sa', 'ownerA', 'LA1', 'P1', 'wastage', -2, null, 'Spilled during mixing', 'k-wst-00001') ->> 'replayed') = 'true');
select pg_temp.ok('identical retry does not add a movement or change stock',
  pg_temp.mcount() = 5 and pg_temp.bal('LA1', 'P1') = 17);
select pg_temp.raises('same key with different quantity is rejected',
  $q$select pg_temp.sc('sa','ownerA','LA1','P1','wastage',-3,null,'Spilled during mixing','k-wst-00001')$q$, 'idempotency_conflict');
select pg_temp.raises('same key with different product is rejected',
  $q$select pg_temp.sc('sa','ownerA','LA1','P2','wastage',-2,null,'Spilled during mixing','k-wst-00001')$q$, 'idempotency_conflict');
select pg_temp.raises('same key by a different actor is rejected',
  $q$select pg_temp.sc('sa','adminA','LA1','P1','wastage',-2,null,'Spilled during mixing','k-wst-00001')$q$, 'idempotency_conflict');
select pg_temp.raises('same key reused for a transfer is rejected',
  $q$select pg_temp.tr('sa','ownerA','LA1','LA2','P1',2,'Spilled during mixing','k-wst-00001')$q$, 'idempotency_conflict');
select pg_temp.raises('short idempotency key is rejected',
  $q$select pg_temp.sc('sa','adminA','LA1','P1','wastage',-1,null,'short key','k1')$q$, 'invalid_idempotency_key');
select pg_temp.ok('a rejected request does not consume its idempotency key',
  not exists (select 1 from inventory_idempotency_keys where idempotency_key in ('k-neg-00001', 'k-rsn-00001', 'k-cost-0001')));

-- --------------------------------------------------------------- 6. transfers
select pg_temp.ok('salon-wide stock before transfer', (select sum(quantity_on_hand) from inventory_stock_balances where product_id = pg_temp.id('P1')) = 17);
select pg_temp.tr('sa', 'managerA1', 'LA1', 'LA2', 'P1', 5, 'Restock second branch', 'k-trf-00001');
select pg_temp.ok('transfer debits source and credits destination', pg_temp.bal('LA1', 'P1') = 12 and pg_temp.bal('LA2', 'P1') = 5);
select pg_temp.ok('transfer conserves salon-wide stock',
  (select sum(quantity_on_hand) from inventory_stock_balances where product_id = pg_temp.id('P1')) = 17);
select pg_temp.ok('transfer writes exactly two paired movements',
  (select count(*) from inventory_movements where movement_type in ('transfer_in', 'transfer_out')
     and idempotency_key = 'k-trf-00001') = 2
  and (select count(distinct transfer_id) from inventory_movements where idempotency_key = 'k-trf-00001') = 1
  and (select sum(quantity_delta) from inventory_movements where idempotency_key = 'k-trf-00001') = 0);
select pg_temp.ok('destination branch inherits the source average cost', pg_temp.avgcost('a2', 'P1') = 11000);
select pg_temp.ok('transfer replay returns original result without moving stock',
  (pg_temp.tr('sa', 'managerA1', 'LA1', 'LA2', 'P1', 5, 'Restock second branch', 'k-trf-00001') ->> 'replayed') = 'true'
  and pg_temp.bal('LA1', 'P1') = 12 and pg_temp.bal('LA2', 'P1') = 5);
select pg_temp.raises('transfer with insufficient stock fails',
  $q$select pg_temp.tr('sa','managerA1','LA1','LA2','P1',500,'Too much','k-trf-00002')$q$, 'insufficient_stock');
select pg_temp.ok('failed transfer changed neither side, wrote no movement, and left no key',
  pg_temp.bal('LA1', 'P1') = 12 and pg_temp.bal('LA2', 'P1') = 5
  and not exists (select 1 from inventory_movements where idempotency_key = 'k-trf-00002')
  and not exists (select 1 from inventory_idempotency_keys where idempotency_key = 'k-trf-00002'));
select pg_temp.raises('manager cannot transfer out of a branch they are not assigned to',
  $q$select pg_temp.tr('sa','managerA1','LA2','LA1','P1',1,'Not my branch','k-trf-00003')$q$, 'forbidden');
select pg_temp.raises('receptionist cannot transfer',
  $q$select pg_temp.tr('sa','recepA1','LA1','LA2','P1',1,'No rights','k-trf-00004')$q$, 'forbidden');
select pg_temp.raises('transfer to another salon''s location is rejected',
  $q$select pg_temp.tr('sa','adminA','LA1','LB1','P1',1,'Cross salon','k-trf-00005')$q$, 'location_not_found');
select pg_temp.raises('transfer to the same location is rejected',
  $q$select pg_temp.tr('sa','adminA','LA1','LA1','P1',1,'Same place','k-trf-00006')$q$, 'same_location');
select pg_temp.raises('transfer requires a reason',
  $q$select pg_temp.tr('sa','adminA','LA1','LA2','P1',1,'','k-trf-00007')$q$, 'reason_required');
select pg_temp.tr('sa', 'adminA', 'LA2', 'LA1', 'P1', 1, 'Return one unit', 'k-trf-00008');
select pg_temp.ok('admin can transfer in the other direction', pg_temp.bal('LA1', 'P1') = 13 and pg_temp.bal('LA2', 'P1') = 4);
-- weighted average blends on transfer-in when the destination already holds stock at a different cost
select pg_temp.sc('sa', 'adminA', 'LA2', 'P1', 'adjustment', 4, 15000, 'Cheaper supplier batch', 'k-adj-00002');
select pg_temp.ok('destination average is blended: (4*11000 + 4*15000)/8 = 13000', pg_temp.avgcost('a2', 'P1') = 13000);

-- ------------------------------------------------- 7. archive, units, history
update inventory_products set active = false where id = pg_temp.id('P2');
select pg_temp.ok('archiving sets archived_at', (select archived_at is not null from inventory_products where id = pg_temp.id('P2')));
select pg_temp.raises('archived product cannot receive an opening balance',
  $q$select pg_temp.sc('sa','adminA','LA2','P2','opening',5,100,null,'k-arch-0001')$q$, 'product_inactive');
select pg_temp.sc('sa', 'adminA', 'LA1', 'P2', 'wastage', -100, null, 'Expired batch written off', 'k-arch-0002');
select pg_temp.ok('archived product can still be written off', pg_temp.bal('LA1', 'P2') = 2400.5);
select pg_temp.ok('history of an archived product is retained',
  (select count(*) from inventory_movements where product_id = pg_temp.id('P2')) = 2);
update inventory_products set active = true where id = pg_temp.id('P2');
select pg_temp.ok('restoring clears archived_at', (select archived_at is null from inventory_products where id = pg_temp.id('P2')));
select pg_temp.raises('unit cannot change once movements exist',
  $q$update inventory_products set unit_of_measure = 'l' where id = pg_temp.id('P2')$q$, 'inventory_unit_locked');
select pg_temp.raises('product salon cannot be changed',
  $q$update inventory_products set salon_id = pg_temp.id('sb') where id = pg_temp.id('P1')$q$, 'inventory_tenant_immutable');
select pg_temp.raises('location branch cannot be changed',
  $q$update inventory_locations set branch_id = pg_temp.id('a2') where id = pg_temp.id('LA1')$q$, 'inventory_tenant_immutable');
select pg_temp.raises('product with movements cannot be deleted',
  $q$delete from inventory_products where id = pg_temp.id('P1')$q$, 'violates foreign key');

-- -------------------------------------------------------- 8. ledger immutability
select pg_temp.raises('movements cannot be updated', $q$update inventory_movements set quantity_delta = 999$q$, 'inventory_movement_immutable');
select pg_temp.raises('movements cannot be deleted', $q$delete from inventory_movements$q$, 'inventory_movement_immutable');
select pg_temp.raises('movements cannot be truncated', $q$truncate inventory_movements$q$, 'inventory_movement_immutable');
select pg_temp.raises('a manual movement insert cannot bypass the sign rules',
  $q$insert into inventory_movements(salon_id,branch_id,location_id,product_id,movement_type,quantity_delta,unit_cost_minor,balance_after,idempotency_key,actor_id)
     values (pg_temp.id('sa'),pg_temp.id('a1'),pg_temp.id('LA1'),pg_temp.id('P1'),'sale',5,1,1,'k-sign-0001',pg_temp.id('adminA'))$q$, 'inventory_movements_direction_chk');
select pg_temp.raises('a manual adjustment insert without reason is rejected by the table',
  $q$insert into inventory_movements(salon_id,branch_id,location_id,product_id,movement_type,quantity_delta,unit_cost_minor,balance_after,idempotency_key,actor_id)
     values (pg_temp.id('sa'),pg_temp.id('a1'),pg_temp.id('LA1'),pg_temp.id('P1'),'adjustment',5,1,1,'k-rsn-direct',pg_temp.id('adminA'))$q$, 'inventory_movements_reason_chk');

-- ------------------------------------------- 9. ledger/balance consistency
select pg_temp.ok('balances match the ledger for salon A (no drift)', (select count(*) from inventory_balance_drift(pg_temp.id('sa'))) = 0);
select pg_temp.ok('audit trail exists for every stock operation',
  (select count(*) from audit_logs where salon_id = pg_temp.id('sa') and action like 'inventory.%') = 9);
select pg_temp.ok('audit log captures actor and reason',
  exists (select 1 from audit_logs where action = 'inventory.stock.wastage' and actor_id = pg_temp.id('ownerA')
          and meta ->> 'reason' = 'Spilled during mixing'));

-- ------------------------------------------------- 10. grants, RLS, privileges
select pg_temp.ok('RLS enabled on every inventory table',
  (select bool_and(relrowsecurity) from pg_class where relname in (
    'inventory_categories','inventory_products','inventory_product_price_history','inventory_locations',
    'inventory_branch_costs','inventory_stock_balances','inventory_idempotency_keys','inventory_movements')));
select pg_temp.ok('anon and authenticated have no privileges on any inventory table',
  not exists (select 1 from information_schema.role_table_grants
    where table_schema = 'public' and table_name like 'inventory\_%' and grantee in ('anon', 'authenticated', 'PUBLIC')));
select pg_temp.ok('service_role cannot write balances, costs or movements directly',
  not has_table_privilege('service_role', 'public.inventory_stock_balances', 'insert')
  and not has_table_privilege('service_role', 'public.inventory_stock_balances', 'update')
  and not has_table_privilege('service_role', 'public.inventory_branch_costs', 'update')
  and not has_table_privilege('service_role', 'public.inventory_movements', 'insert')
  and not has_table_privilege('service_role', 'public.inventory_movements', 'update')
  and not has_table_privilege('service_role', 'public.inventory_movements', 'delete')
  and not has_table_privilege('service_role', 'public.inventory_idempotency_keys', 'select'));
select pg_temp.ok('service_role can read the ledger and balances and maintain the catalogue',
  has_table_privilege('service_role', 'public.inventory_movements', 'select')
  and has_table_privilege('service_role', 'public.inventory_stock_balances', 'select')
  and has_table_privilege('service_role', 'public.inventory_products', 'update')
  and not has_table_privilege('service_role', 'public.inventory_products', 'delete'));
select pg_temp.ok('internal posting/auth helpers are not callable by any API role',
  not has_function_privilege('service_role', 'public.post_inventory_movement(uuid,uuid,uuid,uuid,text,numeric,numeric,text,uuid,uuid,text,smallint,uuid,text)', 'execute')
  and not has_function_privilege('service_role', 'public.inventory_actor_can_access_branch(uuid,uuid,uuid,text[])', 'execute')
  and not has_function_privilege('authenticated', 'public.post_inventory_movement(uuid,uuid,uuid,uuid,text,numeric,numeric,text,uuid,uuid,text,smallint,uuid,text)', 'execute'));
select pg_temp.ok('stock functions are executable by service_role only',
  has_function_privilege('service_role', 'public.record_inventory_stock_change_for_salon(uuid,uuid,uuid,uuid,text,numeric,numeric,text,text)', 'execute')
  and has_function_privilege('service_role', 'public.transfer_inventory_stock_for_salon(uuid,uuid,uuid,uuid,uuid,numeric,text,text)', 'execute')
  and not has_function_privilege('anon', 'public.record_inventory_stock_change_for_salon(uuid,uuid,uuid,uuid,text,numeric,numeric,text,text)', 'execute')
  and not has_function_privilege('authenticated', 'public.transfer_inventory_stock_for_salon(uuid,uuid,uuid,uuid,uuid,numeric,text,text)', 'execute'));
set local role service_role;
select pg_temp.raises('service_role direct balance edit is denied', $q$update inventory_stock_balances set quantity_on_hand = 999$q$, 'permission denied');
select pg_temp.raises('service_role direct movement insert is denied',
  $q$insert into inventory_movements(salon_id,branch_id,location_id,product_id,movement_type,quantity_delta,unit_cost_minor,balance_after,idempotency_key,actor_id)
     values (gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),'opening',1,1,1,'k-direct-001',gen_random_uuid())$q$, 'permission denied');
select pg_temp.raises('service_role movement delete is denied', $q$delete from inventory_movements$q$, 'permission denied');
reset role;
set local role authenticated;
select pg_temp.raises('authenticated cannot read products', $q$select * from inventory_products$q$, 'permission denied');
reset role;

rollback;
\echo 'ALL INVENTORY DATABASE TESTS PASSED'
