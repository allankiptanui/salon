-- Lilland Inventory v1: approved 17-table, tenant-scoped schema foundation.
-- Depends on 20261227120000_inventory_tenant_dependencies_v1.sql.
-- This migration deliberately creates no stock-writing RPCs: the per-role
-- inventory permission matrix is not yet approved. All browser and service-role
-- direct writes to ledgers/projections remain revoked until those RPCs exist.
begin;

-- 1. Units: canonical measurement units used by variants and packaging.
create table public.inventory_units (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete restrict,
  code text not null check (code ~ '^[a-z][a-z0-9_]{0,15}$'),
  label text not null check (length(btrim(label)) between 1 and 40),
  dimension text not null check (dimension in ('count','volume','mass','length')),
  precision_scale smallint not null default 3 check (precision_scale between 0 and 6),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  constraint inventory_units_salon_id_uq unique (salon_id, id),
  constraint inventory_units_code_uq unique (salon_id, code)
);

-- 2. Categories.
create table public.inventory_categories (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete restrict,
  parent_id uuid,
  name text not null check (length(btrim(name)) between 2 and 80),
  description text check (description is null or length(description) <= 500),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint inventory_categories_salon_id_uq unique (salon_id, id),
  constraint inventory_categories_parent_fk
    foreign key (salon_id, parent_id) references public.inventory_categories(salon_id, id)
);
create unique index inventory_categories_active_name_uq
  on public.inventory_categories(salon_id, lower(btrim(name))) where active;
create index inventory_categories_parent_idx on public.inventory_categories(salon_id, parent_id);

-- 3. Products: catalogue identity, not the stock identity.
create table public.inventory_products (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete restrict,
  category_id uuid,
  name text not null check (length(btrim(name)) between 2 and 160),
  brand text check (brand is null or length(brand) <= 80),
  description text check (description is null or length(description) <= 2000),
  product_type text not null check (product_type in ('retail','backbar','both')),
  active boolean not null default true,
  archived_at timestamptz,
  created_by uuid references public.profiles(id),
  updated_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint inventory_products_salon_id_uq unique (salon_id, id),
  constraint inventory_products_category_fk
    foreign key (salon_id, category_id) references public.inventory_categories(salon_id, id),
  constraint inventory_products_archive_chk
    check ((active and archived_at is null) or (not active and archived_at is not null))
);
create index inventory_products_active_name_idx
  on public.inventory_products(salon_id, active, lower(name));

-- 4. Variants: stock is always held against a variant.
create table public.inventory_variants (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null,
  product_id uuid not null,
  sku text not null check (length(btrim(sku)) between 1 and 64),
  name text not null check (length(btrim(name)) between 1 and 120),
  base_unit_id uuid not null,
  tracking_mode text not null default 'none' check (tracking_mode in ('none','batch','serial')),
  reorder_level numeric(18,6) not null default 0 check (reorder_level >= 0),
  active boolean not null default true,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint inventory_variants_salon_id_uq unique (salon_id, id),
  constraint inventory_variants_product_fk
    foreign key (salon_id, product_id) references public.inventory_products(salon_id, id),
  constraint inventory_variants_unit_fk
    foreign key (salon_id, base_unit_id) references public.inventory_units(salon_id, id),
  constraint inventory_variants_archive_chk
    check ((active and archived_at is null) or (not active and archived_at is not null))
);
create unique index inventory_variants_sku_uq
  on public.inventory_variants(salon_id, lower(btrim(sku)));
create index inventory_variants_product_idx on public.inventory_variants(salon_id, product_id, active);

-- 5. Packaging: validated conversion from a package to the variant base unit.
create table public.inventory_packaging (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null,
  variant_id uuid not null,
  package_code text not null check (length(btrim(package_code)) between 1 and 40),
  package_label text not null check (length(btrim(package_label)) between 1 and 80),
  base_quantity numeric(18,6) not null check (base_quantity > 0),
  is_default boolean not null default false,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  constraint inventory_packaging_salon_id_uq unique (salon_id, id),
  constraint inventory_packaging_salon_variant_id_uq unique (salon_id, variant_id, id),
  constraint inventory_packaging_variant_fk
    foreign key (salon_id, variant_id) references public.inventory_variants(salon_id, id),
  constraint inventory_packaging_code_uq unique (salon_id, variant_id, package_code)
);
create unique index inventory_packaging_one_default_uq
  on public.inventory_packaging(salon_id, variant_id) where is_default and active;

