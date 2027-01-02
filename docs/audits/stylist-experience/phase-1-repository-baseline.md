# Stylist Experience — Phase 1 Repository Baseline

**Status:** Initial repository reconnaissance  
**Scope:** Read-only inspection of the remote GitHub branch and linked Render preview service  
**Repository:** `allankiptanui/salon`  
**Baseline branch:** `integration/full-reconciliation`  
**Baseline commit:** `bf5a1ad7947a08b5f90b0ec7aeb18facb2687dd0`  
**Audit branch:** `stylist-recon`  
**Audit date:** 2027-01-02

## 1. Change-control statement

This phase is an audit. No application source, schema, migration, environment variable, production setting, or live database record was changed during reconnaissance.

Work is performed against GitHub directly. A local checkout or local working-tree status is not part of this operating model and is not a prerequisite.

The audit branch was created from the verified `integration/full-reconciliation` baseline. This report is documentation-only; it does not alter runtime behaviour.

## 2. Repository and runtime baseline

### GitHub

- Repository: `allankiptanui/salon`
- Baseline branch: `integration/full-reconciliation`
- Baseline HEAD: `bf5a1ad7947a08b5f90b0ec7aeb18facb2687dd0`
- HEAD subject: `fix: suppress stale notification backlog before scheduling`
- HEAD commit timestamp: `2027-01-01T23:46:01Z`
- Audit branch: `stylist-recon`, created from the baseline branch.

### Stack observed

The repository package and TypeScript configuration indicate:

- Next.js App Router, Next.js 15.5.31
- React 19
- TypeScript with strict mode enabled
- Supabase JavaScript client and Supabase SSR integration
- Zod
- Vitest
- Playwright configuration

Installed dependencies and compiler flags are not evidence that every implementation uses these tools safely or consistently. Usage must be inspected at each relevant boundary.

### Render

The Render service `lilland-salon-marketplace-preview` is linked to:

- Repository: `https://github.com/allankiptanui/salon`
- Branch: `integration/full-reconciliation`
- Runtime: Node
- Build command: `npm ci && npm run build`
- Start command: `npm start`
- Region: Frankfurt
- URL: `https://lilland-salon-marketplace-preview.onrender.com`
- Auto-deploy: disabled
- Pull-request previews: disabled

The latest listed live deployment at reconnaissance time was built from the same baseline commit `bf5a1ad7947a08b5f90b0ec7aeb18facb2687dd0`. Because auto-deploy is disabled, pushing or merging a commit will not itself deploy this Render service. No deployment was triggered.

Render's environment-variable listing exposed names only. The observed names were `NEXT_PUBLIC_SITE_URL` and `NEXT_PUBLIC_SUPABASE_URL`; values were not retrieved or recorded. Linked environment groups may contain additional values.

## 3. Stylist-facing route inventory

The staff navigation in `lib/nav.ts` references these destinations:

| Route | Purpose inferred from route/page | Initial status |
|---|---|---|
| `/app/staff` | Staff home / daily overview | Page exists |
| `/app/staff/schedule` | Daily appointment schedule | Page exists |
| `/app/staff/calendar` | Calendar | Page exists |
| `/app/staff/bookings` | Booking list | Role contract mismatch identified |
| `/app/staff/replacements` | Appointment replacement requests | Page exists |
| `/app/staff/history` | Completed/cancelled/no-show history | Page exists |
| `/app/staff/hours` | Read-only working hours and assigned services | Page exists |
| `/app/staff/workforce` | Attendance, breaks and workforce requests | Page exists |
| `/app/staff/inventory` | Inventory workspace | Page exists; separate access audit required |
| `/app/staff/requests` | Personal request queues | Page exists |
| `/app/staff/performance` | Performance workspace | Page exists |
| `/app/staff/notifications` | Personal notifications | Page exists |
| `/app/staff/profile` | Staff profile | Page exists |

This is a route/component inventory, not proof that all routes render successfully or that all interactions work. Route existence, navigation visibility, authorization and successful browser completion are separate acceptance conditions.

## 4. Preliminary architecture and security findings

These findings are based on static source inspection. They are not yet authenticated-browser-confirmed vulnerabilities.

### STY-001 — Staff navigation points to a manager/admin-only bookings page

**Severity:** High — workflow defect  
**Evidence:**
- `lib/nav.ts` includes `/app/staff/bookings`.
- `app/app/[role]/bookings/page.tsx` calls `requireRole(['manager', 'admin'])`.

**Impact:** A staff member following the navigation destination is rejected by the page's role guard.

**Architectural decision:** Do not weaken the manager bookings page's authorization to make the route work for stylists. Define a stylist-owned appointment-list read model and route contract, with explicit staff identity and tenant/branch scoping. Confirm the intended product route during the browser audit before implementing it.

### STY-002 — Service-role appointment reads require a consistent tenant boundary review

