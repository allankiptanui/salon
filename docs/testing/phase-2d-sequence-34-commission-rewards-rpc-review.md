# Phase 2D Sequence 34 — commissions, payout and rewards writer review

**Scope:** Commission attribution, adjustments, payout and related route-level reward/tip operations.

## Findings

- Commission attribution locks the appointment, checks active manager/admin/owner membership, checks manager branch assignment, validates service/stylist eligibility and prevents gross attribution above the appointment's gross price. Unique `(appointment_id,service_id,staff_id)` supports deterministic upsert.
- Commission adjustments lock the ledger, validate manager/admin/owner role and manager branch assignment, constrain reversal totals to accrued commission and append an audit event. A unique salon/idempotency key prevents duplicate adjustment rows.
- **Confirmed idempotency weakness:** `record_staff_commission_adjustment_for_salon` returns the existing adjustment whenever the salon/idempotency key already exists, without comparing ledger ID, amount, adjustment type or reason. Reusing a key with a different payload silently returns the prior adjustment instead of raising an idempotency conflict.
- Commission payout is admin/owner-only, locks the ledger or adjustment, requires approved state, writes the payout and (for cash) a cash drawer entry, marks the source paid and appends audit/notification records. Unique indexes prevent more than one payout per ledger or adjustment and prevent duplicate salon/idempotency keys.
- Payout replay compares target ledger/adjustment IDs, but does not compare payout method or reference. A repeated key with the same target but changed method/reference returns the original payout. The separate unique-target lookup also returns an existing payout without verifying all request fields; this prevents a second payout but should return a documented already-paid result rather than imply the new payload was accepted.
- Commission payouts and recoveries are financial obligations, not feature entitlements. The workforce route includes commission/tip actions; these must remain accessible to resolve earned compensation.

## Remediation — Phase 2D Sequence 39

The adjustment and payout idempotency findings were remediated in Sequence 39:

- Adjustment retries now compare ledger ID, amount, adjustment type and trimmed reason before returning an existing row. Reuse of a key with changed payload raises `idempotency_key_conflict`.
- Payout retries now compare ledger/adjustment target, method and trimmed reference. A changed payload raises `payout_idempotency_conflict`.
- Existing payout-target lookup is constrained to the salon. A target already paid under another key raises `payout_already_recorded` rather than returning an unrelated/ambiguous payout ID.
- Advisory transaction locks serialize same-salon idempotency keys; source rows are locked before checking payout state.
- Existing unique indexes remain intact. Cash drawer, audit and notification writes remain in the same database transaction as payout state changes.
- Both RPCs retain `SECURITY DEFINER`, use an empty search path, and grant execution only to `service_role`.
- Route handlers map the new conflict states to HTTP 409; source-contract regression tests cover replay equality, changed payload conflicts, target scoping, row locks and side-effect preservation.

No commission rows, payouts, drawer entries or notifications were created or changed during remediation. Authenticated live concurrency tests were not run because isolated test identities are unavailable.

**Outcome:** The previously identified commission adjustment and payout idempotency defects are addressed in the database writer and route error contract; CI verification is pending.