-- 6. Barcodes: barcode can identify a variant or a specific package.
create table public.inventory_barcodes (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null,
  variant_id uuid not null,
  packaging_id uuid,
  barcode text not null check (length(btrim(barcode)) between 4 and 128),
  symbology text not null default 'unknown'
    check (symbology in ('ean8','ean13','upc_a','upc_e','code128','qr','unknown')),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  constraint inventory_barcodes_variant_fk
    foreign key (salon_id, variant_id) references public.inventory_variants(salon_id, id),
  constraint inventory_barcodes_packaging_variant_fk
    foreign key (salon_id, variant_id, packaging_id)
    references public.inventory_packaging(salon_id, variant_id, id)
);
create unique index inventory_barcodes_active_code_uq
  on public.inventory_barcodes(salon_id, btrim(barcode)) where active;
create index inventory_barcodes_variant_idx on public.inventory_barcodes(salon_id, variant_id) where active;

-- 7. Price history: immutable price snapshots for each variant and price type.
create table public.inventory_price_history (
  id bigint generated always as identity primary key,
  salon_id uuid not null,
  variant_id uuid not null,
  price_type text not null check (price_type in ('purchase','retail')),
  amount_minor bigint not null check (amount_minor >= 0),
  currency char(3) not null default 'KES',
  effective_at timestamptz not null default now(),
  changed_by uuid references public.profiles(id),
  reason text check (reason is null or length(reason) <= 300),
  created_at timestamptz not null default now(),
  constraint inventory_price_history_variant_fk
    foreign key (salon_id, variant_id) references public.inventory_variants(salon_id, id)
);
create index inventory_price_history_variant_time_idx
  on public.inventory_price_history(salon_id, variant_id, price_type, effective_at desc);

-- 8. Locations: physical locations belong to one branch.
create table public.inventory_locations (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete restrict,
  branch_id uuid not null,
  code text not null check (length(btrim(code)) between 1 and 32),
  name text not null check (length(btrim(name)) between 2 and 80),
  location_type text not null
    check (location_type in ('stockroom','retail_floor','backbar','quarantine','receiving')),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint inventory_locations_salon_branch_id_uq unique (salon_id, branch_id, id),
  constraint inventory_locations_salon_id_uq unique (salon_id, id),
  constraint inventory_locations_branch_fk
    foreign key (salon_id, branch_id) references public.salon_branches(salon_id, id),
  constraint inventory_locations_code_uq unique (salon_id, branch_id, code)
);
create unique index inventory_locations_active_name_uq
  on public.inventory_locations(salon_id, branch_id, lower(btrim(name))) where active;

-- 9. Custody accounts: explicit holder/location, reservation and in-transit custody.
create table public.inventory_custody_accounts (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null,
  branch_id uuid not null,
  location_id uuid,
  account_type text not null
    check (account_type in ('location','staff','reservation','in_transit','supplier','customer','quarantine')),
  custodian_user_id uuid references public.profiles(id),
  external_reference text check (external_reference is null or length(external_reference) <= 160),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  constraint inventory_custody_accounts_salon_branch_id_uq unique (salon_id, branch_id, id),
  constraint inventory_custody_accounts_location_id_uq unique (salon_id, branch_id, location_id, id),
  constraint inventory_custody_accounts_branch_fk
    foreign key (salon_id, branch_id) references public.salon_branches(salon_id, id),
  constraint inventory_custody_accounts_location_fk
    foreign key (salon_id, branch_id, location_id)
    references public.inventory_locations(salon_id, branch_id, id),
  constraint inventory_custody_accounts_shape_chk check (
    (account_type in ('location','quarantine') and location_id is not null)
    or (account_type in ('staff','reservation') and custodian_user_id is not null)
    or (account_type in ('in_transit','supplier','customer') and
        (location_id is not null or custodian_user_id is not null or external_reference is not null))
  )
);
create index inventory_custody_accounts_holder_idx
  on public.inventory_custody_accounts(salon_id, branch_id, custodian_user_id) where active;

