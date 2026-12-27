# Payment and checkout cross-branch reconciliation

**Target branch:** `integration/full-reconciliation`  
**Reviewed source:** `integration/full-reconciliation`, `feature/independent-marketplace-booking`, `phase-3-notifications-hardening`, `security/platform-capability-remediation`  
**Live database:** `lilland-salon` (`tqcrorcnawcdlvscztfr`)  
**Audit date:** 2026-12-27  
**Audit type:** read-only source and live catalog/ledger inspection. No payment requests, refunds, migrations, or live data changes were performed.

## Executive decision

The payment ledger foundation and core Salon payment RPCs exist in the live database. The independent Marketplace payment ledger is also present and has its later refund-serialization migration recorded. However, the integration branch is not safe to treat as payment-release-ready.

**P1 release blocker:** the integration branch's legacy `/api/v1/payments/mpesa/stk-push` route directly calls Daraja and has no `MPESA_ENABLED` guard. The integration branch does not contain `lib/salon/payment-availability.ts` or the newer appointment-scoped guarded route found on the Marketplace/security donor branches. If this route is deployed with valid Daraja credentials, an authenticated customer can reach STK initiation. This conflicts with the explicit requirement to keep M-Pesa/Daraja disabled until acceptance and separate approval.

Do not deploy this branch or enable provider credentials while this route remains reachable. The production deployment itself remains separately approval-gated.

## Findings

### P1 — integration M-Pesa initiation route bypasses the required disabled gate

Integration source:
- `app/api/v1/payments/mpesa/stk-push/route.ts`, blob `c32b3874db7a6a324bc20288cfa35ff19ca1f7e3`.
- It authenticates with `guard('appointment:book')`, checks the appointment belongs to the user, creates a payment through `create_mpesa_payment_for_salon`, then calls `initiateStkPush`.
- It does not import or check `MPESA_ENABLED`.
- Integration branch has no `lib/salon/payment-availability.ts` and no newer `app/api/v1/salon/appointments/[id]/payments/mpesa/route.ts`.

Marketplace/security donor source:
- `lib/salon/payment-availability.ts` explicitly exports `MPESA_ENABLED = false`.
- The appointment-scoped route checks the flag and returns HTTP 503 before creating a payment or calling Daraja.
- It also requires a caller-supplied idempotency key, verifies appointment branch scope, validates the configured deposit percentage, and treats a prior ambiguous initiation as requiring reconciliation rather than blindly sending another STK request.

**Required remediation:** port the guarded appointment-scoped flow or add an equivalent hard server-side gate to the integration route before any database payment creation or provider call. Keep the feature disabled. Add a negative test proving no payment row or Daraja call occurs when disabled. Do not turn the flag on as part of reconciliation.

### P1 — integration callback route does not use the hardened callback-token and duplicate-payload path

Integration source:
- `app/api/v1/payments/mpesa/callback/route.ts`, blob `620d8c47fc7c07b15759d05e3f94c227e1bef42c`.
- Compares the callback token with ordinary string equality.
- Parses JSON without a bounded body-size check.
- Calls legacy `store_mpesa_callback_for_later`, whose return type is void, then invokes replay regardless of whether a duplicate callback payload differs from the original.

Marketplace/security donor source:
- `app/api/v1/payments/mpesa/callback/route.ts`, blob `123c1ec6887d290910d9b7e7f06da44fe7636d9e`.
- Requires a callback token of at least 32 characters and uses constant-time comparison.
- Enforces a 32 KiB body limit, parses raw JSON and validates the STK callback shape.
- Calls `process_mpesa_callback`; if the payment reference is not committed yet, stores the early callback through `store_mpesa_callback_for_later_v2`.
- The v2 inbox function preserves the first payload, locks the inbox row and returns false on a mismatched duplicate. The route does not replay a mismatched payload.

**Live reconciliation:** the database has `mpesa_callback_inbox`, `store_mpesa_callback_for_later_v2(text,text,jsonb)`, and the later migration `20261220120600_mpesa_callback_inbox_payload_integrity_v1`. The v2 function is executable only by postgres/service_role. The live `process_mpesa_callback`, v2 store, replay, and payment-creation RPCs inspected also have EXECUTE grants only to postgres/service_role; no PUBLIC/anon/authenticated execute grant was returned.

**Required remediation:** port the hardened callback route and parser. Do not keep the legacy void wrapper as the application callback path. Add route tests for short/missing token, oversized/malformed body, duplicate identical payload, mismatched duplicate payload, early callback replay, and RPC failure.

### P1 — live callback processor turns successful-but-mismatched metadata into a failed payment

The live `public.process_mpesa_callback` definition checks that a successful callback's amount, phone and receipt match the payment. On mismatch, it sets the payment status to `failed` and records a generic mismatch description.

