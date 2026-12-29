# Inventory migration dependency and security audit

**Scope:** source review of the 16 forward-only inventory migration files on `integration/full-reconciliation`, plus read-only checks against the existing `lilland-salon` project.  
**Last verified:** 29 December 2026. No live data, schema, grants, policies, or migration history were changed during this audit.

## Audit outcome

No source-level tenant foreign-key, custody-shape, or pinned function-search-path incompatibility was identified in the reviewed migration chain. The live structural inventory baseline is present and has been checked read-only. This does not constitute full behavioral, concurrency, or browser acceptance.

### 1. Tenant dependencies

- Existing live `salon_branches` has the required unique key `(salon_id,id)`.
- Existing live `salon_branch_assignments` has composite FKs to `salon_branches(salon_id,id)` and `salon_memberships(salon_id,user_id)`.
- Existing live membership role constraint contains `owner`, `admin`, `manager`, `receptionist`, and `staff`, matching the inventory authorization policy.
- Live `profiles` has `suspended_at` and `deleted_at`; branch and membership assignment tables have the `active` flags used by the capability helper.
- The validation-only tenant migration does not create or alter tenancy tables.

### 2. Foreign keys and custody

- The 17 operational inventory tables are created in dependency order.
- Tenant-owned entities use salon-scoped composite FKs where branch, variant, location, batch, custody, and movement identity must agree.
- Option A makes custody location mandatory and requires an accountable custodian or external department/party reference.
- Movement endpoints require branch, physical location, and custody account together; the insert guard checks that the custody account belongs to the same physical location.
- Stock balances reference the composite salon/branch/location/custody identity and the variant/batch identity.

### 3. Movement lifecycle

- Movement headers constrain movement types and lifecycle values.
- Movement lines are append-only and their insert trigger locks the parent header, rejects closed/posted headers, validates packaging conversion, and verifies source/destination custody-location matches.
- Posted headers become immutable. Transfer dispatch deliberately leaves `posted_at` null while custody is in transit, so the final physical receipt can close the original dispatch movement.
- The wrong-item return receipt correction closes both the receipt movement and its original dispatched return movement in one transaction, requiring exactly one still-open dispatch row.

### 4. Authorization

- Capability checks require an active, unsuspended profile, active salon membership, an allowed role, and active branch assignment for non-owner/admin roles.
- Owner/admin authority remains salon-scoped; platform-owner identity alone grants no salon inventory access.
- Self-approval is rejected. Manager monetary approval remains fail-closed at zero until the salon owner explicitly delegates a limit.
- The authorization policy table is separate from the 17 operational tables. The complete schema therefore has 18 `inventory_*` base tables.

### 5. Live structural observations (read-only, 29 December 2026)

| Check | Observed result |
|---|---:|
| Recorded inventory migrations | 16 |
| Inventory base tables | 18 (17 operational + authorization policy) |
| Inventory views | 1 |
| Base tables with RLS enabled | 18/18 |
| Direct inventory RLS policies | 0 |
| Direct `anon` / `authenticated` table grants | 0 |
| Unvalidated inventory foreign keys | 0 |

- The zero-policy result is consistent with the current RPC-only model only while browser table grants remain revoked. It is not evidence of row-level policy coverage. Authorization must be enforced by the guarded RPCs and their server-side callers.
- The view `inventory_usable_stock_v1` is readable by `service_role`; it is not directly exposed to browser roles.
- The private privileged inventory functions inspected use `auth.uid()` and an empty pinned `search_path`.
- The read-only foundation verifier completed successfully against the selected live project. No live inserts, updates, deletes, grants, policy changes, or migration applications were performed.

## Remaining verification boundary

- The inventory migration chain and structural acceptance files are present on `integration/full-reconciliation`; the PostgreSQL workflow runs them against a disposable PostgreSQL 17 service and does not connect to Supabase.
- The existing behavioral authorization test covers Owner, Manager, Receptionist, and Stylist (the existing `staff` membership role), plus inactive-assignment and suspended-user denial. A separate six-role acceptance test is being added to cover Salon Admin distinctly and prove Customer denial.
- Procurement/three-way matching, reservations, inventory-specific callback replay/mismatch, and refunds are not represented as accepted v1 workflows in the current 17-table foundation. They remain explicit follow-on scope; do not imply they are implemented by the structural schema.
- CI structural checks and pgbench uniqueness/row-lock stress do not replace full multi-session workflow tests for concurrent transfer receipt, rollback atomicity, and end-to-end inventory operations.
- Authenticated browser acceptance and the complete app/API workflow acceptance remain outstanding.
- No production deployment or live database write is authorized by this audit.