-- 10. Batches: expiry, recall and supplier lot traceability.
create table public.inventory_batches (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null,
  variant_id uuid not null,
  batch_code text not null check (length(btrim(batch_code)) between 1 and 100),
  supplier_reference text check (supplier_reference is null or length(supplier_reference) <= 160),
  manufactured_at date,
  received_at timestamptz not null default now(),
  expires_on date,
  recalled_at timestamptz,
  recall_reason text,
  created_at timestamptz not null default now(),
  constraint inventory_batches_salon_id_uq unique (salon_id, id),
  constraint inventory_batches_salon_variant_id_uq unique (salon_id, variant_id, id),
  constraint inventory_batches_variant_fk
    foreign key (salon_id, variant_id) references public.inventory_variants(salon_id, id),
  constraint inventory_batches_code_uq unique (salon_id, variant_id, batch_code),
  constraint inventory_batches_dates_chk check (expires_on is null or manufactured_at is null or expires_on >= manufactured_at),
  constraint inventory_batches_recall_chk check ((recalled_at is null and recall_reason is null) or (recalled_at is not null and length(btrim(coalesce(recall_reason,''))) >= 3))
);
create index inventory_batches_expiry_idx
  on public.inventory_batches(salon_id, variant_id, expires_on) where expires_on is not null;

-- 11. Quality events: quarantine, inspection, damage, expiry, release and recall history.
create table public.inventory_quality_events (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null,
  branch_id uuid not null,
  variant_id uuid not null,
  batch_id uuid,
  location_id uuid,
  event_type text not null
    check (event_type in ('inspection','quarantine','release','damage','expiry','recall','disposal','condition_change')),
  outcome text not null check (outcome in ('pass','fail','pending','not_applicable')),
  quantity numeric(18,6) check (quantity is null or quantity > 0),
  reason text not null check (length(btrim(reason)) between 3 and 1000),
  actor_id uuid not null references public.profiles(id),
  occurred_at timestamptz not null default now(),
  metadata jsonb not null default '{}'::jsonb,
  constraint inventory_quality_events_variant_fk
    foreign key (salon_id, variant_id) references public.inventory_variants(salon_id, id),
  constraint inventory_quality_events_batch_variant_fk
    foreign key (salon_id, variant_id, batch_id)
    references public.inventory_batches(salon_id, variant_id, id),
  constraint inventory_quality_events_location_fk
    foreign key (salon_id, branch_id, location_id)
    references public.inventory_locations(salon_id, branch_id, id),
  constraint inventory_quality_events_branch_fk
    foreign key (salon_id, branch_id) references public.salon_branches(salon_id, id)
);
create index inventory_quality_events_variant_time_idx
  on public.inventory_quality_events(salon_id, variant_id, occurred_at desc);

-- 12. Movement headers: workflow envelope; posted headers become immutable.
create table public.inventory_movement_headers (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null,
  branch_id uuid not null,
  movement_type text not null
    check (movement_type in ('opening','receipt','adjustment','wastage','damage','sale','service_consumption','transfer','return','stocktake','reservation')),
  lifecycle_state text not null default 'draft'
    check (lifecycle_state in ('draft','requested','approved','dispatched','partially_received','received','reconciling','completed','rejected','cancelled')),
  source_branch_id uuid,
  destination_branch_id uuid,
  parent_header_id uuid,
  reference_code text,
  reason text check (reason is null or length(reason) <= 1000),
  requested_by uuid not null references public.profiles(id),
  approved_by uuid references public.profiles(id),
  dispatched_by uuid references public.profiles(id),
  completed_by uuid references public.profiles(id),
  requested_at timestamptz,
  approved_at timestamptz,
  dispatched_at timestamptz,
  completed_at timestamptz,
  posted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint inventory_movement_headers_salon_id_uq unique (salon_id, id),
  constraint inventory_movement_headers_branch_fk
    foreign key (salon_id, branch_id) references public.salon_branches(salon_id, id),
  constraint inventory_movement_headers_source_branch_fk
    foreign key (salon_id, source_branch_id) references public.salon_branches(salon_id, id),
  constraint inventory_movement_headers_destination_branch_fk
    foreign key (salon_id, destination_branch_id) references public.salon_branches(salon_id, id),
  constraint inventory_movement_headers_parent_fk
    foreign key (salon_id, parent_header_id) references public.inventory_movement_headers(salon_id, id),
  constraint inventory_movement_headers_transfer_chk check (
    (movement_type = 'transfer' and source_branch_id is not null and destination_branch_id is not null
      and source_branch_id <> destination_branch_id)
    or (movement_type <> 'transfer' and source_branch_id is null and destination_branch_id is null)
  )
);
create index inventory_movement_headers_branch_state_idx
  on public.inventory_movement_headers(salon_id, branch_id, lifecycle_state, created_at desc);

