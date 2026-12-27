# Booking lifecycle and appointment-state reconciliation

**Target branch:** `integration/full-reconciliation`  
**Reviewed source:** `integration/full-reconciliation`, `feature/independent-marketplace-booking`, `phase-3-notifications-hardening`, `security/platform-capability-remediation`  
**Live database:** `lilland-salon` (`tqcrorcnawcdlvscztfr`)  
**Audit date:** 2026-12-27  
**Audit type:** read-only source and live catalog/ledger inspection. No appointment records, payments, migrations, or live data were changed.

## Executive decision

The live database contains a substantially newer booking lifecycle than the API surface currently present on `integration/full-reconciliation`. The Marketplace donor branch carries branch-aware Salon booking, status, reschedule and reactivation routes, plus the independent-provider booking lifecycle. The integration branch still exposes legacy Salon booking and status routes and does not contain the corresponding reschedule/reactivation or independent Marketplace booking API paths found in the donor.

**P1 — integration booking authorization is weaker than the live/donor contract.** Its booking route calls the legacy `book_appointment` RPC, which derives the salon/branch from service and staff records, accepts a caller-supplied customer ID, and does not verify active customer membership in that salon or compare an existing idempotency key's payload. The donor route validates the active salon customer, active branch, service/branch relationship and uses the salon/branch-aware booking RPC with payload-integrity behavior.

**P1 — integration status changes call the legacy global `set_appointment_status` RPC.** That RPC has no salon or branch argument, checks the actor's global profile role, and does not enforce the current Salon workflow's branch assignment, arrival/queue/service transitions, or paid-before-completion rule. The live `set_appointment_status_for_salon` RPC does enforce those controls. The integration route has not been reconciled to it.

Do not treat the integration branch as release-ready for booking operations until these route/RPC divergences are corrected and tested.

## 1. Cross-branch source comparison

### Integration branch

The current API surface includes:
- `POST/GET app/api/v1/salon/appointments/route.ts`
- `PATCH app/api/v1/salon/appointments/[id]/route.ts`

The booking POST calls `book_appointment`. The status PATCH calls `set_appointment_status`. The integration tree does not contain the donor's appointment subroutes for rescheduling, reactivation, replacement, reschedule-slot lookup or appointment-scoped payments, nor the Marketplace independent booking endpoints.

### Marketplace/security donor branches

The donor branches include:
- Salon booking through `book_appointment_for_salon_with_age`, with explicit salon and branch context, active customer membership, active branch, service availability at that branch, recipient/family-profile validation and idempotency payload conflict handling.
- Salon status changes through `set_appointment_status_for_salon` and `set_appointment_status_with_reason_for_salon`.
- Salon rescheduling through `reschedule_appointment_for_salon`.
- Manager reactivation through `manager_reactivate_appointment_for_salon`.
- Independent-provider booking through slot holds and confirmation RPCs, with immutable service/duration/price snapshots, professional/provider scope and busy-window exclusion constraints.
- Independent-provider cancellation and rescheduling through dedicated lifecycle functions and append-only appointment events.

The donor branch is the better source for reconciliation, but files must still be ported and tested against the live catalog rather than copied blindly.

## 2. P1 — legacy Salon booking RPC lacks tenant/customer membership and payload-integrity checks

Integration source: `app/api/v1/salon/appointments/route.ts`.
- The route calls `admin().rpc('book_appointment', ...)` and supplies the session user as `p_customer`.
- The RPC signature has no salon or branch argument. It derives salon from the service and branch from the staff record/primary branch.
- The live `book_appointment` definition checks that the service is active and the staff record belongs to that service's salon, and relies on the exclusion constraint to prevent overlapping appointments.
- It does not verify that the supplied customer is an active `salon_customers` member for that salon or that the profile is active/not suspended.
- If an idempotency key already exists for that customer, it returns the existing appointment ID without comparing salon, branch, service, staff, start time or notes against the new request.

Donor source:
- The donor route verifies the active salon customer/profile, selected active branch, and active service availability at that branch.
- It calls `book_appointment_for_salon_with_age` with explicit salon and branch IDs.
- The live function compares all relevant booking fields when an idempotency key is reused and raises `idempotency_key_conflict` for a different payload.

**Required remediation:** replace the integration route's legacy call with the tenant-aware contract, retain server-derived actor identity, and prove that cross-salon booking and changed-payload retries are rejected. Preserve the existing overlap/exclusion protection. Do not change live data or replay historical migrations as part of this step.

