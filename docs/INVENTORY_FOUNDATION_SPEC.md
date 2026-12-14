# Inventory Foundation — Implementation Specification

**Target branch:** `feature/salon-operations-workforce-redesign`  
**Status:** design baseline for implementation; not applied to Supabase.  
**Safety:** no live schema, stock quantity, supplier, purchase, or customer data was changed.

## 1. Scope

Build the first complete inventory domain for Lilland Salon:

- Retail products sold to customers.
- Backbar products consumed while delivering salon services.
- Branch-level stock rooms and retail shelves.
- Suppliers, purchase orders, receiving, and supplier cost history.
- Immutable stock movement ledger and derived on-hand balances.
- Service recipes and actual appointment-linked consumption.
- Retail sales linked to the salon checkout/payment ledger.

Do not mix this work with payroll or general accounting. Inventory movements are the source of truth for quantities; the balance table is a transactional projection for fast reads.

## 2. Data model

### `inventory_products`
- `id uuid primary key`, `salon_id uuid not null`.
- `sku text`, optional `barcode text`, `name text not null`, `description text`.
- `category text`, `unit_of_measure text not null` (e.g. ml, g, each).
- `product_type text not null`: `retail`, `backbar`, or `both`.
- `reorder_level numeric(14,3) not null default 0`, `active boolean`, timestamps.
- Unique `(salon_id,id)`, unique case-normalized SKU and non-null barcode per salon.
- Check non-negative reorder level; reject empty names and unsupported units.

### `inventory_locations`
- `id uuid primary key`, `salon_id uuid not null`, `branch_id uuid not null`.
- `name text not null`, `location_type text`: stockroom, retail_floor, backbar, quarantine.
- `active boolean`, timestamps.
- Composite FK `(salon_id,branch_id)` to `salon_branches(salon_id,id)`.
- Unique `(salon_id,id)` and unique normalized location name per branch.

### `inventory_stock_balances`
- `salon_id`, `location_id`, `product_id`, `quantity_on_hand numeric(14,3)`, `updated_at`.
- One row per `(salon_id,location_id,product_id)`.
- Composite tenant-scoped FKs to location and product.
- Quantity is a projection, never edited by a general CRUD endpoint.

### `inventory_movements` (append-only ledger)
- `id uuid primary key`, `salon_id`, `branch_id`, `location_id`, `product_id`.
- `movement_type`: opening, receipt, sale, service_consumption, transfer_in, transfer_out, adjustment, return, wastage.
- `quantity_delta numeric(14,3)` (positive or negative); `unit_cost_minor integer` (KES minor units), nullable for non-costed movements.
- `source_type text`, `source_id uuid`, `idempotency_key text`, `note text`.
- `actor_id uuid`, `created_at timestamptz`.
- Unique idempotency scope per salon and operation; indexes by salon/branch/product/time and source reference.
- No UPDATE or DELETE for application roles. Corrections are compensating movements with a reason and actor.
- Tenant-aware foreign keys for product, location, and branch. A transfer is represented by paired outbound/inbound movements tied by one transfer reference.

### `inventory_suppliers`
- `id uuid primary key`, `salon_id`, `name`, contact name, email, phone, address, tax reference, active state, timestamps.
- Unique `(salon_id,id)`; normalized supplier name unique within salon where appropriate.

### `inventory_purchase_orders` and `inventory_purchase_order_items`
- Order header: salon, branch, supplier, human-readable PO number, status (draft, submitted, partially_received, received, cancelled), currency KES, expected date, created/approved/received actors and timestamps.
- Item: product, ordered quantity, received quantity, unit cost, tax amount, line total; snapshot product name/SKU and cost at order time.
- Receiving posts movements and balance updates in one database transaction. Partial receipts are supported. A PO cannot be marked received while outstanding quantities remain.
- No direct stock increment from editing a PO line.

### `service_product_recipes`
- Salon, service reference, product reference, quantity per service, unit, effective dates/version, active flag.
- Recipe changes are versioned; past appointments retain the recipe version used at booking/service time.
- Confirm the current `salon_services` ownership model before adding a composite FK: the original core migration defines the service catalogue separately from salon tenant columns, so this relation must be checked against the later live schema rather than guessed.

