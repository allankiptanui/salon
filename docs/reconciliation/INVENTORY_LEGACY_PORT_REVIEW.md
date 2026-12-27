# Inventory Legacy Port Review

**Review branch:** `integration/full-reconciliation`  
**Reviewed source:** `feature/inventory` (inventory/workforce source snapshot `d18bef9ff6c7ce64d9845231fd6453d8c996b227`)  
**Integration head reviewed:** `223009f8d9fd42a5e2f0efdcae4388860a99eddd`  
**Review type:** source comparison only; no tests, SQL execution, database writes, or browser acceptance.

## Decision

Do **not** merge or cherry-pick the legacy inventory migration, API routes, server helper, permission additions, or inventory pages as a unit. The branch contains useful UI and workflow concepts, but its data model and authorization assumptions are incompatible with the approved 17-table inventory foundation now on this branch.

## Confirmed incompatibilities

### 1. Two competing schemas use the same table names

The legacy migration `20261214100000_inventory_foundation.sql` creates eight tables, including:

- `inventory_categories`
- `inventory_products`
- `inventory_locations`
- `inventory_stock_balances`

The new foundation migration `20261227121000_inventory_17_table_foundation_v1.sql` also creates those four names, but with different column contracts and relationships. The legacy model stores SKU, barcode, unit, price and reorder data directly on `inventory_products`, and holds stock against a product. The approved model stores catalogue identity on products, stock identity on variants, and supports units, packaging conversion, batches, custody, quality events, multi-line movements and idempotency.

Applying both migrations would fail on duplicate table creation; adapting the legacy API unchanged would produce missing-column and wrong-stock-identity failures even if the duplicate migration were omitted.

### 2. Legacy API and pages are coupled to the old schema

Reviewed source files include:

- `app/api/v1/salon/inventory/products/route.ts`
- `app/api/v1/salon/inventory/transfers/route.ts`
- `lib/salon/inventory-server.ts`
- `lib/salon/inventory.ts`
- `app/app/[role]/inventory/page.tsx`
- `components/inventory/api.ts`

The API and server helper query legacy fields such as `sku`, `barcode`, `unit_of_measure`, `purchase_cost_minor`, `retail_price_minor`, and `product_id` balances. Those fields do not form the new product/variant/price-history contracts. The page also assumes product-level stock and old movement records. These files need a deliberate adapter/rewrite against variants and the new ledger, not direct copying.

### 3. The old permission changes are not approved

The legacy branch adds `inventory:view`, `inventory:view_cost`, `inventory:view_ledger`, `inventory:manage`, `inventory:adjust`, and `inventory:transfer` to the global permission map. It grants inventory visibility to stylists and receptionists and operational permissions to managers/admins.

That is a proposed policy, not user approval. The current integration branch does not contain those permission keys. Do not port the permission map or expose inventory routes until the user confirms the role matrix and the implementation maps each permission to the new tenant/branch model.

### 4. Legacy stock RPCs do not meet the new transfer and audit requirements

Source review of the legacy SQL found:

- Idempotency hashes use MD5 over concatenated text, not the approved actor/operation/payload SHA-256 scheme.
- The transfer RPC checks that the actor can access the source branch, but does not independently authorize the destination branch.
- A transfer posts both legs immediately as a completed paired movement; it does not support draft, request, approval, dispatch, partial receipt, discrepancy reconciliation and completion.
- RPCs accept `p_actor` and `p_salon` arguments. The server routes currently supply them from the verified session and the RPCs are service-role-only, but the database functions do not derive the actor directly from `auth.uid()`; the new write layer should bind actor identity at the trusted boundary and independently validate the tenant and operation.
- The legacy server audit helper logs audit-write errors and continues, rather than aborting the protected operation. Stock RPC audit inserts are transactional, but catalogue create/update routes write audit separately and can return success after audit failure.

These are blockers for reusing the old write path.

## Reusable material

The following may be used as design references after reconciliation, not as drop-in production code:

- Product/category/location form layouts and user-facing validation messages.
- Pagination and filter interaction patterns.
- Stock status presentation and Nairobi-localized timestamps.
- Branch-filter UX and cost-redaction intent.
- Inventory test scenarios, rewritten against the new domain and database model.

The existing `inventory-domain.ts`, `inventory-idempotency.ts`, and `inventory-schemas.ts` on the integration branch remain the intended new domain boundary.

## Integration actions

1. Keep the 17-table foundation as the only target schema; do not apply the legacy eight-table migration.
2. Port UI concepts only after API contracts are redesigned around variants, packaging, custody, batches and the new movement lifecycle.
3. Implement permission checks only after the user approves the matrix.
4. Implement stock writes as audited, transactional, idempotent functions with trusted actor identity, independent source/destination authorization, concurrency controls and compensating reversals.
5. Add API and UI acceptance tests only after those contracts exist.

## Verification status

- Source files fetched and compared: yes.
- Duplicate/incompatible table contracts identified: yes.
- Vitest/typecheck/build executed: no.
- SQL parser or database execution: no.
- Live Supabase schema or migration ledger checked: no.
- Browser acceptance: no.
- Any migration applied: no.