-- 13. Movement lines: append-only quantity facts, linked to batch and custody.
create table public.inventory_movement_lines (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null,
  header_id uuid not null,
  line_number integer not null check (line_number > 0),
  variant_id uuid not null,
  batch_id uuid,
  source_branch_id uuid,
  source_location_id uuid,
  source_custody_account_id uuid,
  destination_branch_id uuid,
  destination_location_id uuid,
  destination_custody_account_id uuid,
  quantity numeric(18,6) not null check (quantity > 0),
  quantity_base numeric(18,6) not null check (quantity_base > 0),
  packaging_id uuid,
  unit_cost_minor numeric(20,6) check (unit_cost_minor is null or unit_cost_minor >= 0),
  line_action text not null
    check (line_action in ('receive','issue','transfer_out','transfer_in','reserve','release_reservation','quarantine','release_quarantine','damage','writeoff','correction')),
  source_reference text check (source_reference is null or length(source_reference) <= 160),
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  constraint inventory_movement_lines_header_fk
    foreign key (salon_id, header_id) references public.inventory_movement_headers(salon_id, id),
  constraint inventory_movement_lines_variant_fk
    foreign key (salon_id, variant_id) references public.inventory_variants(salon_id, id),
  constraint inventory_movement_lines_batch_variant_fk
    foreign key (salon_id, variant_id, batch_id)
    references public.inventory_batches(salon_id, variant_id, id),
  constraint inventory_movement_lines_packaging_variant_fk
    foreign key (salon_id, variant_id, packaging_id)
    references public.inventory_packaging(salon_id, variant_id, id),
  constraint inventory_movement_lines_source_location_fk
    foreign key (salon_id, source_branch_id, source_location_id)
    references public.inventory_locations(salon_id, branch_id, id),
  constraint inventory_movement_lines_destination_location_fk
    foreign key (salon_id, destination_branch_id, destination_location_id)
    references public.inventory_locations(salon_id, branch_id, id),
  constraint inventory_movement_lines_source_custody_fk
    foreign key (salon_id, source_branch_id, source_custody_account_id)
    references public.inventory_custody_accounts(salon_id, branch_id, id),
  constraint inventory_movement_lines_destination_custody_fk
    foreign key (salon_id, destination_branch_id, destination_custody_account_id)
    references public.inventory_custody_accounts(salon_id, branch_id, id),
  constraint inventory_movement_lines_number_uq unique (salon_id, header_id, line_number),
  constraint inventory_movement_lines_source_shape_chk check (
    (source_branch_id is null and source_location_id is null and source_custody_account_id is null)
    or (source_branch_id is not null and (source_location_id is not null or source_custody_account_id is not null))
  ),
  constraint inventory_movement_lines_destination_shape_chk check (
    (destination_branch_id is null and destination_location_id is null and destination_custody_account_id is null)
    or (destination_branch_id is not null and (destination_location_id is not null or destination_custody_account_id is not null))
  )
);
create index inventory_movement_lines_header_idx on public.inventory_movement_lines(salon_id, header_id, line_number);
create index inventory_movement_lines_variant_idx on public.inventory_movement_lines(salon_id, variant_id, created_at desc);

