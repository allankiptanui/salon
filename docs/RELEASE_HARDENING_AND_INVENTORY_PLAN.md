# Release hardening and inventory implementation plan

**Target branch:** `feature/salon-operations-workforce-redesign`  
**Scope:** feature-branch implementation only. No production deployment, live database DDL, or live data mutation is authorized by this plan.

## Changes completed in this tranche

- Hardened `safeNext` so post-authentication redirects must resolve to the same origin. Reject protocol-relative destinations, backslashes, encoded slash/backslash/control characters, and CR/LF input.
- Added regression coverage for safe and unsafe redirect destinations.
- Corrected M-Pesa payment reconciliation lookup to authorize against every branch assigned to the manager, rather than only the session's default branch. Salon scoping remains mandatory.

## Release and security gates

1. Confirm the Vercel production branch and environment mapping before any release. A successful Preview deployment is not evidence of a Production deployment.
2. Reconcile the large divergence between `main` and `feature/salon-operations-workforce-redesign`; do not merge or promote either direction automatically.
3. Preserve the existing Supabase migration baseline. The repository migration filenames and the live migration ledger do not align one-to-one. Do not replay old foundation migrations or reset the live project.
4. Keep `SUPABASE_SERVICE_ROLE_KEY` server-only. All server-side admin-client routes must enforce authenticated identity, active salon membership, tenant ownership, and branch scope before reading or mutating business records.
5. Review every `SECURITY DEFINER` routine for an explicit caller/tenant check, minimal execute grants, and a fixed safe `search_path`. Do not blanket-revoke routines until their callers and grants are mapped.
6. Enable Supabase leaked-password protection after confirming the current authentication policy and user impact.
7. Run authorization tests for customer, staff, receptionist, manager, and admin, including cross-salon and unassigned-branch negative cases.

## Checkout and payment integrity requirements

The current codebase has distinct payment paths for cash, M-Pesa deposits, and manually recorded card/M-Pesa balances. Treat these as a ledger workflow, not as unrelated form submissions.

Before expanding checkout, establish one server-side transactional contract that:
- locks the appointment and payment aggregate while posting a tender;
- supports cash, verified provider payments, and explicitly identified manual card settlements;
- supports split tenders without allowing the sum of successful tenders to exceed the immutable appointment balance;
- uses an idempotency key scoped to salon, appointment, tender type, and operation;
- records amount tendered, amount applied, change, currency, provider reference, actor, branch, and timestamps;
- separates payment authorization/collection from refunds and refund approvals;
- makes receipts reproducible from immutable payment and appointment snapshots;
- posts commission and tips exactly once, with a traceable adjustment/reversal path;
- reconciles the till ledger against tender entries and never silently overwrites financial history.

**Important existing behavior to preserve:** receptionist card balance posting is explicitly authorized in the latest database migration; M-Pesa provider reconciliation remains manager/admin-only; cash collection requires an open branch drawer and physical-cash confirmation.

## Inventory foundation (proposed; not yet migrated)

Build stock as an immutable movement ledger with a derived balance. Every business record must be tenant-scoped. Branch stock must also be branch-scoped.

Proposed entities:
- `inventory_products`: salon, SKU/barcode, name, category, unit, retail/backbar classification, active state, reorder threshold.
- `inventory_locations`: salon, branch, name, location type.
- `inventory_stock_balances`: product/location cached quantity with a uniqueness constraint.
- `inventory_movements`: immutable receipt, sale, consumption, transfer, adjustment, return, and wastage events; actor, source reference, quantity delta, unit cost, and timestamp.
- `inventory_suppliers`, `inventory_purchase_orders`, `inventory_purchase_order_items`: supplier ordering and receiving.
- `service_product_recipes`: service-to-product usage quantities and units.
- `inventory_consumption`: appointment/service-linked actual product usage.
- `retail_sales`, `retail_sale_items`: retail checkout linked to customer, branch, payment ledger, and stock movement.

Required invariants:
- All foreign keys and uniqueness constraints include the salon/tenant boundary where appropriate.
- Quantities use a consistent decimal precision and unit-of-measure conversion rules.
- Stock movements are append-only; corrections use compensating movements.
- A stock balance is changed in the same transaction as its movement.
- Appointment/service consumption and retail sale deductions are idempotent.
- Transfers create paired source and destination movements.
- Negative stock is rejected unless an explicit manager-controlled policy permits it.
- Historical purchase cost, sale price, and service recipe versions are snapshotted.
- RLS policies and server-side authorization are designed together; no blanket authenticated access.

## Acceptance tests before release

- Redirect validation tests pass.
- Each role is denied cross-salon and unassigned-branch access.
- Manager reconciliation works across all assigned branches, not just the default branch.
- Concurrent checkout attempts cannot over-collect or double-post.
- Retried provider callbacks and payment requests are idempotent.
- Refund requests cannot mutate the original payment until approved and processed.
- Drawer close reconciles opening float, collections, expenses, refunds, and counted closing cash.
- Stock receiving, transfer, sale, consumption, return, and wastage preserve ledger/balance equality under concurrency.
- Customer, stylist, receptionist, manager, and admin workflows pass end-to-end regression.

## Explicitly out of scope until separately approved

- Applying any SQL migration to the live Supabase projects.
- Replaying or editing existing migration history.
- Promoting this branch to production or changing Vercel production branch settings.
- Initiating live M-Pesa transactions, refunds, or test charges against real customers.
- Deleting or merging either Supabase project.