**Severity:** High — security review required  
**Evidence:**
- `app/app/[role]/schedule/page.tsx` queries appointments by `staff_id` and date range.
- `app/app/[role]/history/page.tsx` queries appointments by `staff_id` and status.
- Both use the administrative Supabase client.

**Impact:** The service-role client bypasses RLS. The application must enforce tenant and applicable branch/ownership boundaries explicitly in every query. Filtering by staff identity alone is not a sufficient tenant-isolation contract where identities can have multiple memberships.

**Architectural decision:** Establish a server-side, typed staff-scoped read boundary that derives salon and branch scope from the verified session. Never trust tenant or staff identifiers supplied by the browser as the authorization source. Review every stylist data query and mutation for the same issue. This is a code-review finding requiring validation against membership and schema semantics; it is not a claim that cross-tenant disclosure has been demonstrated.

### STY-003 — Administrative Supabase client erases generated database typing

**Severity:** Medium — maintainability and correctness debt  
**Evidence:** `lib/supabase/admin.ts` declares the client with broad `any` generic parameters.

**Impact:** Query result types and schema changes are not reliably checked at compile time at this important privileged boundary.

**Architectural decision:** Use generated Supabase database types for server clients and explicit typed read models. Avoid a repository-wide type migration during Phase 1; only propose changes directly needed by the stylist experience.

### STY-004 — Workforce route is a high-responsibility page

**Severity:** Medium — maintainability / auditability  
**Evidence:** `app/app/[role]/workforce/page.tsx` contains multiple role-dependent workforce domains, including attendance, breaks, overtime, time-off, corrections and related records.

**Impact:** A route that combines multiple workflows can become difficult to reason about, test and authorize consistently.

**Architectural decision:** Do not split it speculatively. First map each stylist-visible task, its data dependencies and mutation boundary. If the page mixes distinct use cases or authorization policies, separate application use cases and read models before extracting UI components.

### STY-005 — Authenticated stylist end-to-end coverage not yet evidenced

**Severity:** Medium — release confidence gap  
**Evidence:** Inspected Playwright configuration and the available E2E test inventory; no complete authenticated stylist journey was identified in the inspected test paths.

**Impact:** Static/unit tests do not prove that a stylist can complete the real browser workflow under an authenticated session.

**Architectural decision:** Add an authenticated stylist acceptance journey once a safe test identity and browser test environment are established. Do not store real user credentials in source control or audit documentation.

## 5. Positive foundations to retain, subject to verification

- Server-side session resolution and role guards.
- Explicit salon membership and branch assignment context.
- Existing database RPCs for sensitive workforce transitions.
- Zod validation at request boundaries.
- Nairobi-aware date utilities.
- Existing workforce unit tests, including break-related calculations.
- Shared UI primitives and shell components.

These are candidates to retain, not blanket approvals. Each relevant use must be assessed for correct authorization, data ownership, error handling and browser behaviour.

## 6. Browser audit status and limitations

**Not yet completed:** authenticated stylist browser inspection.

The Render preview is configured against `integration/full-reconciliation`, and the latest live deployment matches the repository baseline. However:

- The Render service is not configured for automatic deployment.
- The public site could not be retrieved through the available web page reader.
- No authenticated stylist browser session was available in the inspected tool context.
- No authenticated route, interaction, responsive layout or visual state is therefore marked as browser-verified.

Do not interpret source inspection or a successful Render deployment status as browser acceptance.

## 7. Phase 1 acceptance checklist

- [x] Verify repository identity and target branch.
- [x] Resolve the exact baseline commit SHA.
- [x] Inspect package and TypeScript configuration.
- [x] Inventory initial stylist-facing routes.
- [x] Inspect representative stylist dashboard, schedule, hours, history and workforce pages.
- [x] Inspect relevant session, navigation and Supabase client boundaries.
- [x] Identify the linked Render service and deployment configuration.
- [ ] Obtain authenticated stylist browser access in a safe test environment.
- [ ] Inspect every stylist route and primary interaction in the browser.
- [ ] Verify desktop, tablet and mobile layouts.
- [ ] Verify light, dark and system themes.
- [ ] Complete the tenant, branch and role authorization review for stylist operations.
- [ ] Publish the prioritized, evidence-backed audit findings and acceptance criteria.

## 8. Explicit out-of-scope actions

Until Phase 1 evidence is complete and implementation scope is approved:

- No application UI or business-logic changes.
- No database schema changes or migrations.
- No live Supabase writes.
- No environment-variable changes.
- No production or preview deployment.
- No unrelated legacy refactoring.
- No weakening of role, tenant or branch authorization to make a screen appear functional.

## 9. Next required evidence

The next audit increment must capture, for each stylist route:

1. Route and authenticated role.
2. Expected and observed page state.
3. Primary actions and resulting state transitions.
4. Loading, empty, error and success states.
5. Responsive behaviour.
6. Authorization outcomes for permitted and prohibited records.
7. Screenshot or reproducible browser evidence.
8. Severity, root cause and acceptance criteria for each defect.

The audit is complete only when findings are reproducible and traceable to evidence.