## 3. P1 — legacy status route bypasses current salon/branch workflow policy

Integration source: `app/api/v1/salon/appointments/[id]/route.ts` calls `set_appointment_status(p_actor,p_id,p_status)`.

The live legacy RPC:
- Has no `p_salon` or `p_branch` parameter and selects the appointment by ID alone.
- Reads the actor's global `profiles.role`, rather than an active salon membership for the appointment's salon.
- Does not verify manager branch assignment.
- Allows the old transition set (pending to confirmed/cancelled; confirmed to completed/no-show/cancelled).
- Does not require `in_service` before completion and does not require `payment_status='paid'` before completion.
- Does not emit the current `appointment_workflow_events` record or the current customer/staff notification and cancellation-follow-up contract.

The live `set_appointment_status_for_salon` RPC instead:
- Scopes the appointment to the supplied salon and locks its row.
- Checks active profile and salon membership/customer status.
- Checks manager branch assignment and staff ownership.
- Enforces the current pending → confirmed/cancelled → arrived → waiting → in_service → completed workflow.
- Requires a paid appointment before completion and blocks confirmation when a required deposit is unpaid and not waived.
- Records workflow events, notifications, audit events and required cancellation follow-ups in the same transaction.

**Required remediation:** route all status changes through the salon-scoped RPC and preserve reason-bearing cancellation through `set_appointment_status_with_reason_for_salon`. Add negative tests for wrong salon, wrong branch, inactive membership, unauthorized role, illegal transition, unpaid completion, early no-show and cancellation cutoff. The old RPC should not remain reachable from the integration API once the replacement is accepted.

## 4. P2 — Salon reschedule/reactivation source is missing from integration API

The donor contains dedicated reschedule and manager-reactivation routes; the integration branch's appointment API tree does not.

Live database controls inspected:
- `reschedule_appointment_for_salon` locks the appointment row, checks customer/manager/admin authorization, customer cancellation-window policy, pending/confirmed status, future start, service duration snapshot and availability, then updates the interval and records workflow/audit/notification rows transactionally.
- `manager_reactivate_appointment_for_salon` requires manager/admin/owner authority, manager branch assignment, a cancellation reason, a future slot, active stylist and availability; it restores to confirmed only if the deposit/payment is already satisfied or waived, otherwise returns to pending.
- The appointments table has an active-booking GiST exclusion constraint for staff/time overlap, including pending, confirmed, arrived, waiting and in-service statuses.

Risks and integration notes:
- The Salon reschedule RPC has no idempotency key. A client retry can receive an error or repeat side effects rather than a stable replay result; add an explicit retry contract before enabling the route broadly.
- The route's Google Calendar synchronization is a post-commit best-effort side effect. Failures create a notification, but no durable calendar-sync outbox/retry guarantee was established by this audit.
- The reschedule availability query and exclusion constraint provide different protections: the query validates schedule/availability; the exclusion constraint prevents conflicting active appointments. Preserve both.

**Required remediation:** port the donor route/RPC contract after confirming the exact live signatures and ACLs; add replay-safe reschedule requests and durable calendar synchronization or explicitly document the weaker external-sync guarantee.

## 5. Independent Marketplace lifecycle — positive controls and remaining acceptance

The live schema contains:
- `independent_appointments`
- `independent_appointment_events`
- `independent_appointment_slot_holds`
- `independent_booking_reschedule_requests`

The live ledger records the independent booking foundation, slot/confirmation RPCs, lifecycle controls, cancellation/rescheduling, lock-order hardening, and related follow-up migrations. In particular, `20261219203551_independent_booking_cancellation_rescheduling_v1`, `20261219203929_independent_reschedule_request_lock_order_v1`, and `20261220123144_independent_reschedule_trigger_acl_hardening_v1` are present.

Positive controls confirmed in live definitions/constraints:
- Booking confirmation validates active customer account, held/unexpired slot, published active service and professional/provider account.
- Appointment and hold busy windows include before/after buffers.
- GiST exclusion constraints prevent overlapping active professional appointments and active slot holds.
- Appointment creation records a lifecycle event and claims the hold transactionally.
- Customer cancellation locks the appointment, checks ownership, active customer account, pending/confirmed state and provider-configured notice cutoff; retry of the same cancellation is idempotent.
- Customer rescheduling uses an idempotency key, locks the appointment, takes a professional advisory lock and creates a slot hold. Pending bookings can be moved directly; confirmed bookings create a provider decision request.
- Provider response locks appointment, hold and request in a consistent order, validates that the original appointment interval has not changed, checks expiry/hold status and revalidates availability before accepting.
- A status-change trigger releases pending reschedule holds and cancels pending requests when the appointment leaves confirmed status.

