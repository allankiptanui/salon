# Inventory — Phase 1 Repository Audit and Gap Analysis

**Branch:** `feature/salon-operations-workforce-redesign` (base commit `64f5643`)
**Date:** 14 December 2026
**Safety:** read-only audit of the Git tree. No live Supabase project was contacted.

## 1. What actually exists

| Area | Finding |
|---|---|
| Inventory code | **None.** The prompt says `app/app/[role]/inventory/page.tsx` exists; it does not. No inventory table, migration, API route, permission, nav item or test exists. Only `docs/INVENTORY_FOUNDATION_SPEC.md` and the inventory section of `docs/RELEASE_HARDENING_AND_INVENTORY_PLAN.md` exist. The page is therefore built new, not upgraded. |
| Stack | Next.js 15.5 (App Router), React 19, TypeScript, Supabase (`@supabase/ssr`, `supabase-js`), **zod 4.6** for validation, Vitest 5 for tests, Tailwind 3. No component library beyond Tailwind and `lucide-react`. |
| Roles | `customer`, `staff`, `receptionist`, `manager`, `admin` (`lib/permissions.ts`). The membership role `owner` maps to `admin`; `Session.authority` preserves the distinction. The prompt's "Stylist" is the repo's `staff`. |
| Permissions | Single table in `lib/permissions.ts` (`can(role, perm)`). Inventory permissions must be added there. |
| Session and branch scope | `getSession()` in `lib/session.ts` returns `salonId`, `branchId`, `branchIds`. Staff: own branch. Manager/receptionist: active `salon_branch_assignments`. Admin: all active branches. Routes must compare requested branch IDs against `session.branchIds`. |
| API conventions | `app/api/v1/salon/<feature>/route.ts`; `guard(perm)` (auth + permission + rate limit), `ok()`/`fail()` envelope `{data}` / `{error:{code,message}}`, `dbFail()` maps Postgres exceptions through `DB_ERRORS` in `lib/salon-schemas.ts`. |
| Database access | Server-only `admin()` service-role client. Browser table access is revoked; tables enable RLS with no broad policies. Transactional work is done in `SECURITY DEFINER` functions named `*_for_salon` taking `p_actor`, `p_salon`, granted to `service_role` only. |
| Tenancy | `salons`, `salon_branches` with `unique(salon_id,id)`, `salon_memberships`, `salon_branch_assignments`. Composite FKs `(salon_id, branch_id)` are the established pattern. `salon_services` has `unique(salon_id,id)` (added in migration 0008), so recipes can use a composite FK. |
| Audit | `audit_logs(actor_id, salon_id, action, entity, entity_id, meta)`. Routes insert with a salon ID. |
| Notifications | `notifications(user_id, salon_id, title, body)` plus delivery-job tables. |
| Payments | `salon_payments` is **appointment-bound** (`appointment_id not null`, M-Pesa only). Cash goes through `cash_drawer_sessions` / `cash_drawer_entries`; card balance posting is separate. There is **no general checkout ledger** that a walk-in retail sale can attach to. |
| Money units | Whole KES integers everywhere (`salon_services.price integer`, `salon_payments.amount integer`, cash amounts integer). |
| Tests | Vitest unit tests for pure helpers. There is **no database test harness**; SQL checks live in `supabase/verification/*.sql`. |
| Migrations | 133 files. Legacy `0001`–`0060`, then timestamp-named files from `20261207…`. Two `0008_*`/`0009_*` names exist on different dates. The live migration ledger does not match filename prefixes one-to-one (see `PHASE_2_DATABASE_MIGRATION_RECONCILIATION.md`). |

## 2. Gaps and conflicts between the prompt, the spec and the repo

1. **Inventory page does not exist** (above).
2. **PO status set.** The spec omits `approved`; the prompt requires it. The prompt wins: `draft, submitted, approved, partially_received, received, cancelled`. (Phase 4.)
3. **Movement types.** The spec has a single `return`; the prompt separates `customer_return`, `supplier_return` and adds `damaged`. The prompt's list is used, plus `opening`.
4. **Cost precision.** The spec says `unit_cost_minor integer`, but the repo stores whole KES. A backbar product costed per ml is fractional in whole shillings. Decision: inventory money is stored as integer **minor units (1 KES = 100)**, columns suffixed `_minor`, converted at the checkout boundary.
5. **Retail checkout has no payment ledger to attach to.** Phase 7 needs a decision on how a non-appointment sale posts a tender (cash drawer entry vs. new payment type). Not blocking Phases 1–3; flagged.
6. **Role naming.** `staff` is used for the prompt's stylist; `owner` is `admin` with owner authority.
7. **Migration baseline mismatch** means the file must use a timestamp name and must **not** be applied to the live project by this work.

## 3. Design decisions for the foundation

- **Costing method: weighted average cost**, kept per `(salon, branch, product)` in `inventory_branch_costs`. Receipts recompute the average; sales, consumption, wastage and adjustments out use the current average; transfers carry the source average cost into the destination. Chosen over FIFO because the stock is consumables sold and used in partial quantities (ml, g), where FIFO layers add complexity without accounting benefit at this scale. Changing method later requires an explicit migration.
- **Negative stock is rejected** by a check constraint on balances and by the posting function.
- **Ledger immutability** is enforced by triggers that reject UPDATE, DELETE and TRUNCATE on `inventory_movements`, independent of grants.
- **Idempotency** is stored in `inventory_idempotency_keys` with a request hash; same key and same hash replays the stored result, same key with a different hash raises a conflict.
- **Single posting function** `post_inventory_movement` locks cost then balance rows in a stable order; all higher-level functions (adjustment, transfer, receipts, sales, consumption) call it so there is one place where stock changes.
- **Units** are an explicit allow-list (`each, ml, l, g, kg`) and a product's unit is fixed once it has movements; no implicit conversion.
- **Currency** is KES; tax is not hardcoded anywhere in this phase.

## 4. Phase scope agreed with the user

Phases 1–3 first (this audit, database foundation, product/stock workflows), verified before procurement and service consumption are built.
