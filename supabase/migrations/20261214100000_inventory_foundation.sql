-- Inventory foundation (Phases 1-3): catalogue, locations, branch stock, immutable ledger.
--
-- Additive only: creates new inventory_* tables and functions; changes no existing table or data.
-- NOT applied to any live Supabase project. Review, then apply to an isolated local/branch database first.
--
-- Conventions (match the existing repository):
--   * every row carries salon_id; physical stock is also branch-scoped; composite FKs enforce tenant boundaries
--   * browser roles (anon, authenticated) have no table access; the server uses service_role
--   * stock changes happen ONLY through SECURITY DEFINER *_for_salon functions that verify the actor
--   * money is stored in integer/decimal KES MINOR UNITS (1 KES = 100) in columns suffixed _minor
--   * costing method: WEIGHTED AVERAGE per (salon, branch, product), see inventory_branch_costs
--   * quantities are numeric(14,3); a product's unit is fixed, no implicit unit conversion exists
begin;

-- ---------------------------------------------------------------- categories
create table public.inventory_categories (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id),
  name text not null check (length(btrim(name)) between 2 and 80),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint inventory_categories_salon_id_id_uq unique (salon_id, id)
);
create unique index inventory_categories_active_name_uq
  on public.inventory_categories (salon_id, lower(btrim(name))) where active;

-- ------------------------------------------------------------------ products
create table public.inventory_products (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id),
  sku text not null check (length(btrim(sku)) between 1 and 64),
  barcode text check (barcode is null or length(btrim(barcode)) between 1 and 64),
  name text not null check (length(btrim(name)) between 2 and 160),
  description text check (description is null or length(description) <= 2000),
  category_id uuid,
  brand text check (brand is null or length(brand) <= 80),
  unit_of_measure text not null check (unit_of_measure in ('each','ml','l','g','kg')),
  product_type text not null check (product_type in ('retail','backbar','both')),
  -- reference/last purchase cost; valuation uses inventory_branch_costs (weighted average), not this column
  purchase_cost_minor integer not null default 0 check (purchase_cost_minor >= 0),
  retail_price_minor integer not null default 0 check (retail_price_minor >= 0),
  reorder_level numeric(14,3) not null default 0 check (reorder_level >= 0),
  active boolean not null default true,
  archived_at timestamptz,
  created_by uuid,
  updated_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint inventory_products_salon_id_id_uq unique (salon_id, id),
  constraint inventory_products_category_fk
    foreign key (salon_id, category_id) references public.inventory_categories (salon_id, id),
  constraint inventory_products_archive_state check ((active and archived_at is null) or (not active and archived_at is not null))
);
create unique index inventory_products_sku_uq on public.inventory_products (salon_id, lower(btrim(sku)));
create unique index inventory_products_barcode_uq on public.inventory_products (salon_id, btrim(barcode)) where barcode is not null;
create index inventory_products_category_idx on public.inventory_products (salon_id, category_id);
create index inventory_products_name_idx on public.inventory_products (salon_id, active, lower(name));

create table public.inventory_product_price_history (
  id bigint generated always as identity primary key,
  salon_id uuid not null,
  product_id uuid not null,
  purchase_cost_minor integer not null,
  retail_price_minor integer not null,
  changed_by uuid,
  changed_at timestamptz not null default now(),
  constraint inventory_price_history_product_fk
    foreign key (salon_id, product_id) references public.inventory_products (salon_id, id)
);
create index inventory_price_history_product_idx on public.inventory_product_price_history (salon_id, product_id, changed_at desc);

-- ----------------------------------------------------------------- locations
create table public.inventory_locations (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id),
  branch_id uuid not null,
  name text not null check (length(btrim(name)) between 2 and 80),
  location_type text not null default 'stockroom' check (location_type in ('stockroom','retail_floor','backbar','quarantine')),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint inventory_locations_branch_fk
    foreign key (salon_id, branch_id) references public.salon_branches (salon_id, id),
  constraint inventory_locations_salon_id_id_uq unique (salon_id, id),
  constraint inventory_locations_salon_branch_id_uq unique (salon_id, branch_id, id)
);
create unique index inventory_locations_active_name_uq
  on public.inventory_locations (salon_id, branch_id, lower(btrim(name))) where active;

