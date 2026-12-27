# Inventory branch reconciliation — legacy foundation versus approved target

**Status:** Static review of the complete inventory path set in the `feature/inventory` snapshot; no tests executed  
**Source snapshot:** `d18bef9ff6c7ce64d9845231fd6453d8c996b227`  
**Comparison baseline:** `security/platform-capability-remediation` and current `main`

## Executive disposition

The feature branch contains a useful first-generation inventory prototype: catalogue APIs, product/location UI, manual stock adjustments, a stock ledger, weighted-average branch costing, idempotency, and an immediate atomic transfer. It is not suitable for direct integration as the final inventory implementation.

The SQL migration `20261214100000_inventory_foundation.sql` creates eight inventory tables, not the approved 17-table domain. The implementation is product-level and does not model variants, packaging/conversion, custody accounts, batches, quality events, movement headers/lines, or control events. Its transfer is an immediate paired debit/credit rather than the approved request/approval/dispatch/in-transit/partial-receipt/discrepancy lifecycle.

**Disposition: retain the UI and selected domain logic as reference; do not merge or apply the legacy migration. Build a forward-only 17-table foundation and rework the server/API and UI around it.**

## File-level review

### API routes reviewed

| File | What it does | Reconciliation disposition |
|---|---|---|
| `app/api/v1/salon/inventory/products/route.ts` | Session guard, role-based product visibility, salon-scoped catalogue create/list, cost redaction | Reuse validation/UI concepts; adapt to variant and product model |
| `app/api/v1/salon/inventory/products/[id]/route.ts` | Read/update/archive, category scope, history-preserving archive | Reuse archive concept; adapt all reads/writes to variants and approved permission keys |
| `app/api/v1/salon/inventory/categories/route.ts` | List/create categories | Reusable with audit made transactionally reliable |
| `app/api/v1/salon/inventory/categories/[id]/route.ts` | Rename/archive categories | Reusable after permission and audit redesign |
| `app/api/v1/salon/inventory/locations/route.ts` | Branch-scoped location list/create | Reusable concept; model physical location and custody separately |
| `app/api/v1/salon/inventory/locations/[id]/route.ts` | Rename/archive; blocks archive when on-hand quantity is positive | Adapt to custody and stock-state invariants |
| `app/api/v1/salon/inventory/stock/route.ts` | Read-only stock projection, cost redaction | Rewrite query over variant, batch, quality, custody and reservation projections |
| `app/api/v1/salon/inventory/adjustments/route.ts` | Manual opening/adjustment/damage/wastage through transactional RPC | Rework around movement headers/lines, batches, condition, actor authority and compensating entries |
| `app/api/v1/salon/inventory/movements/route.ts` | Branch-scoped ledger listing | Adapt to immutable movement headers/lines and control events |
| `app/api/v1/salon/inventory/transfers/route.ts` | Checks source branch then invokes immediate transfer RPC | **Do not reuse as-is.** It does not independently authorize destination branch or support staged transfer/receipt |

### Domain and server libraries

- `lib/salon/inventory.ts`: useful pure validation, KES minor-unit conversion, quantity formatting, search sanitization, cost redaction, and idempotency-key validation. Its product types and stock schemas assume product-level stock; retain only reusable primitives after review.
- `lib/salon/inventory-server.ts`: server-only query helpers, pagination, branch scoping and projections. It uses the service-role client and therefore depends on every route performing correct authorization. Its audit helper logs and swallows audit insert failures; catalogue mutations can therefore succeed without their corresponding audit event. This must be corrected before reuse.
- `components/inventory/*`: useful interaction patterns for product catalogue, categories, locations, stock adjustment, and confirmation of irreversible ledger writes. Rework the forms for variants, packaging, batch/expiry/quality, reservations, and transfer lifecycle; do not preserve current assumptions as the data contract.
- `app/app/[role]/inventory/page.tsx` and `[id]/page.tsx`: first-generation product-centred inventory screens. Useful layout reference, not the final role experience.

### Legacy SQL migration

`supabase/migrations/20261214100000_inventory_foundation.sql` defines these eight tables:

1. `inventory_categories`
2. `inventory_products`
3. `inventory_product_price_history`
4. `inventory_locations`
5. `inventory_branch_costs`
6. `inventory_stock_balances`
7. `inventory_idempotency_keys`
8. `inventory_movements`

