# Phase 2D Sequence 34 — commissions, payout and rewards writer review

**Scope:** Commission attribution, adjustments, payout and related route-level reward/tip operations.

## Findings

- Commission attribution locks the appointment, checks active manager/admin/owner membership, checks manager branch assignment, validates service/stylist eligibility and prevents gross attribution above the appointment's gross price. Unique `(appointment_id,service_id,staff_id)` supports deterministic upsert.
- Commission adjustments lock the ledger, validate manager/admin/owner role and manager branch assignment, constrain reversal totals to accrued commission and append an audit event. A unique salon/idempotency key prevents duplicate adjustment rows.
- **Confirmed idempotency weakness:** `record_staff_commission_adjustment_for_salon` returns the existing adjustment whenever the salon/idempotency key already exists, without comparing ledger ID, amount, adjustment type or reason. Reusing a key with a different payload silently returns the prior adjustment instead of raising an idempotency conflict.
- Commission payout is admin/owner-only, locks the ledger or adjustment, requires approved state, writes the payout and (for cash) a cash drawer entry, marks the source paid and appends audit/notification records. Unique indexes prevent more than one payout per ledger or adjustment and prevent duplicate salon/idempotency keys.
- Payout replay compares target ledger/adjustment IDs, but does not compare payout method or reference. A repeated key with the same target but changed method/reference returns the original payout. The separate unique-target lookup also returns an existing payout without verifying all request fields; this prevents a second payout but should return a documented already-paid result rather than imply the new payload was accepted.
- Commission payouts and recoveries are financial obligations, not feature entitlements. The workforce route includes commission/tip actions; these must remain accessible to resolve earned compensation.

## Required remediation before relying on idempotency

1. On adjustment replay, compare `commission_ledger_id`, `adjustment_amount`, `adjustment_type` and normalized reason; raise a stable `idempotency_key_conflict` when any differ.
2. On payout replay, compare target, method and normalized reference (and any other caller-controlled material field). For an already-paid target under a different key, return an explicit already-paid conflict/result.
3. Add tests for same-key same-payload replay, same-key changed-payload conflict, and concurrent duplicate payout. Do not remove existing unique indexes.

**Outcome:** Idempotency semantics need hardening before commission operations are used as a model for other financial writers. Audit only; no SQL/code/data changes.