-- ------------------------------------------------- weighted average cost rows
-- Also the serialisation point: every stock change for (salon, branch, product) locks this row first.
create table public.inventory_branch_costs (
  salon_id uuid not null,
  branch_id uuid not null,
  product_id uuid not null,
  avg_unit_cost_minor numeric(18,4) check (avg_unit_cost_minor is null or avg_unit_cost_minor >= 0),
  updated_at timestamptz not null default now(),
  primary key (salon_id, branch_id, product_id),
  constraint inventory_branch_costs_branch_fk
    foreign key (salon_id, branch_id) references public.salon_branches (salon_id, id),
  constraint inventory_branch_costs_product_fk
    foreign key (salon_id, product_id) references public.inventory_products (salon_id, id)
);

-- ------------------------------------------------------------ stock balances
-- A projection of inventory_movements. Application roles can SELECT only.
create table public.inventory_stock_balances (
  salon_id uuid not null,
  branch_id uuid not null,
  location_id uuid not null,
  product_id uuid not null,
  quantity_on_hand numeric(14,3) not null default 0 check (quantity_on_hand >= 0),
  updated_at timestamptz not null default now(),
  primary key (salon_id, location_id, product_id),
  constraint inventory_balances_location_fk
    foreign key (salon_id, branch_id, location_id) references public.inventory_locations (salon_id, branch_id, id),
  constraint inventory_balances_product_fk
    foreign key (salon_id, product_id) references public.inventory_products (salon_id, id)
);
create index inventory_balances_branch_product_idx on public.inventory_stock_balances (salon_id, branch_id, product_id);
create index inventory_balances_product_idx on public.inventory_stock_balances (salon_id, product_id);

-- ------------------------------------------------------------ idempotency keys
create table public.inventory_idempotency_keys (
  salon_id uuid not null references public.salons(id),
  idempotency_key text not null check (length(idempotency_key) between 8 and 100),
  request_hash text not null,
  result jsonb,
  created_at timestamptz not null default now(),
  primary key (salon_id, idempotency_key)
);

-- --------------------------------------------------------- movement ledger
create table public.inventory_movements (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null,
  branch_id uuid not null,
  location_id uuid not null,
  product_id uuid not null,
  movement_type text not null check (movement_type in (
    'opening','receipt','sale','service_consumption','transfer_in','transfer_out',
    'adjustment','customer_return','supplier_return','damaged','wastage')),
  quantity_delta numeric(14,3) not null check (quantity_delta <> 0),
  unit_cost_minor numeric(18,4) not null check (unit_cost_minor >= 0),
  balance_after numeric(14,3) not null check (balance_after >= 0),
  source_type text check (source_type is null or length(source_type) <= 40),
  source_id uuid,
  transfer_id uuid,
  idempotency_key text not null check (length(idempotency_key) between 8 and 100),
  leg smallint not null default 1 check (leg > 0),
  actor_id uuid not null,
  reason text check (reason is null or length(reason) <= 500),
  created_at timestamptz not null default now(),
  constraint inventory_movements_location_fk
    foreign key (salon_id, branch_id, location_id) references public.inventory_locations (salon_id, branch_id, id),
  constraint inventory_movements_product_fk
    foreign key (salon_id, product_id) references public.inventory_products (salon_id, id),
  constraint inventory_movements_key_leg_uq unique (salon_id, idempotency_key, leg),
  constraint inventory_movements_direction_chk check (
    (movement_type in ('opening','receipt','transfer_in','customer_return') and quantity_delta > 0)
    or (movement_type in ('sale','service_consumption','transfer_out','supplier_return','damaged','wastage') and quantity_delta < 0)
    or movement_type = 'adjustment'),
  constraint inventory_movements_reason_chk check (
    movement_type not in ('adjustment','damaged','wastage') or length(btrim(coalesce(reason,''))) >= 3),
  constraint inventory_movements_transfer_chk check (
    (movement_type in ('transfer_in','transfer_out')) = (transfer_id is not null))
);
create index inventory_movements_product_time_idx on public.inventory_movements (salon_id, branch_id, product_id, created_at desc);
create index inventory_movements_time_idx on public.inventory_movements (salon_id, created_at desc);
create index inventory_movements_source_idx on public.inventory_movements (salon_id, source_type, source_id);
create index inventory_movements_transfer_idx on public.inventory_movements (salon_id, transfer_id) where transfer_id is not null;
create index inventory_movements_location_idx on public.inventory_movements (salon_id, location_id, product_id);

