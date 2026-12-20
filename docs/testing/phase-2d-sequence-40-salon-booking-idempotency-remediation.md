# Phase 2D Sequence 40 — salon booking idempotency payload integrity

**Branch:** `feature/independent-marketplace-booking`  
**Supabase project:** Lilland Salon (`tqcrorcnawcdlvscztfr`)  
**Scope:** Fix the two critical salon booking replay defects identified in Sequence 31 without changing appointment uniqueness or existing booking workflows.

## Live migration applied

Applied `salon_booking_idempotency_payload_integrity_v1` to the existing Supabase project. The migration replaces four existing RPC definitions in place:

1. `book_appointment_for_salon`
2. `book_appointment_for_salon_with_age`
3. `book_walk_in_appointment_for_salon`
4. `book_walk_in_appointment_for_salon_with_age`

No new tables, indexes, or duplicate booking paths were introduced.

## Changes

### Standard customer booking

- Same-customer/idempotency-key calls are serialized with a transaction-scoped advisory lock.
- Existing booking replay now compares salon, branch, service, stylist, start timestamp and stored notes.
- A base booking replay conflicts if the existing row is an age-aware booking with recipient details, preventing cross-path reuse from bypassing age/name equivalence.
- The unique-index conflict recovery path performs the same full comparison before returning an existing appointment.

### Age-aware customer booking

- Revalidates the active salon-customer/profile relationship before returning a replay.
- Uses the same customer/key advisory lock as the base booking function.
- Compares salon, branch, service, stylist, start timestamp, stored notes, recipient age and normalized recipient name.
- An exact replay returns the existing appointment without rewriting its recipient or price snapshot. Changed payloads raise `idempotency_key_conflict`.

### Standard walk-in booking

- Same-customer/key calls use the same transaction-scoped advisory lock.
- Replay compares salon, branch, service, stylist, start timestamp and normalized stored walk-in notes.
- Base walk-in replay conflicts when the existing appointment contains age-aware recipient details.
- Conflict-recovery lookup repeats the same payload-equivalence checks.

### Age-aware walk-in booking

- Revalidates the actor's active salon role, active profile, manager/receptionist branch assignment, active branch and active salon-customer link before replay.
- Compares salon, branch, service, stylist, start timestamp, normalized walk-in notes, recipient age and normalized recipient name.
- Exact replay returns without changing the existing recipient or price snapshot.

The advisory lock key is scoped to customer and idempotency key, matching the existing unique constraint on `(customer_id,idempotency_key)`; cross-salon reuse of a key cannot return another salon's booking.

## Security and live verification

- All four functions remain `SECURITY DEFINER` with empty `search_path`.
- `anon` and `authenticated` EXECUTE remain revoked; `service_role` EXECUTE remains granted.
- Live SQL smoke checks invoked all four functions with invalid arguments and confirmed they compile and reject the invalid requests through their expected guards.
- The existing live appointment count remained 11 before and after the migration smoke checks.
- Existing unique indexes and booking constraints were not changed.

## Tests and documentation

- Added `tests/booking-idempotency.test.ts` to assert complete payload comparison, branch scope, recipient details, advisory locking, empty search paths and existing route conflict mapping.
- Updated Sequence 31's critical RPC review to mark the two booking findings remediated.
- No real customer booking was created or changed.

## Acceptance limits

- CI is pending for this sequence.
- Authenticated replay-equality, changed-payload rejection and concurrent booking tests were not executed against live customer data because dedicated isolated test identities/database are unavailable.
- The separate QR check-in concurrency and balance-payment branch-boundary findings from Sequence 31 remain outstanding.
- No deployment, merge, production cron activation, external messaging, M-Pesa activation or subscription enforcement occurred.

**Result:** The two Sequence 31 salon booking idempotency defects are remediated at the database writer boundary; CI run #3453 passed dependency audit, type checking, lint, unit tests, production build and anonymous/mock browser acceptance. Authenticated replay-equality, changed-payload and concurrency tests remain outstanding.