### `inventory_consumption`
- Salon, branch, appointment, service, recipe version, product, quantity actually consumed, location, movement reference, actor, timestamp.
- Unique idempotency key per appointment/service/product/consumption event.
- Actual usage may differ from recipe estimate, but any variance is auditable.

### `retail_sales` and `retail_sale_items`
- Sale header: salon, branch, customer (nullable for walk-in), status, currency, subtotal, discount, tax, total, payment/checkout reference, cashier, timestamps.
- Item: product, quantity, unit price, discount, tax, cost snapshot, line total, linked stock movement.
- Stock is deducted only when the sale is finalized, within the same transaction as the sale and tender posting. Voids/returns use compensating movements; they never erase the original sale.

## 3. Transactional invariants

1. Every business row is scoped by `salon_id`; every physical stock row is also scoped by `branch_id` and location.
2. Composite foreign keys prevent cross-salon product, branch, location, supplier, and document references.
3. All quantities use `numeric(14,3)`; conversion between units is explicit and validated. Do not mix ml with litres or g with kg without a stored conversion rule.
4. A stock-changing operation locks the affected balance rows in a stable product/location order, validates the resulting balance, inserts immutable movements, and updates balances in one transaction.
5. The default policy rejects negative stock. Any future negative-stock exception must be a separately authorized and audited setting.
6. Every externally retried write accepts an idempotency key and returns the original result for an identical retry; key reuse with different input is a conflict.
7. Movement and balance changes commit or roll back together. No API performs a movement insert and balance update as separate requests.
8. Transfers post paired movements atomically and preserve total salon stock.
9. Purchase cost, retail selling price, service recipe version, and tax amounts are snapshotted on the transaction.
10. Branch access is checked server-side against the verified session's assigned branch IDs. Browser-supplied salon/branch/actor IDs are never authorization evidence.

## 4. Authorization and Supabase exposure

- Enable RLS on every new public table.
- Keep browser table access closed by default. Existing application patterns use server-side API routes and the admin client; those routes must authenticate with `getSession()`, enforce salon and branch membership, and validate every referenced row.
- Do not create broad `TO authenticated USING (true)` policies.
- Do not add SECURITY DEFINER functions merely to bypass RLS. If a privileged transactional function is required, explicitly verify actor membership/branch authorization inside it, set a fixed safe search_path, revoke default PUBLIC execution, and grant only the intended role.
- Supabase announced that new public tables are no longer automatically exposed to the Data API by default, with enforcement across projects from 2026-10-30. Confirm the project's Data API exposure settings and grant only the minimum required privileges; RLS remains mandatory regardless.

## 5. API and UI delivery sequence

1. Product catalogue: list/search, create/edit/archive, SKU/barcode, unit and type.
2. Locations and stock overview: per branch, low-stock alerts, movement history.
3. Receiving: supplier directory, PO creation, partial receiving and receipt audit.
4. Stock operations: transfer, adjustment, return and wastage with mandatory reason and idempotency.
5. Service recipes and actual consumption: estimate usage, record actual usage, link to completed appointment.
6. Retail checkout: scan/search items, quantity, discount permissions, unified checkout tender reference, receipt and stock deduction.
7. Reports: valuation by cost method, stock-on-hand, movement ledger, low stock, usage by service, wastage and retail margin.

## 6. Acceptance tests

- Cross-salon product/location/supplier/document references are rejected.
- Staff can only access their assigned branch; manager/admin branch scope follows current role policy.
- Concurrent receiving cannot double-increment stock.
- Concurrent sales cannot oversell the same final unit.
- Repeated API requests with the same idempotency key do not duplicate movement rows.
- Reusing a key with changed quantity/product is rejected.
- A failed stock deduction leaves both movement ledger and balance unchanged.
- Transfer out and transfer in are atomic and net to zero across the salon.
- Append-only movement rules reject UPDATE and DELETE.
- Partial PO receipts preserve outstanding quantities and final received totals.
- Service consumption is posted once per appointment/service usage event.
- Retail void/return creates compensating movements and preserves history.
- RLS is enabled and anonymous/authenticated direct access is denied unless an explicit narrow policy is approved.

## 7. Safe implementation gate

This document is the schema and workflow contract, not a production migration. Before adding a migration, use the repository's installed Supabase CLI to create the migration file, reconcile the historical migration baseline, apply it only to an isolated local/branch database, run schema and security advisors, and test the full transaction set. Do not apply it to either live Supabase project without separate approval.
