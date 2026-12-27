# Inventory migration dependency reconciliation

**Status:** static source review only. No database was connected, queried, migrated, or modified.

## Executive decision

Do not cherry-pick or apply `20261214100000_inventory_foundation.sql` as the finished inventory implementation. The migration is additive against the shared Salon schema and its immediate foreign-key/function dependencies are present in the security branch's migration lineage, but the application contract and inventory data model are not compatible with the security branch without a deliberate integration.

The correct disposition is:

- retain the security branch's current session and authorization foundation;
- use the legacy inventory migration, API, UI, and tests as reference material only;
- design a new forward-only inventory migration set for the approved 17-table model;
- integrate the inventory API only after the approved inventory permission matrix is defined and enforced in both route guards and database functions;
- preserve the existing shared Salon schema; do not replay historical migrations.

## Branch/migration facts established from Git trees

| Snapshot | SQL migration files | Relevant observation |
|---|---:|---|
| `main` at `c00041a` | 7 | Only migrations 0001–0007; not a sufficient integration base for current application features. |
| `feature/inventory` at `d18bef9` | 129 | Contains the legacy inventory foundation migration `20261214100000_inventory_foundation.sql`. |
| `security/platform-capability-remediation` at `d679b5e` | 250 | Contains the later tenant, audit, marketplace, owner-capability and subscription foundations, but does not contain the legacy inventory migration. |

The three snapshots share the numbered migration lineage through `0060`. The security branch has additional forward migrations beyond that shared base. A raw merge of the inventory branch would therefore bring in a large amount of unrelated historical application work and is not an acceptable way to obtain inventory.

## Immediate SQL dependency check

The legacy inventory migration directly relies on these existing public objects:

- `public.salons`
- `public.salon_branches` (including `salon_id`, `id`, and `active`)
- `public.profiles` (including `id`, `suspended_at`, and `deleted_at`)
- `public.salon_memberships` (including `salon_id`, `user_id`, `active`, and `role`)
- `public.salon_branch_assignments` (including `salon_id`, `user_id`, `branch_id`, and `active`)
- `public.audit_logs` (including `actor_id`, `salon_id`, `action`, `entity`, `entity_id`, and `meta`)

It also uses PostgreSQL UUID generation, identity columns, JSONB, row-level security, PL/pgSQL, and SECURITY DEFINER functions. The referenced tenant, profile, branch-assignment, and audit foundations are present in the security branch's migration lineage. This is a source-level dependency check, not proof that the live Supabase database has those exact objects or migration versions.

The migration's functions are granted to `service_role` for transactional writes. Its actor checks use the supplied `p_actor` value and Salon membership/profile records; the API is therefore a critical trusted-server boundary and must derive that actor exclusively from the verified session. Browser-supplied actor IDs must never be accepted.

## Application integration incompatibilities

### 1. Permission contract is absent from the security branch

The inventory branch adds these permission keys to `lib/permissions.ts`:

- `inventory:view`
- `inventory:view_cost`
- `inventory:view_ledger`
- `inventory:manage`
- `inventory:adjust`
- `inventory:transfer`

The security branch's current `lib/permissions.ts` does not define those keys. Inventory routes call `guard()` with those permission names, and the server read models use the same keys to redact costs and ledger details. Porting routes without first adding a reviewed permission contract would either fail type/authorization checks or create an incomplete boundary.

The inventory branch's permission assignments are not approved policy. No role grants should be copied until the owner confirms the matrix. Existing roles and branch assignment/session structures should be reused; do not add a new global Salon role.

### 2. Transfer API violates the approved workflow

The legacy transfer endpoint checks that the caller has access to the source branch, then calls one RPC that immediately posts both transfer-out and transfer-in movements. The SQL RPC authorizes the source branch but does not independently authorize the destination branch. There is no request/approval/dispatch/in-transit/partial-receipt/discrepancy/reconciliation lifecycle.

This is a release blocker. The new implementation must authorize both ends independently and represent the transfer as a controlled workflow with immutable movement events and idempotent partial dispatch/receipt.