-- ------------------------------------------------------------------ triggers
create function public.inventory_touch_updated_at() returns trigger language plpgsql
set search_path = public, pg_temp as $$
begin new.updated_at := now(); return new; end;
$$;
create trigger inventory_categories_touch before update on public.inventory_categories
  for each row execute function public.inventory_touch_updated_at();
create trigger inventory_products_touch before update on public.inventory_products
  for each row execute function public.inventory_touch_updated_at();
create trigger inventory_locations_touch before update on public.inventory_locations
  for each row execute function public.inventory_touch_updated_at();

create function public.inventory_product_guard() returns trigger language plpgsql
set search_path = public, pg_temp as $$
begin
  if new.salon_id is distinct from old.salon_id then raise exception 'inventory_tenant_immutable'; end if;
  if new.unit_of_measure is distinct from old.unit_of_measure
     and exists (select 1 from public.inventory_movements m where m.salon_id = old.salon_id and m.product_id = old.id) then
    raise exception 'inventory_unit_locked';
  end if;
  if new.active is distinct from old.active then
    new.archived_at := case when new.active then null else coalesce(new.archived_at, now()) end;
  end if;
  return new;
end;
$$;
create trigger inventory_products_guard before update on public.inventory_products
  for each row execute function public.inventory_product_guard();

create function public.inventory_location_guard() returns trigger language plpgsql
set search_path = public, pg_temp as $$
begin
  if new.salon_id is distinct from old.salon_id or new.branch_id is distinct from old.branch_id then
    raise exception 'inventory_tenant_immutable';
  end if;
  return new;
end;
$$;
create trigger inventory_locations_guard before update on public.inventory_locations
  for each row execute function public.inventory_location_guard();

create function public.inventory_record_price_history() returns trigger language plpgsql
set search_path = public, pg_temp as $$
begin
  if tg_op = 'INSERT'
     or new.purchase_cost_minor is distinct from old.purchase_cost_minor
     or new.retail_price_minor is distinct from old.retail_price_minor then
    insert into public.inventory_product_price_history (salon_id, product_id, purchase_cost_minor, retail_price_minor, changed_by)
    values (new.salon_id, new.id, new.purchase_cost_minor, new.retail_price_minor, coalesce(new.updated_by, new.created_by));
  end if;
  return new;
end;
$$;
create trigger inventory_products_price_history after insert or update on public.inventory_products
  for each row execute function public.inventory_record_price_history();

create function public.inventory_movements_immutable() returns trigger language plpgsql
set search_path = public, pg_temp as $$
begin raise exception 'inventory_movement_immutable'; end;
$$;
create trigger inventory_movements_no_update_delete before update or delete on public.inventory_movements
  for each row execute function public.inventory_movements_immutable();
create trigger inventory_movements_no_truncate before truncate on public.inventory_movements
  for each statement execute function public.inventory_movements_immutable();

-- --------------------------------------------------------------- RLS + grants
alter table public.inventory_categories enable row level security;
alter table public.inventory_products enable row level security;
alter table public.inventory_product_price_history enable row level security;
alter table public.inventory_locations enable row level security;
alter table public.inventory_branch_costs enable row level security;
alter table public.inventory_stock_balances enable row level security;
alter table public.inventory_idempotency_keys enable row level security;
alter table public.inventory_movements enable row level security;

