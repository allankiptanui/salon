# Phase 2D Sequence 31 — critical workflow RPC body review

**Repository:** `allankiptanui/salon`  
**Branch:** `feature/independent-marketplace-booking`  
**Supabase project:** Lilland Salon (`tqcrorcnawcdlvscztfr`)  
**Mode:** read-only inspection of live function definitions and current branch route callers.

## Scope and verification

- Re-extracted the RPC names from the canonical 102-handler manifest: **87 distinct routine names, 90 exact signatures** including overloads.
- Live Postgres metadata matched all 87 names and 90 signatures.
- All 90 matched routines are `SECURITY DEFINER`; none grants EXECUTE to `anon`; 3 signatures grant EXECUTE to `authenticated`; all 90 grant EXECUTE to `service_role`.
- The three authenticated-callable routines are `create_independent_provider_account`, `submit_professional_application`, and `review_professional_application`. Their bodies derive actor identity from `auth.uid()` and apply explicit profile/provider/admin checks.
- Inspected the complete definitions for the critical workflow subset below, plus the exact current route callers. This does not claim all 90 function bodies have been fully reviewed.

## Critical workflow findings

### 1. Salon appointment booking — medium severity idempotency mismatch

`book_appointment_for_salon_with_age` checks an existing appointment by salon, customer and idempotency key, but only compares `recipient_age` before returning the existing appointment. It does not compare recipient name, service, stylist, start time or branch.

The delegated `book_appointment_for_salon` also returns an existing appointment for the same customer/key without payload comparison. The unique `appointments_idem` index prevents duplicate appointment rows, but it does not guarantee that a reused key represents the same request.

**Remediated in Sequence 40:** both the age-aware wrapper and its base booking writer now serialize same-customer/key requests and compare salon, branch, service, stylist, start time and notes; the age-aware wrapper additionally compares recipient age and name. Cross-path reuse (age-aware versus non-age-aware) conflicts instead of returning or mutating the existing appointment. The existing unique index is preserved.

### 2. Salon walk-in booking — medium severity idempotency mismatch

`book_walk_in_appointment_for_salon_with_age` compares age, recipient name, service, stylist and start time on replay, but omits `branch_id`. A repeated key with the same compared values but a different branch can return the earlier booking.

**Remediated in Sequence 40:** both walk-in writers now serialize same-customer/key requests and compare salon, branch, service, stylist, start time and normalized walk-in notes; the age-aware wrapper additionally compares recipient age and name. The existing unique index is preserved.

### 3. Public QR check-in — concurrent replay

**Remediated in Sequence 41:** `create_public_walkin_checkin` now takes a transaction-scoped advisory lock on the resolved branch and idempotency key before looking up an existing entry. The existing request fingerprint comparison then deterministically returns the original queue record for an identical retry or raises `idempotency_key_conflict` for changed details. The existing unique constraints and atomic counter upsert remain intact.

### 4. Waitlist offer acceptance — actor binding is at the route boundary

`accept_waitlist_offer_for_salon` is service-role-only. The current route uses `authed()`, requires the customer role, scopes the waitlist read to the authenticated customer's salon and user IDs, and passes those verified IDs to the RPC. The RPC independently checks an active salon-customer link, locks the waitlist row, validates offer state/expiry and delegates to the booking writer.

This is currently a trusted single-caller pattern, not an exposed authenticated RPC. Preserve that caller contract or add an internal actor-binding mechanism if the invocation model changes.

### 5. Independent marketplace booking — strong actor and concurrency controls observed

- `private.create_independent_booking_slot_hold` derives the customer from `auth.uid()`, checks an active customer profile, takes a per-professional advisory transaction lock, replays valid idempotency keys and revalidates published provider/service and computed slot availability.
- `private.confirm_independent_booking_v2` derives the customer from `auth.uid()`, locks the hold, takes the professional advisory lock, verifies hold ownership/expiry, revalidates provider/service/delivery mode/location/service area and checks overlap before inserting the appointment and event. Exclusion violations map to `slot_unavailable`.
- `private.cancel_independent_booking` derives the customer from `auth.uid()`, locks the appointment, checks ownership and active profile, applies the cancellation cutoff and appends the lifecycle event.