### 3. Legacy data model is not the approved target

The migration creates eight inventory tables and models stock by product. The approved target is 17 tables, with stock at variant level and explicit units, packaging conversions, custody, batches, quality events, movement headers/lines, reservations-aware balances, branch costing, idempotency, and control events. The old migration does not implement the approved lifecycle or invariants.

### 4. Idempotency and audit need redesign

- Legacy request hashes use MD5; the approved invariant is SHA-256 over a canonical actor/operation payload.
- The server-side `audit()` helper logs an audit insert failure and continues. Critical inventory mutations must fail atomically if their required audit/control event cannot be persisted.
- The new write path must atomically commit movement facts, balance projections, branch costing, idempotency result, and required audit/control event.
- Reversals must be compensating movements; movement facts must remain immutable.

### 5. SECURITY DEFINER hardening

The legacy inventory functions use `SET search_path = public, pg_temp` and unqualified role/function dependencies in places. The security branch's newer platform SQL consistently uses an empty search path and qualified object references. New inventory SECURITY DEFINER functions should use a fixed minimal search path (prefer `''`) and fully qualify referenced objects. Review every function's owner, EXECUTE ACL, and service-role exposure as part of the new migration set.

## File-level disposition

| Legacy inventory artifact | Disposition | Reason |
|---|---|---|
| `supabase/migrations/20261214100000_inventory_foundation.sql` | **Rewrite** | Eight-table/product-level schema, MD5, immediate transfers, legacy search_path and audit semantics. |
| `lib/permissions.ts` | **Do not copy wholesale** | Merge only approved granular inventory permission definitions into the security branch's permission source. |
| `lib/session.ts` | **Retain security branch version** | The session files are materially identical in the reviewed snapshots; no need to replace the security baseline. |
| `lib/salon/inventory.ts` | **Selective reuse after review** | Pure validation, KES minor-unit and formatting helpers may be reusable; revalidate schemas against variants, packaging and batches. |
| `lib/salon/inventory-server.ts` | **Rewrite/adapt** | Service-role read models may inform design; audit is best-effort and product-based queries need variant/reservation/condition semantics. |
| `app/api/v1/salon/inventory/**` | **Rewrite/adapt** | Reuse route structure and validation patterns only; rebind to the new domain and permission contract. |
| `app/app/[role]/inventory/**`, `components/inventory/**` | **Selective UI reuse** | Useful visual/workflow reference, but forms, quantities, stock status, transfers and role gating must reflect the approved model. |
| `tests/**inventory**` | **Replace/extend** | Current tests assert the legacy product-level and immediate-transfer behavior. New tests must prove the 17-table invariants and authorization. |
| `docs/INVENTORY_FOUNDATION_SPEC.md`, `docs/INVENTORY_PHASE_1_AUDIT.md` | **Historical reference** | Keep for provenance; the approved 17-table reconciliation is the current design authority. |

## Required implementation gates

1. Confirm the exact live migration ledger and schema on the existing `lilland-salon` project. This has not been checked in this audit.
2. Produce a dependency-ordered, forward-only migration plan for the 17-table target. Do not replay the 129-file inventory branch history or the security branch's 250-file history.
3. Approve the inventory permission matrix for the existing Salon roles and define branch/custody scopes for each operation.
4. Implement database authorization independently of UI and server route checks, including both source and destination transfer authorization.
5. Implement atomic movement/balance/costing/idempotency/control-event writes and SHA-256 canonical request hashing.
6. Add acceptance tests for tenant isolation, branch isolation, role permissions, concurrency, no-negative-stock, reservations, quarantine/expiry/recall, partial transfers, discrepancies, compensating reversals, audit atomicity, and replay conflicts.
7. Run migration tests against a disposable database, then authenticated browser acceptance. No production deployment or live migration is implied by this plan.

## Explicitly not done

- No live Supabase inspection or migration application.
- No inventory permission matrix approval or role grants.
- No source code merged into the integration branch.
- No tests executed or marked passing.
- No production deployment.