revoke all on public.inventory_categories, public.inventory_products, public.inventory_product_price_history,
  public.inventory_locations, public.inventory_branch_costs, public.inventory_stock_balances,
  public.inventory_idempotency_keys, public.inventory_movements from public, anon, authenticated;
revoke all on public.inventory_categories, public.inventory_products, public.inventory_product_price_history,
  public.inventory_locations, public.inventory_branch_costs, public.inventory_stock_balances,
  public.inventory_idempotency_keys, public.inventory_movements from service_role;

-- catalogue tables: server CRUD (no DELETE: archive instead)
grant select, insert, update on public.inventory_categories, public.inventory_products, public.inventory_locations to service_role;
-- projections and ledgers: read-only for the API; writes happen only inside SECURITY DEFINER functions
grant select on public.inventory_product_price_history, public.inventory_branch_costs,
  public.inventory_stock_balances, public.inventory_movements to service_role;

-- ---------------------------------------------------------------- functions
create function public.inventory_actor_can_access_branch(p_actor uuid, p_salon uuid, p_branch uuid, p_roles text[])
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1
    from public.salon_memberships m
    join public.profiles p on p.id = m.user_id
    join public.salon_branches b on b.salon_id = p_salon and b.id = p_branch and b.active
    where m.salon_id = p_salon and m.user_id = p_actor and m.active
      and p.suspended_at is null and p.deleted_at is null
      and m.role = any (p_roles)
      and (m.role in ('owner','admin')
           or exists (select 1 from public.salon_branch_assignments ba
                      where ba.salon_id = p_salon and ba.user_id = p_actor and ba.branch_id = p_branch and ba.active))
  );
$$;

