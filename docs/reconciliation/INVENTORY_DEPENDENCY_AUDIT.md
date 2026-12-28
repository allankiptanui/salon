# Inventory migration dependency and security audit

**Scope:** source review of the 16 forward-only inventory migration files on `integration/full-reconciliation`, plus read-only checks against the existing `lilland-salon` project.

## Audit outcome

No source-level foreign-key, role-name, custody-shape, RLS/grant, or function-search-path incompatibility was identified in this pass. This is a static/source and read-only schema audit, not a PostgreSQL execution result.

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
- The additional `inventory_authorization_policies` table is a security-control table, separate from the 17 operational inventory tables. Therefore the complete inventory schema currently contains 18 `inventory_*` tables when this authorization table is counted.

### 5. RLS and function privileges

- RLS is enabled on all 17 operational tables and the authorization policy table.
- Direct table access is revoked from `public`, `anon`, `authenticated`, and `service_role`, then server-side `SELECT` is granted to `service_role`. Browser roles receive no direct table DML or read grants.
- Public RPC wrappers are security-invoker functions; internal mutation functions are security-definer functions with an empty pinned search path. Execute grants are limited to authenticated callers.
- The live project confirms `authenticated` has `USAGE` on the `private` schema, which is required for the invoker wrappers to call their internal functions.

## Remaining verification boundary

- Live Supabase currently has zero `inventory_*` tables and no inventory migrations applied.
- The audit did not write to Supabase, seed data, apply migrations, or run PostgreSQL acceptance SQL.
- `supabase/tests/inventory_dependency_security_acceptance.sql` is the next structural acceptance gate. It must run only after the full migration chain exists in an isolated PostgreSQL database or after separate approval for a controlled live test.
- Dynamic tests are still required for concurrency, rollback atomicity, partial receipts, dual-branch approvals, quarantine, invoice-based acceptance, independent return receipt, and idempotent replay.
