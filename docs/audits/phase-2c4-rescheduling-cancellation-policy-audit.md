# Phase 2C-4 — Rescheduling and cancellation-policy audit

**Date:** 2026-12-19  
**Repository:** `allankiptanui/salon`  
**Branch:** `feature/independent-marketplace-booking`  
**Scope:** Read-only audit of independent-marketplace cancellation and rescheduling.  
**Database:** Existing Lilland Salon Supabase project.

## Executive finding

The independent marketplace already supports customer cancellation of pending and confirmed appointments, but the configured cancellation-notice policy is not enforced by the cancellation RPC. The customer UI exposes cancellation for both statuses without explaining a cutoff or the consequences of late cancellation.

The policy table includes a reschedule-notice field, but no independent-marketplace reschedule RPC or customer/provider reschedule workflow was found. Existing salon appointment rescheduling functions operate on the separate `appointments` model and must not be reused for `independent_appointments`.

**Implementation is blocked on explicit policy decisions.** No database, application, migration, branch, merge, or deployment changes were made by this audit.

## 1. Live schema and policy state

Read-only inspection of the live database confirmed:

- `public.independent_appointments` stores the appointment interval, busy interval, before/after buffer snapshots, current status, cancellation reason, service start/end timestamps, provider/customer/service references and delivery details.
- It does not currently store a reschedule counter, prior schedule snapshots, or a cancellation fee/refund amount.
- `public.professional_booking_policies` includes `cancellation_notice_hours`, `reschedule_notice_hours`, `customer_policy_note`, and related booking limits.
- The live policy table currently has no rows. The public booking-options/profile contract supplies fallback policy values; the UI must not imply a provider has configured a custom policy when the row is absent.
- Existing appointment event rows are immutable. An AFTER INSERT trigger on `independent_appointment_events` enqueues the existing booking notification outbox.

## 2. Cancellation findings

### Current customer UI

`components/independent-customer-bookings.tsx`:
- Shows the Cancel booking action for both `pending` and `confirmed` appointments.
- Uses a generic confirmation dialog.
- Sends a fixed reason, `Cancelled by customer`.
- Reports only that cancellation is no longer possible after service starts.

### Current live database behavior

The live `private.cancel_independent_booking(uuid,text)` function:
- Requires an active, non-suspended, non-deleted customer account.
- Locks the target appointment row with `FOR UPDATE`.
- Confirms the appointment belongs to the caller.
- Is idempotent for an already-cancelled booking when the caller's cancellation event exists.
- Allows cancellation while status is `pending` or `confirmed`.
- Rejects `in_service` and terminal statuses.
- Updates status and cancellation reason and appends `booking.customer_cancelled` in the same transaction.
- The event insert activates the existing notification-outbox trigger.

**Gap:** the function does not read `professional_booking_policies.cancellation_notice_hours` and does not enforce a time-based cancellation cutoff. The current customer component does not display the cancellation notice or distinguish early from late cancellation.

The earlier Phase 2C-0 audit statement that confirmed appointments were not customer-cancellable is obsolete. Migration `20261217124435_customer_self_service_cancellation_after_provider_acceptance_v1` explicitly changed the live function to allow customer cancellation of confirmed bookings until service begins.

## 3. Rescheduling findings

- No independent-provider/customer rescheduling route, component action, or RPC was found.
- `professional_booking_policies.reschedule_notice_hours` exists but has no independent reschedule workflow consuming it.
- Existing salon rescheduling migrations/functions target the salon `appointments` model, not `independent_appointments`.
- The independent appointment stores both service interval and busy interval. A correct reschedule must recompute both using the existing duration and buffer snapshots and the provider-local availability rules.
- The current GiST exclusion constraint and active slot-hold checks must remain authoritative. A reschedule must not create an overlap or leave the old slot occupied after a successful move.
- Event history and the existing notification outbox should be reused; do not create a second notification system.

A safe reschedule operation will require one atomic server-side transaction that locks the appointment, verifies customer/provider authority and status, applies the configured notice cutoff, recomputes the new service and busy intervals, revalidates availability and active holds, updates the appointment, appends an immutable event containing the old/new schedule context, and allows the existing event trigger to enqueue notifications. It must be idempotent under retries and reject stale/conflicting requests.

## 4. Required policy decisions before implementation

The following cannot safely be inferred from the schema:

1. **Customer cancellation cutoff:** Is self-service cancellation free until the configured notice cutoff (currently represented by `cancellation_notice_hours`), after which it is blocked, or should late cancellation become a provider-approval request?
2. **Reschedule permissions:** May customers reschedule pending and confirmed bookings, or only pending bookings? May providers reschedule confirmed bookings?
3. **Reschedule cutoff and limits:** Should the configured `reschedule_notice_hours` be enforced for all actors, and should customers have a maximum number of self-service reschedules per booking?
4. **Late cancellation / payment treatment:** When payment/deposit support is enabled later, should late cancellation create a reviewable fee/refund decision, or remain blocked pending direct provider contact? M-Pesa remains deferred; no payment mutation should be added in this phase without a separate approval.

## 5. Recommended safe default for discussion

A conservative default proposal (not implemented):

- Keep customer cancellation available for pending and confirmed appointments until the configured cancellation cutoff.
- After the cutoff, do not silently cancel; show a clear “contact the professional” path until a formal late-cancellation request workflow is approved.
- Allow customer rescheduling only before the configured reschedule cutoff and only while the booking is pending or confirmed.
- Require provider acceptance for a customer-requested move of a confirmed appointment; keep the existing confirmed booking intact until the replacement slot is atomically accepted.
- Allow provider-initiated rescheduling only with a required reason and customer notification.
- Start with one customer self-service reschedule per booking; make the limit configurable only if product requirements justify it.
- Do not calculate or collect cancellation fees or refunds in this phase.

These are proposals only. The implementation must follow the user's approved policy, not this default.

## 6. Acceptance gates

- Customer cancellation UI text, public policy note and database enforcement agree on the actual cutoff.
- Pending and confirmed cancellation behavior is tested before, at and after the cutoff.
- Duplicate cancellation requests remain idempotent and create only one cancellation event.
- Customer and provider reschedule authorization is enforced in the database, not only the UI.
- Rescheduling revalidates provider timezone, weekly rules, exceptions, time off, existing appointments, active holds and buffer windows.
- A successful reschedule changes the old and new interval atomically and preserves quantity/slot conservation.
- Conflicting or stale requests leave the original booking unchanged.
- Old/new schedule details are recorded in immutable event history and notifications are enqueued exactly once.
- Cross-customer, cross-provider-account and read-only provider access are denied.
- Automated CI passes; authenticated acceptance remains outstanding until isolated customer/provider test identities are available.

## Change controls

This was a read-only audit. No migration, SQL write, live data mutation, application implementation, branch creation, merge, or deployment was performed.