These are protected booking lifecycle operations. Future subscription checks must not block confirmation of a valid hold, customer cancellation rights or provider responses on existing bookings.

### 6. Professional onboarding and moderation — authority boundaries remain distinct

- `submit_professional_application` derives the actor from `auth.uid()`, requires confirmed email, locks the application/profile, verifies account linkage and active independent-provider owner membership, then derives readiness from active services, delivery modes, locations, service areas, availability and verification records.
- `review_professional_application` derives the reviewer from `auth.uid()`, checks `private.is_platform_admin()`, locks application/profile rows and appends a decision event.

Application submission is provider onboarding/compliance, not a paid entitlement. Application moderation is an operational platform-admin authority and must remain distinct from owner-only commercial catalogue publication and subscription enforcement.

### 7. Cash payments and balance settlement

- `record_cash_payment_for_salon` locks the appointment and drawer, checks branch access through `cash_actor_can_access_branch`, validates actual cash confirmation, checks idempotency payload equivalence and writes payment, drawer entry, appointment status, notification and audit records in one transaction.
- **Remediated in Sequence 41:** `record_salon_balance_payment` now independently requires an active owner/admin membership or an active branch-assignment row for the appointment branch. The assignment row is locked `FOR SHARE` for the duration of the payment transaction. The route-level branch check remains as defense in depth.

Refund, reconciliation, ledger repair and earned-commission obligations must remain available regardless of future subscription status.

### 8. M-Pesa callback integrity

`process_mpesa_callback` is service-role-only. The route validates a configured callback token with constant-time comparison, parses the callback, then calls the RPC. The function locks the payment row by checkout and merchant request IDs, checks amount, phone and receipt before marking success, updates the appointment and appends notifications/audit records. Terminal callbacks are treated as replay-safe.

M-Pesa initiation remains disabled/reserved. Do not gate callback receipt, inbox storage, replay or reconciliation: legacy pending payment attempts still require recovery.

## Search-path and grant notes

- The queried public-schema functions generally use `search_path=public`, while the reviewed private booking writers use restricted or empty search paths.
- Live schema privileges show `anon`, `authenticated` and `service_role` cannot CREATE in `public`; this reduces object-shadowing exposure for the current role model. It does not remove the value of empty search paths and fully qualified references for SECURITY DEFINER functions.
- Two functions in the queried set use deprecated `auth.role()` checks: `create_professional_application` and `claim_independent_notification_delivery_jobs`. Both are service-role-only in the observed grants. Track these for a separately tested hardening change; no broad replacement was made during this audit.

## Sequence 31 outcome

**Status:** The four targeted findings described in this report have been remediated across Sequences 38–41. The overall subscription enforcement readiness gate remains blocked by the separate authenticated acceptance, full writer review, and rollout/rollback prerequisites.

**Sequence 31 findings addressed:**
1. Age-aware salon booking full-payload idempotency — Sequence 40.
2. Age-aware walk-in branch and full-payload idempotency — Sequence 40.
3. Public QR check-in concurrent replay — Sequence 41.
4. Balance-payment branch authorization at the database boundary — Sequence 41.

**Still outstanding:** full function-body review for the remaining admin configuration, workforce attendance/break/overtime, cash drawer/reconciliation, refunds, commissions/payouts, notification claim/dispatch, queue offer lifecycle, appointment status/replacement and M-Pesa initiation/recovery functions; complete helper/trigger/worker caller linkage; authenticated owner AAL2 and non-owner acceptance.

Sequences 40 and 41 changed six existing function definitions and one route error mapping; no tables, rows, unique indexes, grants, RLS policies, triggers, Storage, cron, provider records, subscriptions, payments, feature classifications or enforcement settings were changed. Sequence 40 CI passed; Sequence 41 CI is pending. No merge, branch creation or deployment was performed.

## Next sequence

Sequence 32 should continue the exact-signature function-body review with salon workforce attendance, breaks, time-off, early-start and overtime. These are protected payroll/workforce records and must never be blocked by subscription enforcement.
