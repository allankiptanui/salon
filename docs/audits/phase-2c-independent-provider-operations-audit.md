# Phase 2C-0 — Independent provider operations audit

**Audit date:** 2026-12-19  
**Repository:** `allankiptanui/salon`  
**Branch audited:** `feature/independent-marketplace-booking`  
**Audited head:** `d049129aea5293c93c2c41501336d12d33e3aee8`

## Executive finding

The independent-provider booking backend is substantially present, and several useful frontend components have already been built. The main Phase 2C gap is product integration: there is no independent-provider operations route or navigation workspace that mounts the existing booking and availability components.

Do not create new booking tables or duplicate booking RPCs to address this gap. First expose the existing operations through a provider-account-authorized workspace, then close the specific lifecycle and notification gaps listed below.

This was a read-only audit. No application logic, database schema, migrations, live data, branches, merges or deployments were changed by the audit.

## 1. Existing implementation inventory

| Area | Existing implementation | Audit result |
|---|---|---|
| Booking storage | `independent_appointments`, slot holds, append-only appointment events | Present |
| Concurrency | GiST exclusion constraint over professional busy windows; hold exclusion; busy-window trigger applies buffers | Present |
| Provider booking inbox data | `get_independent_provider_bookings` with status/date/profile filters and bounded pagination | Present |
| Booking detail/history | `get_independent_provider_booking_detail` returns customer, booking and event history | Present |
| Provider booking UI | `components/independent-provider-bookings.tsx` | Component exists; no provider operations page mounts it |
| Provider availability UI | `components/independent-provider-settings.tsx` | Component exists; no provider operations page mounts it |
| Availability data | Weekly rules, date exceptions, time off, provider locations and mobile service areas | Present |
| Availability integrity | Exclusion constraints prevent overlapping active weekly rules, custom-hour exceptions and pending/approved time off | Present |
| Provider status actions | `respond_independent_booking`, `advance_independent_booking` | Present |
| Provider schedule summary | `get_independent_provider_schedule_summary` | Present; no independent-provider calendar UI |
| Customer booking account | `/app/customer/independent-bookings` | Present |
| Notification event outbox | Event-triggered delivery jobs for booking lifecycle events | Present |
| Reminder generation | Idempotent 24-hour and 2-hour reminder event function | Present; scheduler intentionally not activated |
| Provider dashboard | No independent-provider dashboard route or dashboard-specific page found | Missing |
| Provider navigation | Customer/staff/receptionist/manager/admin navigation only | No provider operations entry |

### Booking lifecycle already enforced

- Provider acceptance and decline are transactional and lock the appointment row.
- Starting service is blocked before the scheduled start.
- Completion requires the service to have started.
- No-show is only permitted after the appointment window ends.
- Provider cancellation is supported by the status-transition RPC when a valid reason is supplied.
- Appointment events are append-only.
- Appointment busy windows include configured before/after buffers.

### Availability already supported

The existing settings component covers:
- Studio, meeting-point and private mobile-base locations.
- Mobile service radius and travel fee.
- Service delivery-mode configuration.
- Weekly availability rules.
- Date-specific closures and custom hours.
- Time-off requests.
- Professional-local timezone conversion.

The public slot engine already consumes these availability records and considers existing appointments and active holds. Avoid building a second availability model.

## 2. Integration and authorization findings

### P0 — No provider operations entry point

Correction recorded during Phase 2C-1 implementation: the repository already contains `/provider/bookings` and `/provider/settings` pages, and both `IndependentProviderBookings` and `IndependentProviderSettings` are mounted. The initial audit missed the `app/provider/` route tree. The actual P0 integration gaps are the lack of shared provider-workspace navigation, explicit selection when a user belongs to multiple independent accounts, and useful booking inbox filters/pagination.

The generic `/app/[role]/bookings` and `/app/[role]/calendar` pages query the salon `appointments` model and require salon roles. They are not suitable for independent marketplace appointments.

The global role model is intentionally limited to customer, staff, receptionist, manager and admin. Independent-provider access is represented by provider-account membership. Do not add a new global `provider` role merely to expose these pages. The provider workspace should authorize against the active independent provider account and the caller's active membership/ownership at the server and RPC layers.

**Required next action:** keep the existing routes and components, add a shared provider-workspace navigation, validate any selected account against the signed-in user's active independent memberships, and improve the existing inbox filters/pagination. The booking RPC must continue to enforce provider membership independently of the page.

### P1 — Provider booking list UI is narrower than its backend

The provider bookings RPC supports status, date range, professional profile, limit and offset. The current component receives a static initial list and does not expose filters or pagination. It does expose pending accept/decline, confirmed start, in-service completion, booking details, event history and authorized mobile destination details.

The UI does not currently expose provider cancellation or no-show actions, although the database transition function supports those transitions with server-side checks. Add these only with explicit reason capture and appropriate confirmation.

### P1 — Independent calendar is not integrated

A schedule-summary RPC exists and returns daily totals, status counts and completed value grouped by currency. The generic salon calendar does not use independent appointments. No independent-provider calendar page was found.

The existing provider availability settings are not a substitute for an appointment calendar: the first configures bookable hours; the second must show actual independent appointments and their lifecycle status.

### P1 — Rescheduling is not implemented

No independent-provider reschedule workflow or authoritative reschedule RPC was identified in the audited implementation. Do not implement rescheduling as a client-side date/time edit. It needs an atomic server-side transition that validates availability, slot conflicts, customer/provider authorization, event history and notification effects.

### P1 — Customer cancellation policy and UI are inconsistent

The customer booking component offers cancellation for both pending and confirmed bookings. The current database cancellation function explicitly permits customer cancellation only while the appointment is pending; after provider acceptance it raises `customer_cancellation_after_provider_acceptance_requires_provider_policy`.

