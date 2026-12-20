# Phase 2D Sequence 45 — appointment status, rescheduling and hold-expiry review

**Branch:** `feature/independent-marketplace-booking`  
**Supabase project:** Lilland Salon (`tqcrorcnawcdlvscztfr`)

## Scope reviewed

Reviewed live definitions, grants and route callers for:

- `set_appointment_status_for_salon`
- `set_appointment_status_with_reason_for_salon`
- `reschedule_appointment_for_salon`
- both overloads of `expire_unpaid_appointment_holds`
- `get_slots_for_salon`

## Findings

### Appointment status transitions

- Both status writers are SECURITY DEFINER and service-role-only.
- The primary writer validates the active profile, locks the appointment, derives customer/staff/manager/admin authority, and enforces a legal transition graph.
- Customers can only cancel their own pending/confirmed appointments and must meet the configured cancellation cutoff.
- Staff can only transition their own appointments. Manager branch assignments are checked in the RPC. Owner/admin transitions remain salon-scoped.
- Confirming an unpaid appointment requires a deposit unless a waiver is recorded. Marking no-show before the appointment starts is rejected. Completion requires prior in-service state, a service start timestamp and full payment.
- Cancellation workflow events, follow-up tasks, notifications and audit records are written transactionally.
- The reason-aware cancellation wrapper requires a reason for staff cancellations, calls the primary status writer and records the reason in appointment/workflow history.

### Rescheduling

- The API derives actor and salon from the authenticated session. The database writer locks the appointment and checks customer ownership/cancellation cutoff or manager branch assignment.
- It rejects invalid states, already-started services, expired unpaid holds, past start times and no-op reschedules.
- It asks the authoritative slot function to revalidate branch/service/stylist availability, then updates the appointment and writes workflow, notification and audit records.
- The appointment overlap constraint remains the final concurrency boundary if two reschedules race for the same stylist/time.
- The reschedule-slot preview route separately scopes customer ownership, manager branch and stylist identity before returning availability. The preview is not treated as authorization for the final write.

### Unpaid hold expiry

- The owner/admin overload delegates to the branch-aware writer.
- The branch-aware writer validates active profile and role; manager/receptionist callers must be assigned to the specified branch. Customer-triggered cleanup is restricted to an active customer and an active branch.
- Cleanup cancels only expired unpaid appointments with no initiating/pending payment attempt. Partial cash payments and customer/manager notifications are handled explicitly; audit is recorded.
- Pending payment attempts are protected from cleanup so a callback/reconciliation path is not stranded.

### Slot lookup

- `get_slots_for_salon` is read-only and service-role-only. It derives service duration, staff working hours/readiness, breaks, time off and overlapping appointments.
- The final booking/reschedule writer revalidates availability; a slot preview is never the sole concurrency control.

## Result

No new bypass or integrity defect requiring a live change was confirmed in this targeted review. The existing status, reschedule, hold-expiry and slot-availability controls are retained. No SQL or application code was changed in Sequence 45.

## Acceptance limits

- This was a read-only audit; CI was not run.
- Authenticated status-transition, cancellation cutoff, concurrent reschedule and payment-hold recovery tests remain outstanding because dedicated isolated identities are unavailable.
- Full SECURITY DEFINER overload/caller inventory and direct table/trigger/worker/Storage mapping remain open.
- Subscription enforcement remains disabled; M-Pesa remains disabled; no messages, payments, deployment or merge occurred.

**Result:** Sequence 45 completed as a targeted read-only writer review; no remediation was required.
