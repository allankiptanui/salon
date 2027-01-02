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


## 10. Expanded route and authorization review (2027-01-02)

The following additional findings were verified against the integration baseline source. They refine the preliminary findings above and remain static-code findings unless explicitly described otherwise.

### STY-006 — Stylist schedule and history queries omit salon and branch predicates

**Severity:** High — tenant/branch isolation risk  
**Evidence:**
- `app/app/[role]/schedule/page.tsx` calls `requireRole(['staff'])`, then reads appointments using only `staff_id` and a date range.
- `app/app/[role]/history/page.tsx` calls `requireRole(['staff'])`, then reads appointments using only `staff_id` and status.
- Both queries use `admin()`, which bypasses RLS.
- In contrast, the staff dashboard and calendar explicitly scope appointment reads by `salon_id` and the session's `branchIds`.

**Impact:** If a profile can have staff appointments associated with more than one salon or branch, the schedule/history queries can return rows outside the active salon membership context. The code review establishes a missing authorization predicate; it does not establish that cross-tenant data was actually returned in production.

**Required correction in the implementation phase:** Add server-derived `salon_id = session.salonId` and `branch_id IN session.branchIds` predicates to both reads, and confirm schema uniqueness/membership invariants. Do not accept salon or branch IDs from query parameters as authority.

### STY-007 — Staff appointment list navigation is structurally inconsistent

**Severity:** High — workflow defect  
**Evidence:** The staff navigation links to `/app/staff/bookings`, but the shared bookings page requires `manager` or `admin`. The staff-specific schedule and calendar exist separately.

**Required correction:** Keep the management bookings route restricted. Design a dedicated staff appointment-list contract, or remove/replace the stylist navigation item after the product route is confirmed. The stylist view must expose only assigned appointments and only permitted fields/actions.

### STY-008 — Appointment status mutation has a stronger server-side boundary than the schedule read

**Severity:** Positive control / retain  
**Evidence:** `app/api/v1/salon/appointments/[id]/route.ts` resolves the verified session, validates the UUID and request body, rate-limits by actor, and delegates status transitions to `set_appointment_status_for_salon` with the session-derived actor and salon. The database function is documented as enforcing actor authority and legal transitions, including stylist ownership.

**Decision:** Retain this RPC-backed mutation boundary. Verify the SQL function's branch checks and transition matrix during implementation acceptance; do not replace it with direct client-side updates.

### STY-009 — Calendar and profile show useful scoping patterns

**Evidence:**
- `app/app/[role]/calendar/page.tsx` requires an allowed role, scopes the appointment query by session salon and branch IDs, and restricts a stylist to `staff_id = session.userId`.
- `app/app/[role]/profile/page.tsx` scopes personal profile data by the verified user ID and branch membership display by the session salon and branch IDs.
- `app/app/[role]/notifications/page.tsx` scopes notifications by both user ID and salon ID.

**Decision:** Reuse these explicit server-derived scope patterns where appropriate, while reviewing each privileged query independently.

### STY-010 — Workforce page combines many independently authorized operations

**Evidence:** `app/app/[role]/workforce/page.tsx` aggregates time entries, overtime, tips, commission ledger and adjustments, time-off, attendance corrections, missed clock-ins, break requests, and role-specific review controls. It uses a privileged client and builds role-dependent branch/staff filters.

**Risk:** A single route has a large authorization surface. Query filters and mutation RPCs must be reviewed as separate controls; UI visibility is not authorization. Particular attention is required for own-shift controls, break return/correction flows, commission visibility, and manager/receptionist/admin review actions.

**Decision:** Preserve the existing workflow until its use cases and RPC authority are mapped. Do not split or simplify the page before establishing which actions are allowed for each role and branch.

### STY-011 — Session scope is server-derived, but multi-membership behaviour needs explicit acceptance