-- 14. Stock balances: a projection keyed by variant, batch, location and custody.
create table public.inventory_stock_balances (
  salon_id uuid not null,
  branch_id uuid not null,
  location_id uuid not null,
  custody_account_id uuid not null,
  variant_id uuid not null,
  batch_id uuid,
  stock_condition text not null default 'usable'
    check (stock_condition in ('usable','quarantined','damaged','expired','recalled','in_transit')),
  quantity_on_hand numeric(18,6) not null default 0 check (quantity_on_hand >= 0),
  updated_at timestamptz not null default now(),
  id uuid not null default gen_random_uuid() primary key,
  constraint inventory_stock_balances_location_fk
    foreign key (salon_id, branch_id, location_id)
    references public.inventory_locations(salon_id, branch_id, id),
  constraint inventory_stock_balances_custody_fk
    foreign key (salon_id, branch_id, location_id, custody_account_id)
    references public.inventory_custody_accounts(salon_id, branch_id, location_id, id),
  constraint inventory_stock_balances_variant_fk
    foreign key (salon_id, variant_id) references public.inventory_variants(salon_id, id),
  constraint inventory_stock_balances_batch_variant_fk
    foreign key (salon_id, variant_id, batch_id)
    references public.inventory_batches(salon_id, variant_id, id),
  constraint inventory_stock_balances_batch_sentinel_chk
    check (batch_id is null or batch_id <> '00000000-0000-0000-0000-000000000000'::uuid)
);
create unique index inventory_stock_balances_identity_uq
  on public.inventory_stock_balances(
    salon_id, branch_id, location_id, custody_account_id, variant_id,
    coalesce(batch_id, '00000000-0000-0000-0000-000000000000'::uuid), stock_condition
  );
create index inventory_stock_balances_available_idx
  on public.inventory_stock_balances(salon_id, branch_id, variant_id, location_id)
  where stock_condition = 'usable';

-- Only physically usable, unreserved, non-expired and non-recalled stock is
-- exposed by this server-side availability projection.
create view public.inventory_usable_stock_v1 as
select b.salon_id, b.branch_id, b.location_id, b.variant_id,
       sum(b.quantity_on_hand) as quantity_usable
from public.inventory_stock_balances b
join public.inventory_variants v
  on v.salon_id = b.salon_id and v.id = b.variant_id and v.active
join public.inventory_products p
  on p.salon_id = v.salon_id and p.id = v.product_id and p.active
join public.inventory_locations l
  on l.salon_id = b.salon_id and l.branch_id = b.branch_id and l.id = b.location_id and l.active
join public.inventory_custody_accounts ca
  on ca.salon_id = b.salon_id
 and ca.branch_id = b.branch_id
 and ca.location_id = b.location_id
 and ca.id = b.custody_account_id
left join public.inventory_batches batch
  on batch.salon_id = b.salon_id and batch.id = b.batch_id
where b.stock_condition = 'usable'
  and ca.account_type not in ('reservation','in_transit','supplier','customer','quarantine')
  and (batch.id is null or (batch.recalled_at is null and (batch.expires_on is null or batch.expires_on >= current_date)))
group by b.salon_id, b.branch_id, b.location_id, b.variant_id;

revoke all on public.inventory_usable_stock_v1 from public, anon, authenticated, service_role;
grant select on public.inventory_usable_stock_v1 to service_role;

-- 15. Idempotency: store SHA-256 digest bytes, actor and operation scope.
create table public.inventory_idempotency (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete restrict,
  actor_id uuid not null references public.profiles(id),
  operation text not null check (length(btrim(operation)) between 1 and 80),
  idempotency_key text not null check (length(idempotency_key) between 16 and 128),
  request_sha256 bytea not null check (octet_length(request_sha256) = 32),
  state text not null default 'processing' check (state in ('processing','completed','failed')),
  result jsonb,
  created_at timestamptz not null default now(),
  completed_at timestamptz,
  constraint inventory_idempotency_scope_uq unique (salon_id, actor_id, operation, idempotency_key),
  constraint inventory_idempotency_completion_chk check (
    (state = 'completed' and result is not null and completed_at is not null)
    or (state <> 'completed' and completed_at is null)
  )
);
create index inventory_idempotency_created_idx on public.inventory_idempotency(salon_id, created_at desc);

-- 16. Branch costing: weighted-average cost per branch and variant.
create table public.inventory_branch_costing (
  salon_id uuid not null,
  branch_id uuid not null,
  variant_id uuid not null,
  average_unit_cost_minor numeric(20,6) not null default 0 check (average_unit_cost_minor >= 0),
  quantity_costed numeric(18,6) not null default 0 check (quantity_costed >= 0),
  updated_at timestamptz not null default now(),
  primary key (salon_id, branch_id, variant_id),
  constraint inventory_branch_costing_branch_fk
    foreign key (salon_id, branch_id) references public.salon_branches(salon_id, id),
  constraint inventory_branch_costing_variant_fk
    foreign key (salon_id, variant_id) references public.inventory_variants(salon_id, id)
);