-- Returns NULL for a new operation, the stored result for an identical retry; raises on key reuse with different input.
create function public.inventory_begin_idempotent(p_salon uuid, p_key text, p_hash text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare v_inserted integer; v_hash text; v_result jsonb;
begin
  if length(coalesce(p_key, '')) < 8 or length(p_key) > 100 then raise exception 'invalid_idempotency_key'; end if;
  insert into public.inventory_idempotency_keys (salon_id, idempotency_key, request_hash)
  values (p_salon, p_key, p_hash)
  on conflict do nothing
  returning 1 into v_inserted;
  if v_inserted is not null then return null; end if;
  select request_hash, result into v_hash, v_result
  from public.inventory_idempotency_keys where salon_id = p_salon and idempotency_key = p_key;
  if v_hash is distinct from p_hash then raise exception 'idempotency_conflict'; end if;
  if v_result is null then raise exception 'idempotency_in_progress'; end if;
  return v_result || jsonb_build_object('replayed', true);
end;
$$;

-- The ONE place stock changes. Internal: callers must already have authorised the actor.
create function public.post_inventory_movement(
  p_salon uuid, p_branch uuid, p_location uuid, p_product uuid, p_type text, p_delta numeric,
  p_unit_cost numeric, p_source_type text, p_source_id uuid, p_transfer_id uuid,
  p_key text, p_leg smallint, p_actor uuid, p_reason text
) returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_prod public.inventory_products%rowtype;
  v_cost public.inventory_branch_costs%rowtype;
  v_bal public.inventory_stock_balances%rowtype;
  v_branch_qty numeric(14,3);
  v_new numeric(14,3);
  v_unit_cost numeric(18,4);
  v_new_avg numeric(18,4);
  v_id uuid;
begin
  if p_delta is null or p_delta = 0 or p_delta <> round(p_delta, 3) or abs(p_delta) >= 100000000000 then
    raise exception 'invalid_quantity';
  end if;
  if p_unit_cost is not null and p_unit_cost < 0 then raise exception 'invalid_unit_cost'; end if;
  if not exists (select 1 from public.inventory_locations l
                 where l.id = p_location and l.salon_id = p_salon and l.branch_id = p_branch and l.active) then
    raise exception 'location_not_found';
  end if;
  select * into v_prod from public.inventory_products where id = p_product and salon_id = p_salon;
  if not found then raise exception 'product_not_found'; end if;
  if not v_prod.active and p_type not in ('adjustment','wastage','damaged','supplier_return') then
    raise exception 'product_inactive';
  end if;

  -- lock order: branch/product cost row, then location/product balance row
  insert into public.inventory_branch_costs (salon_id, branch_id, product_id) values (p_salon, p_branch, p_product)
    on conflict do nothing;
  select * into v_cost from public.inventory_branch_costs
    where salon_id = p_salon and branch_id = p_branch and product_id = p_product for update;
  insert into public.inventory_stock_balances (salon_id, branch_id, location_id, product_id, quantity_on_hand)
    values (p_salon, p_branch, p_location, p_product, 0) on conflict do nothing;
  select * into v_bal from public.inventory_stock_balances
    where salon_id = p_salon and location_id = p_location and product_id = p_product for update;

  v_new := v_bal.quantity_on_hand + p_delta;
  if v_new < 0 then raise exception 'insufficient_stock'; end if;

  if p_delta > 0 then
    v_unit_cost := round(coalesce(p_unit_cost, v_cost.avg_unit_cost_minor), 4);
    if v_unit_cost is null then raise exception 'unit_cost_required'; end if;
    select coalesce(sum(quantity_on_hand), 0) into v_branch_qty
      from public.inventory_stock_balances where salon_id = p_salon and branch_id = p_branch and product_id = p_product;
    v_new_avg := case
      when v_branch_qty <= 0 or v_cost.avg_unit_cost_minor is null then v_unit_cost
      else round((v_branch_qty * v_cost.avg_unit_cost_minor + p_delta * v_unit_cost) / (v_branch_qty + p_delta), 4)
    end;
    update public.inventory_branch_costs set avg_unit_cost_minor = v_new_avg, updated_at = now()
      where salon_id = p_salon and branch_id = p_branch and product_id = p_product;
  else
    v_unit_cost := coalesce(v_cost.avg_unit_cost_minor, 0);
  end if;

  insert into public.inventory_movements (
    salon_id, branch_id, location_id, product_id, movement_type, quantity_delta, unit_cost_minor, balance_after,
    source_type, source_id, transfer_id, idempotency_key, leg, actor_id, reason)
  values (p_salon, p_branch, p_location, p_product, p_type, p_delta, v_unit_cost, v_new,
    p_source_type, p_source_id, p_transfer_id, p_key, p_leg, p_actor, nullif(btrim(p_reason), ''))
  returning id into v_id;

  update public.inventory_stock_balances set quantity_on_hand = v_new, updated_at = now()
    where salon_id = p_salon and location_id = p_location and product_id = p_product;
  return v_id;
end;
$$;

-- Manual stock changes: opening balance, adjustment, damaged, wastage.
create function public.record_inventory_stock_change_for_salon(
  p_actor uuid, p_salon uuid, p_location uuid, p_product uuid, p_type text,
  p_delta numeric, p_unit_cost numeric, p_reason text, p_key text
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_branch uuid;
  v_replay jsonb;
  v_id uuid;
  v_balance numeric(14,3);
  v_result jsonb;
begin
  if p_type not in ('opening','adjustment','damaged','wastage') then raise exception 'invalid_movement_type'; end if;
  if p_delta is null or p_delta = 0 then raise exception 'invalid_quantity'; end if;
  if p_type = 'opening' and p_delta < 0 then raise exception 'invalid_quantity'; end if;
  if p_type in ('damaged','wastage') and p_delta > 0 then raise exception 'invalid_quantity'; end if;
  if p_type in ('adjustment','damaged','wastage') and length(btrim(coalesce(p_reason, ''))) < 3 then
    raise exception 'reason_required';
  end if;
  if p_type = 'opening' and p_unit_cost is null then raise exception 'unit_cost_required'; end if;

  select branch_id into v_branch from public.inventory_locations where id = p_location and salon_id = p_salon;
  if v_branch is null then raise exception 'location_not_found'; end if;
  if not public.inventory_actor_can_access_branch(p_actor, p_salon, v_branch, array['owner','admin','manager']) then
    raise exception 'forbidden';
  end if;

  v_replay := public.inventory_begin_idempotent(p_salon, p_key, md5(concat_ws('|', 'stock_change', p_actor, p_location,
    p_product, p_type, p_delta::numeric(14,3)::text, coalesce(p_unit_cost::numeric(18,4)::text, ''), coalesce(btrim(p_reason), ''))));
  if v_replay is not null then return v_replay; end if;

  if p_type = 'opening' and exists (select 1 from public.inventory_movements m
      where m.salon_id = p_salon and m.location_id = p_location and m.product_id = p_product) then
    raise exception 'opening_already_recorded';
  end if;

  v_id := public.post_inventory_movement(p_salon, v_branch, p_location, p_product, p_type, p_delta, p_unit_cost,
    'manual', null, null, p_key, 1::smallint, p_actor, p_reason);
  select balance_after into v_balance from public.inventory_movements where id = v_id;

  insert into public.audit_logs (actor_id, salon_id, action, entity, entity_id, meta)
  values (p_actor, p_salon, 'inventory.stock.' || p_type, 'inventory_movement', v_id::text,
    jsonb_build_object('branch_id', v_branch, 'location_id', p_location, 'product_id', p_product,
      'quantity_delta', p_delta, 'reason', nullif(btrim(p_reason), '')));

  v_result := jsonb_build_object('movement_id', v_id, 'balance_after', v_balance, 'replayed', false);
  update public.inventory_idempotency_keys set result = v_result where salon_id = p_salon and idempotency_key = p_key;
  return v_result;
end;
$$;

-- Atomic paired transfer between two locations of the same salon (same or different branch).
create function public.transfer_inventory_stock_for_salon(
  p_actor uuid, p_salon uuid, p_from_location uuid, p_to_location uuid, p_product uuid,
  p_quantity numeric, p_reason text, p_key text
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_from public.inventory_locations%rowtype;
  v_to public.inventory_locations%rowtype;
  v_replay jsonb;
  v_transfer uuid := gen_random_uuid();
  v_avg numeric(18,4);
  v_out uuid;
  v_in uuid;
  v_result jsonb;
begin
  if p_quantity is null or p_quantity <= 0 or p_quantity <> round(p_quantity, 3) then raise exception 'invalid_quantity'; end if;
  if p_from_location = p_to_location then raise exception 'same_location'; end if;
  if length(btrim(coalesce(p_reason, ''))) < 3 then raise exception 'reason_required'; end if;
  select * into v_from from public.inventory_locations where id = p_from_location and salon_id = p_salon and active;
  select * into v_to from public.inventory_locations where id = p_to_location and salon_id = p_salon and active;
  if v_from.id is null or v_to.id is null then raise exception 'location_not_found'; end if;
  if not public.inventory_actor_can_access_branch(p_actor, p_salon, v_from.branch_id, array['owner','admin','manager']) then
    raise exception 'forbidden';
  end if;
  if not exists (select 1 from public.inventory_products where id = p_product and salon_id = p_salon and active) then
    raise exception 'product_not_found';
  end if;

  v_replay := public.inventory_begin_idempotent(p_salon, p_key, md5(concat_ws('|', 'transfer', p_actor, p_from_location,
    p_to_location, p_product, p_quantity::numeric(14,3)::text, coalesce(btrim(p_reason), ''))));
  if v_replay is not null then return v_replay; end if;

  -- take all locks up front in a stable order so concurrent opposite transfers cannot deadlock
  insert into public.inventory_branch_costs (salon_id, branch_id, product_id)
    select p_salon, b, p_product from (select v_from.branch_id b union select v_to.branch_id) x on conflict do nothing;
  perform 1 from public.inventory_branch_costs
    where salon_id = p_salon and product_id = p_product and branch_id in (v_from.branch_id, v_to.branch_id)
    order by branch_id for update;
  insert into public.inventory_stock_balances (salon_id, branch_id, location_id, product_id, quantity_on_hand)
    values (p_salon, v_from.branch_id, v_from.id, p_product, 0), (p_salon, v_to.branch_id, v_to.id, p_product, 0)
    on conflict do nothing;
  perform 1 from public.inventory_stock_balances
    where salon_id = p_salon and product_id = p_product and location_id in (v_from.id, v_to.id)
    order by location_id for update;

  select avg_unit_cost_minor into v_avg from public.inventory_branch_costs
    where salon_id = p_salon and branch_id = v_from.branch_id and product_id = p_product;

  v_out := public.post_inventory_movement(p_salon, v_from.branch_id, v_from.id, p_product, 'transfer_out', -p_quantity,
    null, 'transfer', v_transfer, v_transfer, p_key, 1::smallint, p_actor, p_reason);
  v_in := public.post_inventory_movement(p_salon, v_to.branch_id, v_to.id, p_product, 'transfer_in', p_quantity,
    coalesce(v_avg, 0), 'transfer', v_transfer, v_transfer, p_key, 2::smallint, p_actor, p_reason);

  insert into public.audit_logs (actor_id, salon_id, action, entity, entity_id, meta)
  values (p_actor, p_salon, 'inventory.transfer.completed', 'inventory_transfer', v_transfer::text,
    jsonb_build_object('product_id', p_product, 'quantity', p_quantity, 'from_location_id', p_from_location,
      'to_location_id', p_to_location, 'from_branch_id', v_from.branch_id, 'to_branch_id', v_to.branch_id,
      'reason', btrim(p_reason)));

  v_result := jsonb_build_object('transfer_id', v_transfer, 'out_movement_id', v_out, 'in_movement_id', v_in, 'replayed', false);
  update public.inventory_idempotency_keys set result = v_result where salon_id = p_salon and idempotency_key = p_key;
  return v_result;
end;
$$;

-- Read-only integrity check: balances that disagree with the ledger (should always return zero rows).
create function public.inventory_balance_drift(p_salon uuid)
returns table (location_id uuid, product_id uuid, balance numeric, ledger_sum numeric)
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(b.location_id, m.location_id), coalesce(b.product_id, m.product_id),
         coalesce(b.quantity_on_hand, 0), coalesce(m.s, 0)
  from public.inventory_stock_balances b
  full join (select location_id, product_id, sum(quantity_delta) s from public.inventory_movements
             where salon_id = p_salon group by 1, 2) m
    on m.location_id = b.location_id and m.product_id = b.product_id
  where (b.salon_id = p_salon or b.salon_id is null)
    and coalesce(b.quantity_on_hand, 0) <> coalesce(m.s, 0);
$$;

revoke all on function public.inventory_actor_can_access_branch(uuid,uuid,uuid,text[]) from public, anon, authenticated, service_role;
revoke all on function public.inventory_begin_idempotent(uuid,text,text) from public, anon, authenticated, service_role;
revoke all on function public.post_inventory_movement(uuid,uuid,uuid,uuid,text,numeric,numeric,text,uuid,uuid,text,smallint,uuid,text) from public, anon, authenticated, service_role;
revoke all on function public.record_inventory_stock_change_for_salon(uuid,uuid,uuid,uuid,text,numeric,numeric,text,text) from public, anon, authenticated;
revoke all on function public.transfer_inventory_stock_for_salon(uuid,uuid,uuid,uuid,uuid,numeric,text,text) from public, anon, authenticated;
revoke all on function public.inventory_balance_drift(uuid) from public, anon, authenticated;
grant execute on function public.record_inventory_stock_change_for_salon(uuid,uuid,uuid,uuid,text,numeric,numeric,text,text) to service_role;
grant execute on function public.transfer_inventory_stock_for_salon(uuid,uuid,uuid,uuid,uuid,numeric,text,text) to service_role;
grant execute on function public.inventory_balance_drift(uuid) to service_role;

commit;