**Evidence:** `lib/session.ts` derives the user ID from verified Supabase claims, resolves an active salon membership, and derives branch IDs from staff profile or active branch assignments. A salon-selection cookie is treated as a selector and is checked against active membership rather than trusted as authority.

**Risk to verify:** Staff branch derivation currently resolves a single `staff_profiles` row with `maybeSingle()`. The data model and constraints must guarantee that this row is unique for the selected salon/user, and that branch reassignment or inactive membership cannot leave stale staff scope. Test a user with multiple salon memberships and branch changes.

**Decision:** Retain claims + active membership as the authority source. Add explicit tests for multiple memberships, missing/inactive branch assignments, suspended/deleted profiles, and salon switching.

## 11. Phase 1 disposition

**Repository and static architecture reconnaissance: complete.** The stylist route inventory, key page boundaries, session authority, privileged Supabase access, status mutation boundary, and highest-priority read-scope defects are documented.

**Authenticated visual/browser inspection: not evidenced by this audit.** The user has stated that authentication is available. However, the connected execution tools exposed for this run provide GitHub and Render service/log operations but no interactive browser-control/session API for navigating the Render-hosted application, switching to a stylist identity, resizing the viewport, or capturing authenticated screenshots. Authentication availability alone is not evidence that a browser session was exercised. No credentials were requested or written to the repository. Consequently, no page is falsely marked as browser-tested, and responsive/theme behaviour remains unverified.

This is a hard evidence limitation, not a claim that the user lacks authentication. To close this last portion, the execution environment must expose the authenticated browser/session handle or a supported browser automation runner with the already-authorized session.

## 12. Prioritized implementation backlog (do not execute in Phase 1)

| Priority | Finding | Required outcome / acceptance criterion |
|---|---|---|
| P0 | STY-006 schedule/history scope | All reads are restricted to the active salon and assigned branch; tests prove a second salon/branch's appointments are excluded. |
| P0 | STY-001 / STY-007 bookings route mismatch | Stylist navigation resolves to a staff-only appointment list; manager bookings remain manager/admin-only. |
| P0 | STY-008 status mutation | SQL RPC verifies actor, salon, branch, assignment, clock/break/schedule prerequisites, and legal transition for every status change. |
| P1 | STY-011 session/membership invariants | Tests cover salon switching, multiple memberships, branch reassignment, inactive membership, and suspended/deleted profiles. |
| P1 | STY-010 workforce authorization surface | Every displayed record and action is mapped to staff self-service vs reviewer permissions; direct API/RPC calls reject unauthorized actors. |
| P1 | STY-003 privileged client typing | Replace broad admin client typing at the relevant boundary with generated database types and explicit read models. |
| P2 | STY-005 E2E coverage | Authenticated stylist journey covers dashboard → schedule/calendar → appointment action → history → workforce → profile. |
| P2 | Visual/responsive acceptance | Desktop, tablet, mobile and light/dark/system themes have recorded screenshots and keyboard/accessibility checks. |

## 13. Final Phase 1 checklist

- [x] Verify repository identity, integration branch, and baseline SHA.
- [x] Inspect application stack, strict TypeScript configuration, route inventory, session resolution and role guards.
- [x] Inspect stylist dashboard, schedule, calendar, bookings, history, hours, workforce, requests, performance, notifications and profile source.
- [x] Inspect appointment status API mutation boundary.
- [x] Identify privileged service-role reads and compare tenant/branch scoping patterns.
- [x] Record prioritized findings and implementation acceptance criteria.
- [x] Confirm Render preview service remains on `integration/full-reconciliation`, auto-deploy disabled; no deployment or live database write was made.
- [ ] Authenticated browser route/interaction inspection, viewport and theme acceptance — blocked only by absence of an interactive browser/session-control interface in this execution environment; not represented as passed.

**Phase 1 result:** Static repository/architecture audit is complete and ready for review. The authenticated browser/visual sub-gate remains explicitly open; Phase 2 implementation should not claim full browser acceptance until that evidence is captured.