Acceptance still required:
- Exercise concurrent confirmation, cancellation and reschedule requests against a disposable database.
- Verify expiry and cleanup behavior under retries and provider response races.
- Verify every public wrapper's EXECUTE grants and all private SECURITY DEFINER functions' actor/account checks.
- Verify Marketplace payment/refund outcomes do not accidentally resurrect, cancel or complete appointments outside their explicit lifecycle contract.
- Keep these independent-provider routes and lifecycle code out of the integration release until the integration branch carries the corresponding API/UI and browser acceptance.

## 6. Cross-subsystem state invariants to preserve

| Subsystem | Required invariant |
|---|---|
| Booking | A booking belongs to one salon/branch or one independent provider account/profile; caller identity cannot choose another tenant. |
| Idempotency | Repeating the same key and payload returns the same result; reusing a key with a different payload is rejected. |
| Availability | Active appointment and slot-hold intervals, including buffers, cannot overlap for the same staff/professional. |
| Payment hold | Pending unpaid Salon bookings expire according to policy; deposit/payment or explicit waiver is required before confirmation where policy requires it. |
| Completion | Salon service completion requires the in-service state and full payment; a status API cannot bypass this gate. |
| Cancellation | Cancellation records actor/source/reason and follows customer/provider policy; pending reschedule holds are released atomically. |
| Reschedule | New interval is future, available, duration-preserving and transactionally recorded; confirmed Marketplace changes require provider response. |
| Notifications | Core database events are transactional; external provider/calendar delivery must use durable retry/outbox semantics or expose a clear repair path. |
| Refunds | Refund status must not silently rewrite appointment status; any appointment consequence must be an explicit policy transition with audit evidence. |
| Inventory | No inventory reservation/consumption may be inferred from a booking status alone until inventory write workflows and role permissions are approved. |

## 7. Live migration lineage

The live ledger contains the main Salon branch-scoped status, payment-hold, cancellation-follow-up, safe-rescheduling and reason-recording migrations. It also contains the independent booking and cancellation/rescheduling lifecycle migrations listed above.

This confirms that the live database has newer booking controls than the integration branch's legacy API callsites. It does not authorize replaying any migration. Before proposing a forward migration, compare exact live function definitions, signatures, grants, triggers and constraints with the recovered source.

## 8. Required integration sequence

1. Replace legacy `book_appointment` with the salon/branch-aware booking contract and payload-integrity checks.
2. Replace legacy `set_appointment_status` with the salon-scoped status RPC and reason-bearing cancellation route.
3. Port reschedule/reactivation routes only after validating live signatures and permission contracts; add idempotency to Salon rescheduling.
4. Reconcile independent Marketplace booking routes and UI into the separate Marketplace app without weakening shared-database tenant boundaries.
5. Add cross-subsystem acceptance cases for payment holds, paid completion, cancellation/refund, notifications, walk-in queue synchronization and inventory boundaries.
6. Run unit/contract tests, rollback-only SQL concurrency tests on a disposable database, then authenticated browser acceptance. None of these execution gates is claimed as completed by this report.

## Verification status

| Check | Result |
|---|---|
| Cross-branch booking/status/reschedule source comparison | Source reviewed |
| Live appointment/hold tables, constraints and triggers | Read-only inspected |
| Live Salon booking/status/reschedule/reactivation definitions | Read-only inspected |
| Live independent booking/cancellation/reschedule definitions | Read-only inspected |
| Live booking-related migration ledger | Read-only inspected |
| Appointment records modified | No |
| Live DB writes/migrations | Not performed |
| Vitest / typecheck / build / SQL concurrency acceptance | Not run |
| Authenticated browser acceptance | Not run |
| Production deployment or merge to main | Not performed |

**Decision:** the live schema has stronger booking lifecycle controls than the integration API currently invokes. Treat the legacy Salon booking and status callsites as P1 reconciliation blockers; preserve the independent Marketplace lifecycle controls and complete the missing integration/API/browser acceptance before release.
