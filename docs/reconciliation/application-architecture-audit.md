# Application architecture reconciliation audit

**Date:** 2026-12-28  
**Repository:** `allankiptanui/salon`  
**Working branch:** `integration/full-reconciliation`  
**Compared branches:** `integration/full-reconciliation`, `security/platform-capability-remediation`, `feature/independent-marketplace-booking`

## Findings

The working integration branch is a smaller Next.js application. The security branch contains a substantially larger feature set and is the preferred donor for missing functionality, but it is not a ready-made replacement.

| Measure | Integration branch | Security branch |
|---|---:|---:|
| Files under `app/` | 80 | 205 |
| Page/layout/API route files | 69 | 192 |
| `app/api/v1` route files | 26 | 97 |
| Next.js | 15.5.10 | 15.5.29 |
| Supabase JS package range | `^2.58.0` | `^2.120.0` |
| Zod package range | `^3.23.8` | `4.6.7` |
| Locked Vitest | 2.1.9 | 5.1.2 |
| Locked Vite | 5.4.21 | 8.4.1 |

The security branch adds 127 route files, 24 library files and 61 test files relative to the working branch. Important additions include:

- Public Marketplace discovery and professional profile pages.
- Independent provider onboarding, setup, billing, bookings, calendar and settings.
- Marketplace moderation pages and API endpoints.
- Additional Salon workforce, queue, cash, reports, commissions, waitlist, family, age-pricing and notification routes.
- Additional subscription entitlement and usage-metering libraries.
- Anonymous and mocked Playwright acceptance tests.

The `feature/independent-marketplace-booking` branch has a route and dependency structure close to the security branch, but has fewer platform-owner pages and does not contain the full capability-remediation migration set. Prefer the security branch as the primary feature donor, subject to file-by-file review.

## Important compatibility differences

1. The security branch upgrades Next.js from 15.5.10 to 15.5.29.
2. The security branch upgrades Zod from major version 3 to major version 4. This requires API compatibility review and tests before adopting it.
3. The security branch upgrades Vitest from 2.1.9 to 5.1.2 and Vite from 5.4.21 to 8.4.1. These should not be accepted as incidental dependency changes.
4. The integration branch excludes `supabase/functions/**` from Next.js TypeScript compilation. This exclusion fixed a previous preview build failure and must be preserved unless the build configuration is deliberately redesigned.
5. The security branch's `tsconfig.json` does not contain that exclusion.
6. The integration branch middleware protects `/app`; the security branch also protects `/provider`. The provider protection is required when the provider workspace is integrated.
7. The security branch includes Playwright tests configured to use an unreachable local Supabase URL and mocked routes. Preserve that isolation; browser tests must not read or write the live database.

## Recommended two-application boundary

Use a single Git repository with two independently buildable/deployable Next.js applications and shared internal packages. Both applications continue to use the existing `lilland-salon` Supabase project.

### Salon application

Owns salon operations and the existing role workspaces:

- Salon customer, stylist, receptionist, manager and admin workspaces.
- Salon booking, appointment lifecycle and workforce.
- Inventory, cash, commissions, reports, waitlist, loyalty and salon policy workflows.
- Salon-facing subscription and billing management.
- Platform-owner console and platform governance routes during the two-app transition.

### Marketplace application

Owns public discovery and independent-provider workflows:

- Public Marketplace and professional profile pages.
- Independent-provider onboarding, verification and moderation.
- Independent-provider setup, calendar, bookings, settings and billing.
- Marketplace customer booking journeys and independent booking history.
- Marketplace moderation workflows and public discovery APIs.

### Shared packages

Extract shared code rather than copying it between apps:

- `packages/auth`: session handling, claims, identity and role primitives.
- `packages/supabase`: browser/server clients, generated database types and shared query helpers.
- `packages/domain`: provider-account, salon, booking and subscription domain contracts.
- `packages/authorization`: capability, tenant and ownership checks.
- `packages/booking`: shared booking contracts, idempotency and lifecycle types.
- `packages/subscriptions`: catalogue, entitlements, usage and billing contracts.
- `packages/notifications`: delivery interfaces and notification event contracts.
- `packages/ui`: shared design tokens and reusable components.