-- 17. Control events: append-only audit/control facts for approvals and exceptions.
create table public.inventory_control_events (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete restrict,
  branch_id uuid,
  actor_id uuid not null references public.profiles(id),
  event_type text not null check (length(btrim(event_type)) between 1 and 100),
  entity_type text not null check (length(btrim(entity_type)) between 1 and 80),
  entity_id text not null check (length(btrim(entity_id)) between 1 and 160),
  correlation_id uuid,
  reason text check (reason is null or length(reason) <= 1000),
  metadata jsonb not null default '{}'::jsonb,
  occurred_at timestamptz not null default now(),
  constraint inventory_control_events_branch_fk
    foreign key (salon_id, branch_id) references public.salon_branches(salon_id, id)
);
create index inventory_control_events_entity_idx
  on public.inventory_control_events(salon_id, entity_type, entity_id, occurred_at desc);
create index inventory_control_events_branch_time_idx
  on public.inventory_control_events(salon_id, branch_id, occurred_at desc);

-- Append-only facts: no UPDATE/DELETE/TRUNCATE for movement lines, price history,
-- quality events, control events or idempotency identity/digest fields.
create function public.inventory_reject_immutable_mutation()
returns trigger
language plpgsql
set search_path = pg_catalog
as $fn$
begin
  raise exception using errcode = '55000', message = 'inventory_immutable_record';
end;
$fn$;

create function public.inventory_idempotency_identity_guard()
returns trigger
language plpgsql
set search_path = pg_catalog
as $fn$
begin
  if tg_op = 'DELETE' then
    raise exception using errcode = '55000', message = 'inventory_idempotency_identity_immutable';
  end if;
  if new.id is distinct from old.id
     or new.salon_id is distinct from old.salon_id
     or new.actor_id is distinct from old.actor_id
     or new.operation is distinct from old.operation
     or new.idempotency_key is distinct from old.idempotency_key
     or new.request_sha256 is distinct from old.request_sha256
     or new.created_at is distinct from old.created_at then
    raise exception using errcode = '55000', message = 'inventory_idempotency_identity_immutable';
  end if;
  return new;
end;
$fn$;

create trigger inventory_idempotency_identity_immutable
  before update or delete on public.inventory_idempotency
  for each row execute function public.inventory_idempotency_identity_guard();
create trigger inventory_idempotency_no_truncate
  before truncate on public.inventory_idempotency
  for each statement execute function public.inventory_reject_immutable_mutation();

create function public.inventory_movement_line_insert_guard()
returns trigger
language plpgsql
set search_path = pg_catalog
as $fn$
declare
  v_posted_at timestamptz;
  v_state text;
  v_factor numeric(18,6);
  v_source_custody_location uuid;
  v_destination_custody_location uuid;
begin
  select h.posted_at, h.lifecycle_state
    into v_posted_at, v_state
  from public.inventory_movement_headers h
  where h.salon_id = new.salon_id and h.id = new.header_id
  for update;
  if not found or v_posted_at is not null
     or v_state in ('completed','rejected','cancelled') then
    raise exception using errcode = '55000', message = 'inventory_movement_header_closed';
  end if;

  if new.packaging_id is null then
    if new.quantity_base is distinct from new.quantity then
      raise exception using errcode = '23514', message = 'inventory_base_quantity_mismatch';
    end if;
  else
    select p.base_quantity into v_factor
    from public.inventory_packaging p
    where p.salon_id = new.salon_id
      and p.variant_id = new.variant_id
      and p.id = new.packaging_id
      and p.active;
    if not found or new.quantity_base is distinct from (new.quantity * v_factor) then
      raise exception using errcode = '23514', message = 'inventory_packaging_conversion_mismatch';
    end if;
  end if;

  if new.source_custody_account_id is not null then
    select ca.location_id into v_source_custody_location
    from public.inventory_custody_accounts ca
    where ca.salon_id = new.salon_id and ca.branch_id = new.source_branch_id
      and ca.id = new.source_custody_account_id;
    if v_source_custody_location is not null
       and v_source_custody_location is distinct from new.source_location_id then
      raise exception using errcode = '23514', message = 'inventory_source_custody_location_mismatch';
    end if;
  end if;

  if new.destination_custody_account_id is not null then
    select ca.location_id into v_destination_custody_location
    from public.inventory_custody_accounts ca
    where ca.salon_id = new.salon_id and ca.branch_id = new.destination_branch_id
      and ca.id = new.destination_custody_account_id;
    if v_destination_custody_location is not null
       and v_destination_custody_location is distinct from new.destination_location_id then
      raise exception using errcode = '23514', message = 'inventory_destination_custody_location_mismatch';
    end if;
  end if;

  return new;
