# Application boundary and authorization audit

Snapshot: 2026-12-28
Working branch: `integration/full-reconciliation`

## Current repository shape

The repository is one Next.js 15.5.31 App Router application. The current tree contains approximately:

- 83 page entrypoints.
- 106 API route handlers.
- 58 TypeScript modules under `lib/`.

The target of two independently deployable applications has **not** been implemented yet. Do not describe the current repository as a two-app monorepo.

## Existing route ownership

| Current route area | Primary responsibility | Intended product boundary |
|---|---|---|
| `app/(site)` | Salon public website, services and gallery | Salon |
| `app/app/[role]` | Customer, staff, receptionist, manager and admin operations | Salon |
| `app/provider` | Independent-provider workspace plus salon billing entry | Split by provider type |
| `app/marketplace` | Public independent-professional discovery and profile pages | Marketplace |
| `app/api/v1/salon` | Salon booking and operational APIs | Salon |
| `app/api/v1/professionals` | Independent-provider signup, setup and media | Marketplace |
| `app/api/marketplace` and `app/api/admin/marketplace` | Public discovery helpers and moderation APIs | Marketplace |
| `app/platform-owner` and `app/api/platform-owner` | Cross-platform owner controls | Shared platform control plane; keep one implementation |
| `app/api/v1/payments` | Salon payment APIs | Salon, with shared payment-domain contracts |

The current `/provider` workspace mixes independent-provider navigation with a salon billing-only view. That boundary must be split deliberately; do not duplicate provider authorization or billing rules.

## Existing authorization controls

- `lib/session.ts` derives salon role and branch scope from verified Supabase claims and active database memberships. Owner/admin membership is mapped to the Salon admin workspace while preserving the original authority value.
- `app/app/[role]/layout.tsx` validates the role route and calls `requireRole`.
- `app/provider/layout.tsx` checks the authenticated user, profile suspension/deletion state and provider/salon memberships.
- `lib/platform-owner.ts` requires verified claims, AAL2 and the database `is_platform_owner` predicate.
- `lib/platform-capabilities.ts` requires AAL2 and checks the database capability predicate.
- `lib/api.ts` centralizes request-session, permission and rate-limit checks for operational APIs.
- `lib/supabase/admin.ts` is server-only and bypasses RLS. Every call site must retain explicit actor authorization and tenant/record scoping.
- Middleware is a session-refresh and route-entry layer. It is not the final authorization boundary; server layouts, actions, API guards and database RPCs must continue enforcing access.

A full route-by-route API authorization audit is still required. The count of route handlers is not proof that each handler is correctly guarded.

## Release-sensitive findings

- M-Pesa callback processing already has a hard `MPESA_ENABLED` gate. The STK Push endpoint previously lacked one. The gate is now enforced before authentication/database/payment work, and the Daraja helper independently refuses to run while disabled. A direct-API regression test was added.
- Subscription entitlement resolution remains observation-only: enforcement is explicitly disabled in compatibility mode. Do not turn it on during app separation.
- The public Salon website resolves the active salon by the fixed slug `lilland-salon` and its primary branch. This is acceptable as a current default-site implementation, but it is not yet a domain-aware, multi-tenant public-site resolver.
- `lib/site-url.ts` falls back to localhost. Preview and production origins must be configured explicitly; the canonical URL must not point to a placeholder or localhost in a deployed environment.
- `app/api/v1/debug-session` is development-only and returns 404 in production. Keep it out of production diagnostics and do not expose service-role data through it.

## Recommended target layout

Use a workspace monorepo with two deployable Next.js applications and shared packages. The shared database remains the existing `lilland-salon` Supabase project.

```text
apps/
  salon/                 # Salon public site and salon operations
  marketplace/           # Public discovery and independent-provider experience
packages/
  auth/                  # Request-bound identity, memberships, capabilities
  database/              # Supabase clients, generated types, shared RPC contracts
  platform/              # Provider accounts, subscriptions, entitlement snapshots
  notifications/         # Shared notification contracts and delivery services
  ui/                    # Shared accessible components and design tokens
  config/                # TypeScript, lint and build configuration
```

The platform-owner control centre should retain one shared authorization and service implementation. It can be mounted in the Salon deployment initially, but its APIs and domain services must be usable by both applications without duplicated owner logic.

## Safe extraction sequence

1. **Freeze shared contracts:** document auth claims, salon membership, provider membership, capability checks, tenant identifiers and shared RPC contracts.
2. **Create shared packages without moving routes:** extract only modules with clear ownership and stable tests.
3. **Extract Marketplace:** move public discovery, professional profiles, independent-provider onboarding/workspace and Marketplace moderation behind the Marketplace app boundary.
4. **Extract Salon:** move salon public pages, customer/staff/manager/admin operations and Salon APIs behind the Salon app boundary.
5. **Keep one shared platform layer:** subscription catalogue, entitlement observation, platform capabilities, global suspension and notification contracts must not fork.
6. **Configure independent preview deployments:** separate app roots and environment variables, both using the same existing Supabase project.
7. **Run authenticated acceptance:** verify role isolation, provider ownership, cross-tenant denial, public profile privacy, booking and notification journeys in both applications.

Do not perform a bulk folder move before package ownership and route/API dependencies are mapped. Preserve existing route compatibility during extraction and do not deploy production as part of this phase.