The actual package split should follow import/dependency analysis; do not move files solely because their route name suggests an application.

## Migration approach

1. Keep the current integration app buildable while the missing Marketplace/provider routes and tests are integrated.
2. Create explicit app entrypoints and shared package boundaries in a separate, reviewable refactor.
3. Move Marketplace/provider routes and their server actions into the Marketplace app while preserving route contracts and authorization.
4. Keep Salon role routes and inventory/workforce operations in the Salon app.
5. Split API ownership by domain while maintaining compatibility wrappers for existing clients until acceptance tests pass.
6. Build and test both apps independently against the same mocked test environment, then perform authenticated acceptance against the existing Supabase project only after explicit approval.

Do not create a third Supabase project or branch. Do not enable M-Pesa, seed production catalogue data, or deploy production as part of this architecture work.

## Current status

**Architecture audit complete; extraction not started.** The security branch is the primary feature donor. The repository still needs dependency compatibility checks, API ownership mapping and import-graph analysis before files are moved. No application source code was changed by this audit.


## CI coverage and branch integration

The latest inspected security-remediation commit `d679b5e8` has a successful CI run (`52074418230`). Its application CI covers dependency audit, TypeScript, lint, unit tests, production build and anonymous/mocked Playwright browser acceptance.

The working integration branch currently has the dedicated PostgreSQL inventory acceptance workflow, but not the application CI workflow. The security branch CI trigger list also does not include `integration/full-reconciliation`.

When application features and compatible dependencies are integrated, restore the application CI workflow on the integration branch and add the integration branch to its triggers. Keep the inventory PostgreSQL acceptance workflow as a separate job; do not replace it with application CI.


## Shared authorization integration decision

The first shared-security code batch was applied to the integration branch in commit `911dc790`:

- `lib/session.ts`: operational role now comes from active `salon_memberships` or `salon_customers`, with branch scope derived from staff profiles and active branch assignments.
- `lib/permissions.ts`: includes the receptionist role and the expanded permission model.
- `lib/api.ts`: awaits the asynchronous shared rate limiter.
- `lib/supabase/admin.ts`: marks the service-role client as server-only and supports the configured secret/service-role key.
- `middleware.ts`: protects `/provider` in addition to `/app`.

The live database was read-only checked for the required `salon_memberships`, `salon_customers`, `salon_branch_assignments`, `staff_profiles.branch_id` and `salon_settings.salon_id` structures. They are present.

**Important selective-merge decision:** keep the integration branch's current `lib/rate-limit.ts`. It hashes limiter keys, bounds inputs and fails closed; the security branch's implementation sends raw keys and has weaker input validation. The security branch's `lib/api.ts` is adopted because it correctly awaits the limiter, while retaining the stronger current limiter.

The integration branch's professional signup and provider setup routes are also more advanced than the security branch copies. They include compensating Auth cleanup and atomic application-progress synchronization. Preserve these current route implementations, but keep them release-blocked until their six forward migrations are separately tested and approved. The platform-owner console uses its own `requirePlatformOwner()` guard, so it is not dependent on a salon membership session.

## Integration and verification progress

The shared authorization batch is integrated in commit `911dc790`. The working branch retains the stronger hashed, bounded, fail-closed rate limiter and adopts the security branch's tenant-scoped session, expanded permissions, awaited API rate-limit guard, server-only admin client and provider middleware guard.

The dependency baseline is now patched and committed: Next.js 15.5.31, Zod 4.6.7, Vitest 5.1.2, Vite 8.4.1, PostCSS 8.5.23 override, Sharp 0.35.6 and Supabase JS 2.120.0.

The latest application acceptance run passed dependency audit, TypeScript, lint, all unit tests and production build. The inventory PostgreSQL workflow also passed all structural and concurrency steps.

The route ownership manifest is recorded in `application-route-ownership.csv`. The 127 additional security-branch routes, new Marketplace/provider UI, remaining shared libraries and separate application extraction are not yet integrated. No production deployment or live database write was performed.
