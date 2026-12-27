# Payment and M-Pesa release-boundary review

**Status:** Static source review; no payment provider calls, database tests, or live payment changes executed  
**Source branch:** `security/platform-capability-remediation`

## M-Pesa initiation gate

The current Salon M-Pesa initiation route imports `MPESA_ENABLED` from `lib/salon/payment-availability.ts` and returns HTTP 503 before any rate-limit, database payment creation, or Daraja STK request when the flag is false. The current flag is explicitly `false`, and the user-facing response states that no payment was initiated. This is consistent with the current release constraint.

The reviewed route also:
- requires a signed-in customer session;
- limits deposit initiation to the customer who made the booking;
- validates appointment UUID and idempotency key;
- normalizes Kenyan phone numbers;
- scopes appointment lookup to the authenticated customer's salon and appointment;
- delegates payment creation to a database RPC;
- persists Daraja request identifiers before returning pending status;
- avoids exposing provider response payloads in error logs.

The M-Pesa callback route is still available to receive and process callbacks. It requires a configured callback token of at least 32 characters, compares it in constant time, enforces a 32 KiB request limit, parses the callback shape, and delegates state changes to database RPCs. It stores early callbacks for replay and preserves the first payload when duplicate callback identifiers arrive with mismatched payloads. Keeping callback processing available while initiation is disabled can be appropriate for reconciliation of already in-flight transactions; the release runbook must explicitly decide whether any historical/in-flight Daraja transactions exist before disabling callback processing.

## Integration-branch divergence — 2026-12-27

The guarded route described above is present on the security/Marketplace donor branches, but **it is not present on `integration/full-reconciliation`**. The integration branch still has a legacy `/api/v1/payments/mpesa/stk-push` route that calls Daraja directly and does not check `MPESA_ENABLED`. The integration branch also lacks the `lib/salon/payment-availability.ts` feature gate. This is a P1 release blocker; see [PAYMENT_CHECKOUT_RECONCILIATION.md](./PAYMENT_CHECKOUT_RECONCILIATION.md).

Therefore, the release-boundary review in the earlier sections must not be interpreted as confirmation that the current integration branch keeps initiation disabled. Do not deploy that branch with Daraja credentials until the gate is ported and a negative test proves that no payment row or provider request can be created while disabled.

## Refund separation

The reviewed Salon refund route distinguishes receptionist requests from execution:
- receptionists create an approval request and do not execute the refund or initiate an external provider refund;
- managers/admins are branch-scoped and call the database refund-recording RPC;
- cash refunds are routed through the original branch cash drawer;
- manager refund-limit failures become admin approval requests.

The independent Marketplace refund serialization trigger locks the parent payment row, verifies payment/appointment/provider/customer/currency scope, calculates outstanding reserved refunds, prevents over-refunding, preserves immutable refund snapshots, and restricts status transitions.

## Release disposition

- **Keep M-Pesa/Daraja initiation disabled.** Do not enable the flag as part of branch reconciliation.
- Do not interpret the existence of Daraja credentials or callback code as acceptance approval.
- Before enabling initiation, run the dedicated end-to-end acceptance suite for duplicate callbacks, early callback replay, payload mismatch, wrong amount/phone/reference, payment/appointment scope mismatch, timeout/retry, and refund/reversal reconciliation.
- Preserve the receptionist-request versus manager/admin execution separation.
- Confirm whether any in-flight historical transactions need callback processing before changing callback availability.

No external payment was initiated, no refund was executed, and no database migration was applied during this review.
