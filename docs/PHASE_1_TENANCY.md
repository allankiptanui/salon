# Phase 1 — Foundation hardening and tenant schema

## Status

This branch contains an additive database migration and a server-only boundary hardening change. It is a **schema foundation**, not a completed multi-tenant launch.

## Included

- Adds `salons`, `salon_branches`, `salon_memberships`, and `salon_customers`.
- Creates the initial Lilland Salon tenant and its primary `MAIN` branch.
- Backfills current services, staff, staff-service links, staff hours, appointments, settings, gallery media, notifications, audit logs, staff memberships and customer associations into that tenant.
- Adds `salon_id` and relevant `branch_id` ownership columns, indexes, and composite foreign keys to prevent cross-salon staff/service references.
- Makes salon settings tenant-keyed.
- Adds a server-side membership predicate function.
- Adds compatibility triggers so legacy server writes are assigned to the initial salon while API migration is in progress.
- Reworks booking idempotency to handle same-key concurrent retries without leaking a unique-key error.
- Corrects the dashboard booking metric to count appointments scheduled in the current Nairobi calendar month.
- Marks the Supabase service-role client module as server-only.

## Important rollout restriction

Do not onboard another salon or create operational data for another tenant yet. Existing API routes still contain legacy global role checks and unscoped service-role queries. The compatibility triggers intentionally route legacy writes to the initial Lilland tenant. They are a transition mechanism, not a multi-tenant routing strategy.

Before enabling a second tenant, all relevant API handlers, RPCs, reports, exports, media operations, settings, notifications, and dashboard metrics must:
1. Resolve the target salon from a trusted server-side context.
2. Verify the authenticated user's active salon membership and required membership role.
3. Apply `salon_id` filters to every service-role read, update and delete.
4. Verify branch membership/assignment where a branch is relevant.
5. Avoid accepting a tenant ID as authorization merely because it was supplied by the browser.
6. Add tenant-isolation and cross-tenant IDOR tests.

The legacy `profiles.role` field remains in place for compatibility. Membership roles must become the authorization source before SaaS onboarding. Do not assume the current app is already tenant-isolated because the new tables have RLS enabled: the service-role client bypasses RLS.

## Apply migration

1. Take a verified Supabase backup or snapshot.
2. Confirm the production migration state and that migrations 0001–0007 have been applied.
3. Review `supabase/migrations/0008_tenant_foundation.sql` in a non-production environment first.
4. Apply the migration once through the project's normal Supabase migration process / SQL Editor.
5. Verify that the Lilland salon and MAIN branch exist, all existing tenant-owned records have a non-null `salon_id`, and all existing appointments have a valid `branch_id`.
6. Run the complete application and database test suite before production rollout.

The migration is wrapped in a transaction. Do not manually apply only selected statements.

## Phase 1 remaining work

- Migrate every service-role API/RPC path to explicit tenant membership and branch scoping.
- Resolve the one-staff-profile-per-user legacy key design before allowing the same staff identity to work across multiple salons.
- Make profile role changes and salon membership changes atomic and audited.
- Replace process-local rate limiting with a distributed store before relying on limits across Vercel instances.
- Add SQL integration tests for migration/backfill, same-key booking concurrency, tenant constraints and RLS/service-role boundaries.
- Add CI and browser-level tests, then run typecheck, lint, unit tests and production build.
- Review the dashboard metric definition with the product owner if "monthly bookings" should mean created during the month rather than scheduled during the month.

## Acceptance gate

Phase 1 is complete only when migration execution is verified, every service-role route is tenant-scoped, authorization is membership-based, cross-tenant tests pass, distributed rate limiting is in place, and CI is green. Until then, operate as the existing single salon only.
