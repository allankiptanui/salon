# Phase 2D Sequence 61 — database trigger and financial writer integrity

**Branch:** `feature/independent-marketplace-booking`  
**Supabase project:** Lilland Salon (`tqcrorcnawcdlvscztfr`)

## Trigger inventory

Live catalog inventory:

- 91 non-internal triggers on public tables.
- 11 non-internal triggers on Storage tables.
- 50 SECURITY DEFINER trigger-function attachments in public and 3 in Storage.
- Every SECURITY DEFINER trigger function in this inventory has an explicit `search_path`.
- No SECURITY DEFINER trigger function in this inventory is directly executable by `anon` or `authenticated`.
- Existing Storage buckets remain: private `professional-portfolio`, private `professional-verification`, and public `salon-media`.

Reviewed trigger families include appointment consent, commission and loyalty accrual, booking readiness and busy-window protection, queue synchronization, independent booking notification outbox, independent payment-intent/transaction/refund/webhook/settlement guards and ledger events, provider/profile/service/location ownership, verification-document parent consistency, moderation events, workforce break/overtime/clock integrity, subscription immutability and invoice/payment/plan guards, and Storage lifecycle protection.

The active cron inventory remains the two workforce jobs only. No billing, subscription enforcement, reminder or notification-dispatch cron job is active.

## Finding

`private.guard_independent_payment_refund()` checked the total of requested, processing and succeeded refunds against the captured payment amount but did not lock the parent payment. There is no unique payment-level refund index that serializes this aggregate. Concurrent refund inserts could therefore read the same prior reserved total and both pass the remaining-amount check.

Refund status changes also need to serialize with new refund inserts: transitioning a refund to cancelled/failed changes the reserved amount.

## Remediation applied

Applied migration `independent_refund_parent_payment_serialization_v1` (version `20261220124448`).

- On refund INSERT, lock the matching `independent_appointment_payments` row `FOR UPDATE` before checking payment scope and summing reserved refunds.
- On refund UPDATE, lock the same parent payment row `FOR UPDATE` before allowing the existing immutable snapshot and legal status-transition checks.
- This makes inserts and reservation-releasing status changes serialize on the same payment row.
- Preserved the trigger function's SECURITY DEFINER status, controlled search path, existing trigger attachment and owner-only function ACL.
- No refund, payment or settlement records were changed.

Added source-contract tests for both insert/update parent locks and the preserved trigger security context.

## Verification

- Migration history confirms version `20261220124448`.
- Live function definition contains parent payment `FOR UPDATE` in both INSERT and UPDATE branches.
- SECURITY DEFINER and configured search path are unchanged.
- Function ACL remains owner-only; anon, authenticated and service_role EXECUTE are false.
- No concurrent refund test was run because the live project has no isolated test database or disposable payment fixtures.
- CI runs #3618 and #3619 passed dependency audit, type check, lint, unit tests, production build and anonymous/mock browser acceptance.

## Remaining limits

The trigger inventory is catalog-complete for current public and Storage trigger attachments, but not every indirect function call, external worker or deployed PostgREST schema exposure has been exhaustively proven. Authenticated role, tenant isolation and concurrent refund acceptance still require isolated identities/database.

**Result:** Refund reservation checks are serialized at the payment-row boundary. No production payment or refund activity was initiated.