This prevents the payment from being marked paid, but it conflates a provider metadata mismatch with a genuine failed payment. A mismatch is a reconciliation/security exception and should be quarantined for operator review without silently finalizing the payment as failed. The callback inbox should retain the first payload and the payment should remain in a non-final reconciliation state until reviewed.

**Required remediation:** design a forward-only, reviewed transition that records a mismatch/quarantine outcome, preserves immutable callback evidence and prevents booking confirmation. Add tests for wrong amount, phone, receipt, checkout reference and merchant reference. Do not edit the live function during this audit.

### P1 — no full transactional payment acceptance has been demonstrated

The source branch contains:
- Salon payment creation and callback processing RPCs.
- Cash and balance-payment RPCs.
- Branch cash drawer integration.
- Receptionist refund request versus manager/admin refund execution separation.
- Independent provider-agnostic payment intents, payment transactions, refund records, settlement rows and webhook inbox.
- Independent refund parent-payment locking, refund-reservation accounting and immutable refund snapshots.

The live database confirms these Salon and independent ledger tables exist, have RLS enabled, and the inspected privileged payment/refund RPCs are restricted to postgres/service_role. It also confirms the independent refund-serialization migration is in the live ledger.

However, the SQL acceptance script in the donor branch is rollback-only and uses synthetic test-gateway rows; it is not proof of an actual provider integration, browser acceptance or real settlement. No test suite or end-to-end payment flow was executed during this reconciliation.

### P2 — payment migration lineage is incomplete even though the live schema is populated

The live ledger contains later payment migrations:
- `20261218194247_independent_appointment_payment_ledger_foundation_v1`
- `20261218194310_independent_payment_intent_transaction_status_sync_v1`
- `20261220114138_qr_checkin_and_balance_payment_boundary_v1`
- `20261220114722_guest_booking_mpesa_replay_payload_v1`
- `20261220120600_mpesa_callback_inbox_payload_integrity_v1`
- `20261220124448_independent_refund_parent_payment_serialization_v1`

The original `0012_mpesa_deposits.sql`, `0013_payment_operations.sql`, and `0014_phase2_payment_hardening.sql` names were not present in the inspected live ledger. Yet the live schema contains `salon_payments`, `mpesa_callback_inbox`, and their payment RPCs. The ledger therefore does not establish the exact source lineage of all live Salon payment objects.

**Required remediation:** recover the exact migrations/PR source that created the live Salon payment foundation and compare definitions with the current catalog. Do not replay `0012`–`0014` or infer that the objects are missing from the database.

## Positive controls confirmed

- Payment creation locks the appointment and validates customer/salon ownership, payable status, deposit percentage, phone format, idempotency key and an existing in-flight payment.
- Successful callback processing matches checkout and merchant references and validates amount, phone and receipt before setting an appointment paid/deposit-paid.
- Callback inbox v2 preserves the first payload and flags a mismatched duplicate.
- Privileged Salon payment RPCs inspected are not executable by anon/authenticated/PUBLIC.
- Salon payment, callback inbox, cash refund request and independent payment/refund/inbox tables have RLS enabled.
- The Marketplace donor route uses a stable idempotency key supplied by the client; integration's legacy route generates a fresh random UUID per request, so retries are not naturally replay-safe at the API boundary.
- Receptionists request refunds rather than executing them; cash refunds are directed through the original branch cash drawer.
- Independent refund trigger serializes on the parent payment and prevents concurrent over-refund reservations.

## Required integration sequence

1. Block the integration STK route behind the disabled feature gate before any payment record is created or Daraja call is possible.
2. Port the constant-time, bounded-body, schema-validated callback handler and v2 inbox semantics.
3. Correct callback metadata mismatch handling through a reviewed forward-only migration; quarantine rather than silently mark failed.
4. Recover the source lineage for the original Salon payment migrations; reconcile exact live function/table definitions before any migration proposal.
5. Preserve branch-scoped cash/balance/refund permissions and independent Marketplace refund serialization.
6. Run rollback-only database acceptance on a disposable Supabase project, then authenticated browser acceptance with provider sandbox only.
7. Keep M-Pesa disabled until the separate payment acceptance and activation approval is explicitly granted.

## Verification status

| Check | Result |
|---|---|
| Cross-branch payment route comparison | Source reviewed |
| Live migration ledger and payment object catalog | Read-only inspected |
| Live privileged RPC ACLs | Read-only inspected |
| RLS enabled on selected payment/refund tables | Confirmed |
| Payment provider calls | Not performed |
| Live DB writes/migrations | Not performed |
| SQL acceptance / Vitest / typecheck / build | Not run |
| Authenticated browser acceptance | Not run |
| Production deployment | Not performed |

**Decision:** payment infrastructure exists, but integration is not release-ready. The M-Pesa initiation gate and hardened callback route are mandatory before this branch can be considered safe for any deployment. No live payment settings or provider credentials should be activated during reconciliation.