Positive controls include composite tenant/branch foreign keys, non-negative stock checks, a movement immutability trigger, RLS enabled with browser grants revoked, service-role-only transactional entry points, actor/salon/branch checks inside SQL, row locking, weighted-average costing, and request-hash idempotency.

However:
- Idempotency hashes use MD5 rather than the approved SHA-256 actor/operation digest.
- There is no variant-level stock identity or explicit packaging conversion table.
- There are no batch, expiry, recall, quality-event, custody, reservation, or in-transit records.
- A single movement row is used rather than movement headers and lines.
- The transfer function checks that the actor may access the source branch, but does not independently authorize the destination branch.
- The transfer immediately posts both `transfer_out` and `transfer_in` in one transaction. There is no request, approval, dispatch, transit custody, partial receipt, discrepancy, rejection, or reconciliation state.
- The API transfer route repeats only the source-branch check.
- `SECURITY DEFINER` functions use `search_path = public, pg_temp`; the approved hardened foundation must use a fixed minimal search path and fully qualified object names.
- The SQL test script has broad checks for tenancy, roles, idempotency, stock, costing and transfer, but it validates the old immediate-transfer behavior and old permission matrix. It is not acceptance evidence for the approved target.

Do not edit this migration into a 17-table migration in place. It is a historical, un-applied proposal. Create a clean, forward-only migration after dependency and live-ledger reconciliation, then validate on an isolated database.

## Authorization warning — do not inherit the old matrix

The legacy branch's `lib/permissions.ts` and `tests/inventory.test.ts` encode:
- `staff`: inventory view, backbar/both product visibility;
- `receptionist`: inventory view, retail/both product visibility;
- `manager` and `admin`: manage, adjust, transfer, cost and ledger access.

That matrix is not approved for the new inventory implementation. It must not be copied into the security baseline. The 17-table implementation must add granular capabilities to the existing Salon membership/branch-assignment model, with SQL-level tenant and branch checks. Do not add a new global role. The final per-role permissions require explicit user approval.

## Required implementation shape

The approved 17-table foundation is:

1. Units
2. Categories
3. Products
4. Variants
5. Packaging
6. Barcodes
7. Price history
8. Locations
9. Custody accounts
10. Batches
11. Quality events
12. Movement headers
13. Movement lines
14. Stock balances
15. Idempotency
16. Branch costing
17. Control events

Required invariants include variant-level stock; SQL-validated packaging conversions; immutable movement ledger; concurrency-safe balances; weighted-average costing per branch; SHA-256 actor/operation idempotency; no negative stock; explicit custody and condition; exclusion of reserved, quarantined, damaged, expired, recalled and in-transit stock from usable quantities; trusted server-derived actors; no browser ledger writes; atomic ledger/balance/costing/audit; and compensating entries for reversals.

Transfers must be a staged workflow: draft → requested → approved → dispatched → partial/full receipt → discrepancy reconciliation → completed. Source and destination authority must be checked independently. Partial/multiple dispatch and receipt, shortages, damage, rejection and discrepancy resolution must be auditable and idempotent.

## Acceptance work still required

Before any inventory code is integrated:
1. Finalize the permission matrix with the user; preserve existing Salon membership roles and branch assignments.
2. Reconcile all table dependencies against the current live `lilland-salon` schema and migration ledger, without applying or replaying migrations.
3. Implement the 17-table migration and verify fixed `search_path`, grants, RLS, constraints, triggers, function ownership and function ACLs.
4. Implement the complete transfer workflow and independently enforce source/destination authorization in the database.
5. Add acceptance coverage for concurrency, idempotency, packaging conversions, reservations, FEFO, quarantine/expiry/recall, procurement matching, callback replay/mismatch, refunds, audit rollback and all role/branch boundaries.
6. Run unit, API, SQL and authenticated browser acceptance against an isolated/test environment; none has been run in this reconciliation.
7. Keep inventory inside the Salon application boundary; do not expose inventory tables or APIs through the public Marketplace app.

## Evidence status

The 42 inventory-related paths in the source tree were inventoried. All ten API route files, the two inventory pages, the principal domain/server libraries, the migration, and the inventory test sources were inspected. This is a static source review only. No test execution, live schema inspection, migration application, browser acceptance, or production verification is claimed.