This is safer than silently allowing an unconfigured cancellation, but the UI's generic error does not explain the policy. Phase 2C should keep the server guard and align the customer UI and published policy wording. A confirmed-booking cancellation workflow requires a deliberate policy decision; do not weaken the database guard to make the button appear to work.

## 3. Notification and reminder findings

- Booking-created, accepted, declined, customer-cancelled and provider status-change events feed the existing private notification outbox.
- The outbox stores event-derived messages and resolves recipient contact information at dispatch time.
- The claim function is service-role-only and uses row locking/skip-locked semantics.
- Email is enabled by default; SMS and WhatsApp depend on recipient preferences and verified phone status.
- The reminder enqueue function is idempotent for 24-hour and 2-hour reminders.
- The migration explicitly states that the reminder scheduler is not activated until notification operations are approved.

**Implication:** event generation and queue infrastructure exist, but the reminder schedule and actual delivery operations must be separately verified. Do not claim reminders are live merely because the SQL function exists. Email sender configuration and domain verification remain prerequisites from the existing project constraints.

## 4. Security and test evidence

- Provider booking read functions validate an active signed-in profile, an active independent provider account and provider-account access.
- Provider booking detail additionally scopes the appointment to the requested provider account.
- Provider state-transition RPCs validate provider management access inside the database and lock the appointment row.
- Customer and provider private mobile destinations are exposed through an authorization-checked RPC, not public marketplace discovery.
- Booking events are append-only.
- Availability integrity constraints prevent overlapping active rules, custom-hour exceptions and pending/approved time-off windows.
- Existing rollback-only SQL acceptance scripts cover independent-provider RLS and the booking lifecycle, including provider acceptance, notification outbox and reminder idempotency.

The SQL acceptance scripts require suitable active test actors and should only be run in a controlled test environment. There is no isolated test database or dedicated authenticated customer/provider identity currently available. Do not use arbitrary live customer/admin accounts as substitutes. Authenticated browser acceptance therefore remains outstanding.

## 5. Phase 2C implementation sequence recommended by the audit

| Sequence | Scope | Reuse |
|---|---|---|
| 2C-1 | Secure provider workspace entry, account selection and booking inbox integration | Existing provider memberships, booking list/detail RPCs and `IndependentProviderBookings` |
| 2C-2 | Mount availability settings and provide an independent-provider calendar | Existing availability tables, settings component and schedule-summary RPC |
| 2C-3 | Complete appointment lifecycle UI: provider cancellation and no-show, with reasons and server checks | Existing `advance_independent_booking` RPC; add only missing guarded workflow |
| 2C-4 | Rescheduling and cancellation-policy alignment | Add an atomic workflow only after policy decisions and migration audit |
| 2C-5 | Notification delivery and reminder operations verification | Existing outbox, channel preferences and reminder function |
| 2C-6 | Provider dashboard with today/upcoming/pending/completed summaries | Existing booking list and schedule-summary RPCs |

## 6. Acceptance gates before Phase 2C is complete

1. A signed-in independent professional can enter the provider workspace without a salon membership or a new global role.
2. A user cannot select or inspect another provider account by changing a URL or request parameter.
3. Provider booking list/detail is scoped to active provider-account membership and paginates correctly.
4. Accept/decline and lifecycle transitions are atomic, auditable and reject stale/invalid transitions.
5. Calendar and settings use the professional's configured timezone.
6. Availability edits cannot create overlapping rules, exceptions or time-off periods.
7. Provider cancellation and no-show require explicit reasons and respect server-side timing rules.
8. Customer cancellation messaging matches the server-enforced cancellation policy.
9. Rescheduling, if enabled, revalidates and reserves the new time atomically without leaving duplicate active bookings.
10. Notification delivery and reminders are verified end to end, with no claim of delivery while the dispatcher/scheduler is inactive.
11. Cross-account RLS and private destination tests pass.
12. Authenticated browser acceptance passes using isolated test identities.

## Audit conclusion

Phase 2C should begin with integration, not a database redesign. The first implementation target is a secure independent-provider workspace that mounts the existing booking inbox and settings. The audit identified no justification for creating duplicate booking/availability tables or replacing the current booking RPCs.

**Status:** Phase 2C-0 audit complete. Implementation not started. No database or application behaviour changed.


## Phase 2C-1 implementation correction

The first implementation pass verified the existing route tree and corrected the P0 finding above. The provider booking and settings routes were already present; Phase 2C-1 therefore integrates and hardens them rather than creating duplicate pages.

Implemented on `feature/independent-marketplace-booking`:
- Added shared navigation for bookings, professional profile, locations/availability and billing under `app/provider/layout.tsx`.
- Updated `/provider/bookings` to resolve only active independent-provider memberships visible to the signed-in user.
- When a user has multiple active independent accounts, the page requires an explicit account choice. A URL-supplied account ID is accepted only if it matches one of that user's active independent memberships.
- Added status filtering and bounded 25-row pagination using the existing `get_independent_provider_bookings` RPC.
- The existing database RPC continues to verify provider-account access and active independent-account status. Booking detail and lifecycle RPCs retain their own authorization checks.
- Owner, admin and manager members receive lifecycle controls. Other active membership roles receive a read-only inbox; this is a UI restriction in addition to, not instead of, database authorization.
- Booking timestamps now use the professional profile timezone where available, falling back to Africa/Nairobi.
- Added `tests/independent-provider-workspace.test.ts` for the workspace and authorization contracts.

No new tables, migrations, RPCs, live database writes, merges or deployments were introduced by Phase 2C-1.
