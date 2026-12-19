# Phase 2C-4 — Cancellation and rescheduling acceptance

## Implemented

- Customer cancellation now enforces the professional's `cancellation_notice_hours`; absent policy rows use the existing 24-hour fallback.
- Customer self-service rescheduling is limited to one attempt per booking and enforces `reschedule_notice_hours` (24-hour fallback).
- Pending bookings can move directly after an available slot is atomically held and the appointment interval is updated.
- Confirmed customer bookings remain unchanged while a proposed replacement slot is reserved for 24 hours and awaits provider approval.
- Provider approval rechecks the appointment state and slot availability before changing the confirmed booking. Declining releases the held replacement slot and preserves the original booking.
- Providers can directly move confirmed bookings with a required reason. The operation validates professional-local availability, appointment conflicts, holds and buffer windows.
- Reschedule lifecycle events use the existing immutable appointment-event history and notification outbox. Customer changes to pending bookings notify the provider inbox; UI wording says notifications are queued, not delivered.
- Customer booking read data includes the professional timezone, and customer booking/reschedule times are rendered in that timezone.
- Provider request decisions use a consistent appointment → slot-hold → request lock order to avoid a cancellation/approval deadlock.
- Pending proposals are released when the appointment leaves the confirmed state.
- The new request table has RLS enabled and no direct client table privileges; public read wrappers are SECURITY INVOKER and delegate to private SECURITY DEFINER functions that scope results to the customer's own requests or an authorized provider account.

## Live database

Applied to the existing Lilland Salon Supabase project:
- `20261219203551_independent_booking_cancellation_rescheduling_v1`
- `20261219203819_independent_customer_booking_professional_timezone_v1`
- `20261219203910_notify_provider_customer_pending_reschedule_v1`
- `20261219203929_independent_reschedule_request_lock_order_v1`
- `20261219204238_independent_reschedule_read_rpc_invoker_wrappers_v1` The migration creates one request table and the guarded RPCs; it does not create a second appointment or notification model.

Catalog checks verified:
- RLS enabled on the request table; direct anon/authenticated SELECT denied.
- Anonymous execution denied for mutation RPCs; authenticated execution granted.
- Customer cancellation cutoff is present in the database function.
- Customer reschedule cutoff, one-change guard and slot-hold reservation are present.
- Existing notification outbox trigger remains attached.

## Automated tests

- `tests/independent-booking-reschedule-contract.test.ts` covers policy gates, atomic slot handling, authorization, request approval and notification integration.
- `supabase/tests/independent_booking_cancellation_rescheduling_acceptance.sql` performs read-only catalog and privilege assertions.

## Acceptance limitations

The live project currently has no published independent professional profiles, and there are no isolated authenticated customer/provider test identities. Therefore positive end-to-end cancellation, request approval/decline, provider rescheduling, race-condition and notification delivery tests cannot be honestly claimed. Those require dedicated test identities and populated appointment fixtures. The notification outbox queues jobs; actual channel delivery remains dependent on the existing dispatcher and email/SMS/WhatsApp configuration.

No deployment or merge was performed.
