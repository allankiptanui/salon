# Lilland reconciliation — initial subsystem findings

Date: 2026-12-27
Working branch: integration/full-reconciliation
Baseline: main @ c00041a272021e46e6410a082a6c40518138c91b

This report records findings from targeted source review. It is not a complete line-by-line audit of every file and does not certify runtime behavior.

## 1. Main versus security-remediation baseline

- `main` currently has 150 tracked blobs and only seven numbered migrations (`0001`–`0007`).
- `security/platform-capability-remediation` has 880 tracked blobs and a much larger migration history, including tenant, workforce, independent-provider/Marketplace, owner-authority and security hardening migrations.
- The security branch is not a small patch on main; it is a substantially different platform snapshot. It must not be wholesale merged without a full migration and dependency reconciliation.
- The security branch contains platform-owner UI and subscription catalogue controls, capability grants, append-only platform security audit, MFA-gated owner operations, global suspension, and Marketplace suspension guards.
- The reviewed capability foundation uses a private capability ledger, fail-closed capability checks, actor derivation from auth.uid(), MFA aal2 checks, owner-only grant/revoke operations, and atomic audit writes. This is a positive design pattern, but all dependent functions, route call sites, grants, and tests still require full audit and execution.
- Main's default branch is currently unprotected according to GitHub branch metadata. Recommend enabling branch protection after owner approval; no settings were changed.

## 2. Inventory source branch — disposition

Source snapshots `feature/inventory`, `feature/salon-operations-workforce-redesign`, and `integration/phase3-notifications-reconciled` point to the same HEAD:
`d18bef9ff6c7ce64d9845231fd6453d8c996b227`.
Treat these as one source snapshot, not three independent implementations.

The inventory source contains:
- 10 API route files;
- 2 role-based inventory pages;
- 7 inventory UI component files;
- 2 inventory server/domain library files;
- 1 SQL migration;
- 3 inventory test files plus one DB SQL test;
- 3 inventory design/audit documents.

The security-remediation branch and main do not contain the same Inventory implementation. The feature branch's inventory files are therefore candidate source material only.

### Critical mismatch: migration is not the approved foundation

The source migration `20261214100000_inventory_foundation.sql` defines eight inventory tables:
1. inventory_categories
2. inventory_products
3. inventory_product_price_history
4. inventory_locations
5. inventory_branch_costs
6. inventory_stock_balances
7. inventory_idempotency_keys
8. inventory_movements

It does not implement the separately approved 17-table foundation. Do not apply this migration or incrementally extend it as though it were the approved final schema.

### Specific defects / gaps found in the reviewed SQL

- Idempotency request hashes use MD5, not the approved SHA-256.
- Stock is keyed by product rather than product variant.
- The model has no complete packaging conversion model.
- The model lacks the approved batch, quality-event, custody-account and control-event structures.
- The transfer function immediately posts paired transfer-out and transfer-in movements. It has no requested/approved/dispatched/in-transit/partial-receipt/discrepancy/completion lifecycle.
- Transfer authorization checks source branch access but does not independently authorize the destination branch.
- The posting function permits positive receipt-like stock movements into any active location without a complete condition/custody transition model.
- The migration's table and function inventory is much narrower than the full procurement, receiving, reservations, recalls, service-consumption and retail-sale lifecycle.
- The migration uses `SECURITY DEFINER` functions with `search_path = public, pg_temp`; these need hardening to a fixed minimal path and explicit qualification, with complete grant/call-site review.
- It is not enough to rely on the API route's checks: database functions must independently enforce tenant and branch authority.
- The source documentation itself records unresolved retail checkout/payment-ledger integration and migration-baseline mismatch.

### Inventory design documents reviewed

- `docs/INVENTORY_PHASE_1_AUDIT.md` (49 lines): describes earlier assumptions and phased work; it predates the user's later approved 17-table design.
- `docs/INVENTORY_FOUNDATION_SPEC.md` (130 lines): earlier 8/10-entity style schema proposal, not the current approved 17-table contract. It includes useful principles (immutable ledger, tenant FKs, no direct browser writes, idempotency, branch costing), but it must not override later requirements.
- `docs/RELEASE_HARDENING_AND_INVENTORY_PLAN.md` (83 lines): explicitly prohibits live DB writes/deployment and calls for branch reconciliation. It also records the unresolved retail tender/checkout architecture.

### Inventory disposition

Do not merge the source inventory SQL or APIs as-is. Preserve the UI and domain logic as reference material, then reimplement/adapt them against the approved 17-table schema, approved authorization model, and complete transfer lifecycle. Review all UI/API files and tests before selectively porting any code.

## 3. Other source snapshots requiring subsystem review

- `feature/independent-marketplace-booking`: distinct Marketplace/independent booking implementation; inspect public discovery, private location privacy, booking hold/confirmation, cancellation/rescheduling, payments, provider lifecycle, moderation, RLS and RPC security.
- `feature/six-role-portal-demos`: distinct six-role portal snapshot; compare route and role coverage with the workforce/security snapshot.
- `phase-3-notifications-hardening`: distinct notification/booking/payment/workforce snapshot; review email provider handling, webhook idempotency, retry authorization, consent, and payment callback paths.
- `audit/p0-1-migration-reconciliation`: migration and release audit source; compare its migration findings and verification SQL against the security branch before deciding whether any audit artifacts or fixes should be carried forward.
- `feat/resend-email-notifications`, `phase-2-payments-notifications`, `phase-1-foundation-hardening`, and the Vercel analytics branch are smaller snapshots requiring focused diffs and tests.

## 4. Safety and release status

- No SQL was applied to Supabase.
- No production deployment occurred.
- No branch was merged into main.
- No existing source branch was changed.
- No test suite was executed as part of this review.
- The reconciliation branch currently contains only the baseline inventory document and this findings report.

## 5. Next review order

1. Complete the inventory source file audit and write the approved 17-table design into a traceable implementation specification, including the role matrix and unresolved checkout decisions.
2. Audit the security branch's migrations in dependency order, including all owner/capability/suspension/Marketplace guards and their application call sites.
3. Audit independent Marketplace booking and privacy paths.
4. Audit payment/tender/refund/commission and M-Pesa-disabled gates.
5. Audit workforce, notifications, six-role portals, and Vercel/deployment configuration.
6. Build a path-by-path integration matrix with source SHA, file SHA, review status, risk, target action, tests, and acceptance status.
7. Implement only approved selective changes in this integration branch. Obtain explicit approval before any live DB write, deployment, or merge to main.
