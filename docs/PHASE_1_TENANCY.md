# Phase 1 — Tenant authorization and production foundation

## Scope and current status

Phase 1 is being implemented on `phase-1-foundation-hardening`; `main` remains unchanged. The branch is **not production-ready until the SQL migrations are applied and verified in staging and the CI checks pass**.

The implementation now includes:
- Tenant/branch schema and legacy-data backfill.
- Membership-derived server sessions (salon role, salon ID and branch ID).
- Salon-scoped booking, status, staff, settings, dashboard and broadcast RPCs.
- Explicit tenant filters on the customer/staff/manager/admin pages and API reads/writes.
- Salon-scoped customer and staff administration; account-wide Supabase bans are no longer used by the salon-local admin screen.
- Tenant-aware RLS read policies as defense in depth.
- Shared PostgreSQL-backed rate limiting for Vercel instances.
- SQL staging verification script.

## Database migration order

Apply these migrations in order after 0001–0007:

1. `0008_tenant_foundation.sql` — creates salons, branches, memberships and customer associations; creates the Lilland/Main Branch tenant; backfills current rows; adds tenant/branch columns, indexes, composite foreign keys, compatibility triggers, membership predicate and new-signup association.
2. `0009_distributed_rate_limits.sql` — creates an atomic PostgreSQL fixed-window limiter and cleanup function. If pg_cron is enabled, it schedules daily cleanup.
3. `0010_tenant_scoped_rpcs.sql` — adds tenant-aware RLS policies and salon-scoped booking, slot, status, staff, settings and dashboard RPCs.
4. `0011_tenant_admin_operations.sql` — adds salon-local role changes, membership/customer suspension and broadcasts.

Do not apply these migrations piecemeal or out of order. Take a verified backup first and apply to a staging Supabase project before production.

## Application changes

### Identity and authorization

- `lib/session.ts` verifies Supabase claims, rejects globally suspended/deleted profiles, and derives the effective role from the active salon membership or active customer association.
- Salon selection is resolved from the `lilland_salon_id` cookie only after validating membership/customer association. Without that cookie, the first active association is used.
- Membership role `owner` maps to the existing application role `admin`; legacy `profiles.role` is retained for compatibility, not used as the operational authority when a membership exists.
- `lib/supabase/admin.ts` is server-only. Service-role calls bypass RLS, so every route/page query still has to apply explicit tenant scope.

### Tenant-scoped paths

The branch migrates the core booking, slots, services, staff management, media, notifications, reports, exports, settings, audit, dashboard, customer and user-management paths to use the active salon ID. Staff appointment views additionally scope by the staff member's assigned branch. Managers can see the active salon's appointments; branch-specific reporting currently uses the active branch.

### Distributed rate limiting

`lib/rate-limit.ts` calls `public.consume_rate_limit`, which uses a database upsert and is shared across Vercel instances. It fails closed if the RPC is unavailable. Apply migration 0009 before deploying this code; otherwise protected API requests will be rate-limited by the unavailable-store path.

The limiter uses fixed windows (not a sliding window). It is appropriate for the current request volume, but it adds a database round trip to guarded requests. Monitor its latency and database load before increasing traffic.

## Important limitations before SaaS onboarding

- The existing `staff_profiles.user_id` primary key still models one staff profile per auth user. A person cannot yet be a stylist in multiple salons. This needs a future membership/assignment refactor before that use case is enabled.
- The public marketing site currently resolves the fixed `lilland-salon` slug. Custom domains, subdomain routing and tenant-specific public site resolution are not implemented.
- The compatibility triggers in migration 0008 assign legacy inserts without an explicit `salon_id` to the initial Lilland tenant. All newly added code should pass the tenant explicitly. Do not create a second tenant until all legacy RPCs and any remaining server actions have been retired or tenant-scoped.
- Branch selection is not exposed as a customer/staff UI workflow yet; the current session defaults to the primary branch (or the staff member's assigned branch).
- PostgreSQL-backed rate limiting needs monitoring and scheduled cleanup. Confirm pg_cron scheduling on the target Supabase project or run `cleanup_api_rate_limits()` from a scheduled job.
- The SQL verification script does not replace concurrency/load tests or a full manual RLS review.

## Staging verification

After applying 0008–0011 in a disposable/staging Supabase project, run:

`supabase/verification/phase_1_tenant_verification.sql`

It asserts the default tenant and branch exist, checks tenant ownership/backfill completeness, checks key RPCs and RLS flags, and performs a small atomic rate-limit smoke test.

Then verify manually:
1. Sign in as a customer and confirm the active salon association is present.
2. Create a customer booking and verify it contains the correct salon and branch IDs.
3. Retry a booking with the same idempotency key and confirm the same appointment ID is returned.
4. Attempt to read/update another salon's service, appointment, media item and settings key using a valid UUID; expect no row / forbidden.
5. Confirm staff can see only their assigned salon/branch appointments.
6. Confirm a manager cannot change another salon's membership or broadcast to another salon.
7. Confirm customer/staff suspension is salon-local and future staff bookings prevent staff deactivation.
8. Confirm repeated requests from two separate app instances share one rate-limit counter.
9. Run the test suite and production build.

## Local validation commands

From the repository root, after resolving any Windows file-lock issue with `node_modules`:

```powershell
npm ci
npm run typecheck
npm run lint
npm test
npm run build
```

Do not delete or regenerate `package-lock.json` to work around an `EPERM` error. Close Node/Next processes and retry dependency installation.

## Phase 1 acceptance gate

Phase 1 may be marked complete only when:
- Migrations 0008–0011 have been successfully applied and verified in staging.
- All API routes and server-rendered portal queries are tenant-scoped.
- Membership authorization and salon-local administration are verified with positive and negative tests.
- Shared rate limiting is operational and monitored.
- Unit tests, SQL verification, typecheck, lint and production build pass.
- The draft pull request has been reviewed and merged deliberately.

Until then, continue operating only the existing Lilland salon. Do not onboard another salon or deploy to production based solely on the schema changes.
