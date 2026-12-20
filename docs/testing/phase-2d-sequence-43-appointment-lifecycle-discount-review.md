# Phase 2D Sequence 43 — appointment lifecycle, discount and replacement writer review

**Branch:** `feature/independent-marketplace-booking`  
**Supabase project:** Lilland Salon (`tqcrorcnawcdlvscztfr`)

## Scope reviewed

Reviewed live definitions, EXECUTE grants, route callers and related uniqueness/locking controls for:

- `book_appointment_with_policy_consent_for_salon`
- `apply_appointment_discount_for_salon`
- `manager_waive_appointment_deposit_for_salon`
- `manager_reactivate_appointment_for_salon`
- `request_appointment_replacement_for_salon`
- `propose_appointment_replacement_for_salon`
- `decide_appointment_replacement_for_salon`
- `respond_appointment_replacement_for_salon`
- `accept_walkin_booking_invite`
- `book_walkin_appointment_from_queue`

All ten routines are SECURITY DEFINER and service-role-only EXECUTE in the live catalogue.

## Finding and remediation

### Appointment discount idempotency

The existing discount writer locked the appointment and used a unique salon/idempotency-key index. Its replay check compared appointment and rule, but omitted the reason. It also lacked a transaction advisory lock for the salon/key, so two concurrent requests using the same key against different appointments could race into the unique index instead of receiving a deterministic payload conflict.

Applied `appointment_discount_idempotency_payload_v1`:

- Adds a transaction-scoped advisory lock keyed by salon and idempotency key before the existing discount lookup.
- Exact replay requires the same appointment, rule and trimmed reason.
- Reuse of a key with changed details raises `idempotency_key_conflict`.
- Keeps the existing appointment row lock, branch authorization, discount rule validation, payment guard, appointment price update, and audit write.
- Preserves the existing unique indexes; no table or index changes were made.
- Uses an empty `search_path`; the function remains SECURITY DEFINER and service-role-only.

Added `tests/appointment-discount-idempotency.test.ts` for lock ordering, full replay payload equality, conflict mapping and financial side-effect preservation.

## Other lifecycle findings

- **Policy consent booking:** requires an active salon-customer link, current published booking and cancellation policy versions, exact required policy acceptance, and an available published marketing policy when marketing consent is true. Consent records are unique per appointment/type; `ON CONFLICT DO NOTHING` preserves original consent evidence rather than overwriting it on replay.
- **Deposit waiver:** validates active owner/admin/manager membership, manager branch assignment, appointment state, unpaid deposit, waiver feature setting, reason and allowed waiver policy. It sets payment status to `deposit_paid`, clears the payment hold and writes workflow, notification and audit records. A repeat waiver is rejected by the payment-status guard.
- **Appointment reactivation:** locks the cancelled appointment, validates role/branch, requires a future slot and reason, rechecks stylist activity and appointment overlap, then records workflow, notification and audit evidence. A second replay fails because the appointment is no longer cancelled.
- **Replacement request:** locks the appointment, requires the current assigned stylist, validates future appointment eligibility and prevents another open replacement request.
- **Replacement proposal:** locks request and appointment, validates manager/receptionist branch scope, candidate qualification and slot availability. The decision RPC rechecks customer consent, appointment state, proposed stylist qualification and slot overlap before changing the appointment's stylist.
- **Replacement decision:** manager/admin scope and manager branch assignment are checked; customer acceptance is required before approval.
- **Replacement response:** locks request and appointment and requires the authenticated customer to own the appointment before recording accept/decline.
- **Walk-in invite acceptance:** locks invite, queue entry and slot hold; validates expiry, customer profile and staff/customer separation; then converts the queue entry, claims the hold and consumes the invite in one transaction.
- **Walk-in appointment conversion:** locks the queue entry and exact hold, verifies offered state, service and slot availability, uses a deterministic entry-derived appointment idempotency key, and updates the queue entry and audit records transactionally.

No additional confirmed authority bypass was found in this targeted sample. The service-role-only caller contract remains essential.

## Live verification

- The discount RPC remains SECURITY DEFINER, has an empty search path, denies EXECUTE to anon/authenticated and grants EXECUTE to service_role only.
- SQL smoke check confirmed the updated discount RPC compiles and rejects invalid input.
- No appointment, discount, waiver, replacement request, queue entry, payment or notification rows were created or changed by the audit/smoke check.
- No M-Pesa activation, external message, cron change, deployment or merge occurred.

## Acceptance limits

- CI run #3472 passed dependency audit, type check, lint, unit tests, production build and anonymous/mock browser acceptance.
- Authenticated concurrent same-key discount tests and replacement/waiver role/branch acceptance remain unexecuted because dedicated isolated test identities are unavailable.
- Broader function-body, trigger, worker, Storage and direct-table writer review remains open.
- Subscription enforcement remains disabled; all feature classifications remain unclassified and the readiness gate remains blocked.

**Result:** Discount idempotency was hardened; the other targeted lifecycle and replacement writers retain their expected row locks, branch checks, consent checks and transactional audit controls. CI passed.
