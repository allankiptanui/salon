# Priority 2 — Workflow, navigation and reliability improvements

Implementation branch: `phase-2-payment-completion`

Deployment and M-Pesa remain out of scope. Validate all workflows locally before any deployment.

## Implemented in this pass

### Navigation and arrival handling
- Added a role-scoped Arrivals workspace for receptionist, manager and admin.
- The workspace consolidates today's scheduled appointments and active QR walk-ins, with Nairobi-date filtering, branch scoping, exact result counts and links to the existing action pages.
- Removed separate Walk-in customers and Live queue entries from receptionist and management side navigation. Their workflows remain accessible from the Arrivals workspace.
- Clarified staff navigation labels as My daily schedule and My calendar; management uses Team calendar.

### Type contracts
- Replaced explicit `any` annotations in the queue page, staff schedule and calendar page with named row contracts.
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
- Accessibility preferences were already persisted to the user's account and restored by the workspace hydrator; no duplicate preference system was added.

## Audit findings / remaining verification

- No debug route was found at the likely public route paths `app/api/debug`, `app/api/v1/debug` or `app/api/v1/salon/debug`. Confirm with a full local route-tree search before declaring this item closed.
- Verify staff-absence handling end-to-end with an actual time-off/absence record. Confirm the manager can identify affected appointments, contact customers, and use the existing reschedule/appointment management controls. Do not auto-reassign without customer consent.
- Verify the Arrivals workspace with receptionist, manager and admin accounts, including branch isolation, multi-branch filters, empty states, and more than 100 appointments/queue entries.
- Verify all retry actions recover from a temporary network failure and remain safe under repeated clicks.
- Verify KPI drill-downs return the same branch/date/status population represented by the KPI.
- Confirm accessibility preferences survive sign-in on a second device and remain consistent after changing theme, text size, contrast, motion and link-underlining settings.

## Local acceptance checklist

- [ ] Receptionist sees Arrivals workspace and no longer has duplicate Walk-in customers / Live queue navigation entries.
- [ ] Manager/admin see only their authorised branch data; branch filters persist into appointment and queue management.
- [ ] Staff can distinguish My daily schedule from My calendar.
- [ ] Queue, schedule, calendar, waitlist and dashboard query errors expose a working retry action.
- [ ] Unexpected role-workspace errors show the recovery boundary and reset action.
- [ ] Service and availability lookup errors can be retried without losing the selected booking details.
- [ ] No stylist available for a service leads to the customer waitlist, not a false availability result.
- [ ] Staff absence is reviewed by management and any reassignment/reschedule is agreed with the customer.
- [ ] KPI drill-downs match their labels, status filters, date windows and branch scope.
- [ ] Accessibility settings persist across devices.
- [ ] Full route-tree audit confirms no unprotected debug endpoint is exposed.
- [ ] CI typecheck, lint, unit tests and production build pass on the final Priority 2 commit.