end;
$fn$;
create trigger inventory_movement_lines_insert_guard
  before insert on public.inventory_movement_lines
  for each row execute function public.inventory_movement_line_insert_guard();

create trigger inventory_movement_lines_immutable
  before update or delete on public.inventory_movement_lines
  for each row execute function public.inventory_reject_immutable_mutation();
create trigger inventory_movement_lines_no_truncate
  before truncate on public.inventory_movement_lines
  for each statement execute function public.inventory_reject_immutable_mutation();
create trigger inventory_price_history_immutable
  before update or delete on public.inventory_price_history
  for each row execute function public.inventory_reject_immutable_mutation();
create trigger inventory_quality_events_immutable
  before update or delete on public.inventory_quality_events
  for each row execute function public.inventory_reject_immutable_mutation();
create trigger inventory_control_events_immutable
  before update or delete on public.inventory_control_events
  for each row execute function public.inventory_reject_immutable_mutation();

create function public.inventory_movement_header_guard()
returns trigger
language plpgsql
set search_path = pg_catalog
as $fn$
begin
  if old.posted_at is not null then
    raise exception using errcode = '55000', message = 'inventory_posted_header_immutable';
  end if;
  if new.salon_id is distinct from old.salon_id
     or new.branch_id is distinct from old.branch_id
     or new.movement_type is distinct from old.movement_type
     or new.requested_by is distinct from old.requested_by then
    raise exception using errcode = '23514', message = 'inventory_header_identity_immutable';
  end if;
  new.updated_at := clock_timestamp();
  return new;
end;
$fn$;
create trigger inventory_movement_headers_guard
  before update on public.inventory_movement_headers
  for each row execute function public.inventory_movement_header_guard();
create trigger inventory_movement_headers_no_delete
  before delete on public.inventory_movement_headers
  for each row execute function public.inventory_reject_immutable_mutation();

-- All 17 tables are RLS protected. No browser role can read or write them.
alter table public.inventory_units enable row level security;
alter table public.inventory_categories enable row level security;
alter table public.inventory_products enable row level security;
alter table public.inventory_variants enable row level security;
alter table public.inventory_packaging enable row level security;
alter table public.inventory_barcodes enable row level security;
alter table public.inventory_price_history enable row level security;
alter table public.inventory_locations enable row level security;
alter table public.inventory_custody_accounts enable row level security;
alter table public.inventory_batches enable row level security;
alter table public.inventory_quality_events enable row level security;
alter table public.inventory_movement_headers enable row level security;
alter table public.inventory_movement_lines enable row level security;
alter table public.inventory_stock_balances enable row level security;
alter table public.inventory_idempotency enable row level security;
alter table public.inventory_branch_costing enable row level security;
alter table public.inventory_control_events enable row level security;

revoke all on public.inventory_units, public.inventory_categories, public.inventory_products,
  public.inventory_variants, public.inventory_packaging, public.inventory_barcodes,
  public.inventory_price_history, public.inventory_locations, public.inventory_custody_accounts,
  public.inventory_batches, public.inventory_quality_events, public.inventory_movement_headers,
  public.inventory_movement_lines, public.inventory_stock_balances, public.inventory_idempotency,
  public.inventory_branch_costing, public.inventory_control_events
  from public, anon, authenticated, service_role;

-- Read access for the server is granted explicitly. Writes remain unavailable
-- until audited, permission-aware transactional RPCs are introduced.
grant select on public.inventory_units, public.inventory_categories, public.inventory_products,
  public.inventory_variants, public.inventory_packaging, public.inventory_barcodes,
  public.inventory_price_history, public.inventory_locations, public.inventory_custody_accounts,
  public.inventory_batches, public.inventory_quality_events, public.inventory_movement_headers,
  public.inventory_movement_lines, public.inventory_stock_balances, public.inventory_idempotency,
  public.inventory_branch_costing, public.inventory_control_events
  to service_role;

commit;
