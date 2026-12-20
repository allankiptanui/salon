# Phase 2D Sequence 42 — guest booking and reserved M-Pesa payment writer review

**Branch:** `feature/independent-marketplace-booking`  
**Supabase project:** Lilland Salon (`tqcrorcnawcdlvscztfr`)

## Scope

Reviewed the live definitions and service-role callers for guest booking creation, guest policy consent, guest booking claim, guest hold expiry, M-Pesa payment creation, STK response recording and initiation failure handling. M-Pesa remains explicitly disabled.

## Guest booking findings and remediation

- `book_guest_appointment_for_salon_with_age` already serialized same-salon/idempotency-key requests with an advisory transaction lock and locked an existing appointment row before replay.
- It compared guest name, email, phone, branch, service, stylist, start timestamp, recipient age and recipient name, but omitted appointment notes.
- Applied migration `guest_booking_mpesa_replay_payload_v1` to add exact stored-notes equivalence to the replay check. A reused key with changed notes now raises `idempotency_key_conflict`.
- Existing guest hold expiry checks, claim-token rotation for an unclaimed pending booking, one-time claim constraints and notification/audit behavior remain intact.
- `book_guest_appointment_with_policy_consent_for_salon` validates the currently published booking and cancellation policies and optional marketing policy before delegating to the guest booking writer. Consent records remain unique per appointment/type and use `ON CONFLICT DO NOTHING`; this preserves the first recorded consent evidence on replay.
- `claim_guest_booking_for_customer` locks both the claim and appointment rows, requires an active customer profile and confirmed matching email, rejects expired/used claims, links the customer to the salon and marks the claim consumed transactionally.
- `expire_guest_booking_holds` cancels only expired pending unpaid guest appointments without an initiating/pending payment. Payment attempts remain protected from cleanup.

## M-Pesa replay hardening — feature remains OFF

- Confirmed `MPESA_ENABLED = false` in `lib/salon/payment-availability.ts`. The customer M-Pesa route returns HTTP 503 before loading payment policy, creating a payment, or calling Daraja; its message confirms no payment was initiated.
- The underlying service-role-only `create_mpesa_payment_for_salon` RPC had returned an existing same-key payment after checking only provider type and non-null phone, without checking that the submitted phone and computed amount matched.
- The migration now calculates the requested amount before replay and compares both stored `phone_number` and `amount` with the current request. Changed details raise `idempotency_key_conflict`.
- The RPC now uses an empty `search_path`; it remains SECURITY DEFINER and service-role-only.
- `record_mpesa_stk_request` only transitions an initiating payment to pending and replays a callback that arrived before the STK response was persisted. `fail_mpesa_payment` only changes an initiating payment to failed. Both remain service-role-only.
- No STK request, Daraja call, callback replay, M-Pesa payment row or external provider action was performed.

## Migration-version reconciliation

The Supabase migration history records these actual versions:

- `20261220112614_independent_notification_retry_authorization_v1`
- `20261220114138_qr_checkin_and_balance_payment_boundary_v1`
- `20261220114722_guest_booking_mpesa_replay_payload_v1`

The repository now contains exact-version mirror files for the first two applied migrations. Earlier mirror files with mismatched timestamps were converted to comment-only no-op compatibility stubs so they cannot reapply duplicate DDL. The Sequence 42 migration file uses the exact applied version. No local database or local Supabase CLI operation was used.

## Live verification

- Guest booking and M-Pesa creation functions remain SECURITY DEFINER and service-role-only.
- Guest booking retains `search_path=pg_catalog, public`; M-Pesa creation now has an empty `search_path`.
- SQL smoke checks confirmed both updated functions compile and reject invalid input through their expected guards.
- No guest appointment, claim token, payment row or external message was created.

## Acceptance limits

- Source-contract tests were added in `tests/guest-mpesa-idempotency.test.ts`; CI run #3469 passed dependency audit, type check, lint, unit tests, production build and anonymous/mock browser acceptance.
- Authenticated guest replay/claim and M-Pesa same-key conflict tests were not executed against production identities.
- M-Pesa remains reserved and disabled. Do not enable it without separate Daraja approval, callback verification, reconciliation acceptance and explicit owner authorization.
- No deployment, merge, cron activation, payment collection, customer messaging or subscription enforcement occurred.

**Result:** Guest booking replay now includes notes, and reserved M-Pesa replay validates phone and amount without activating the payment channel. CI passed. Remaining function-body audit and authenticated acceptance are still open.
