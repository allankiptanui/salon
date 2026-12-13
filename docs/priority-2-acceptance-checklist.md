# Priority 2 — Workflow, navigation and reliability improvements

Implementation branch: `phase-2-payment-completion`

Deployment and M-Pesa remain out of scope. Validate all workflows locally before any deployment.

## Implemented in this pass

### Navigation and arrival handling
- Added a role-scoped Arrivals workspace for receptionist, manager and admin.
- The workspace consolidates today's scheduled appointments and active QR walk-ins, with Nairobi-date filtering, branch scoping, exact result counts and links to the existing action pages.
- Both lists now paginate independently at 50 rows per page; page links retain the selected branch, so a count above the first page is not silently truncated.
- Removed separate Walk-in customers and Live queue entries from receptionist and management side navigation. Their workflows remain accessible from the Arrivals workspace.
- Clarified staff navigation labels as My daily schedule and My calendar; management uses Team calendar.

### Type contracts
- Replaced explicit `any` annotations in the queue page, staff schedule and calendar page with named row contracts.
- Added explicit workforce time-off request and appointment-conflict contracts, including object-or-array relation normalisation, to the workforce operations page.
- Normalised Supabase joined relationships that may be returned as either a single object or an array.
- The first CI attempt exposed incorrect relationship cardinality assumptions and a nullable payment-status prop. Follow-up commits corrected those issues; the corrected head must still pass the current CI run.

### Error and retry behaviour
- Added a reusable `QueryErrorState` with an explicit refresh action.
- Added a role workspace error boundary with a retry action and support reference.
- Applied the shared query error state to queue, staff schedule, calendar, waitlist and management dashboard query failures.
- Added retry controls for service loading and slot availability in the customer booking wizard.

### Availability and staff unavailability
- Availability remains fail-closed: the booking UI does not invent slots or bypass the database availability RPC if it fails. The customer can retry the lookup.
- If a service has no active eligible stylist at the selected branch, the booking wizard now offers the customer the existing waitlist workflow.
- Existing appointments are not silently reassigned when a stylist becomes unavailable. A manager must review the affected appointments and agree a replacement/reschedule with the customer. Automatic reassignment would risk changing the customer's selected stylist without consent.

### KPI definitions and drill-downs
- Added direct appointment-list drill-downs for completed value, completed appointments, bookings made, today's appointments, pending appointments, average completed ticket and no-show rate.
- Drill-down links preserve the selected branch and the dashboard's Nairobi date range.
- Clarified that completed service value is catalogue value, not cash collected; documented the average-ticket, no-show and retention denominators.
- Accessibility preferences persist through the existing account preferences API. The workspace hydrator now receives the authenticated user ID, applies that account's server preferences, falls back only to that same user's browser preference key if sync is unavailable or no account row exists, and applies safe defaults rather than leaving another account's stale DOM settings active.
- KPI drill-downs now use a future-only filter for the pending count and a combined completed/no-show filter for the no-show-rate denominator. Bookings-made and today's appointments remain non-clickable because the current bookings filter cannot faithfully reproduce those metrics.

## Audit findings / remaining verification

- No debug route was found at the likely public route paths `app/api/debug`, `app/api/v1/debug` or `app/api/v1/salon/debug`. Confirm with a full local route-tree search before declaring this item closed.
- The workforce page now lists active appointments overlapping each pending time-off request, including service, customer, time and status, with a direct link to the booking record. Managers can use the existing appointment reschedule controls; approval remains database-blocked until conflicting appointments are resolved. No automatic stylist reassignment is performed.
- Static route-tree audit at commit `e6c9eb2` enumerated all 84 `app/api/**/route.ts` handlers. No route path contains `debug`, `health`, or an internal diagnostic endpoint. Authenticated routes use the shared `authed`/`guard` helpers or `getSession`; intentional public routes are token-protected, signup is rate-limited, and provider callbacks use callback-secret/signature verification. This is a route-tree and handler-entry audit, not a penetration test.
- Verify the Arrivals workspace with receptionist, manager and admin accounts, including branch isolation, multi-branch filters, empty states, and more than 50 appointments/queue entries across multiple pages.
- Verify all retry actions recover from a temporary network failure and remain safe under repeated clicks.
- Verify KPI drill-downs return the same branch/date/status population represented by the KPI.
- Confirm accessibility preferences survive sign-in on a second device and remain consistent after changing theme, text size, contrast, motion and link-underlining settings. Verify account switching does not retain the previous account's DOM preferences.

## Local acceptance checklist

- [ ] Receptionist sees Arrivals workspace and no longer has duplicate Walk-in customers / Live queue navigation entries.
- [ ] Manager/admin see only their authorised branch data; branch filters persist into appointment and queue management.
- [ ] Staff can distinguish My daily schedule from My calendar.
- [ ] Queue, schedule, calendar, waitlist and dashboard query errors expose a working retry action.
- [ ] Unexpected role-workspace errors show the recovery boundary and reset action.
- [ ] Service and availability lookup errors can be retried without losing the selected booking details.
- [ ] No stylist available for a service leads to the customer waitlist, not a false availability result.
- [ ] Pending time-off requests show overlapping appointments, and manager can open each booking to contact the customer and agree a reschedule/reassignment.
- [ ] Database rejects time-off approval while an active appointment still overlaps the requested absence.
- [ ] KPI drill-downs match their labels, status filters, date windows and branch scope, including upcoming-only pending and completed-plus-no-show denominator filters.
- [ ] Accessibility settings persist across devices and account switching resets or restores the correct user's settings.
- [ ] Full route-tree audit confirms no debug/health/internal diagnostic API endpoint is exposed (static audit completed; re-run after adding future routes).
- [ ] CI typecheck, lint, unit tests and production build pass on the final Priority 2 commit.

