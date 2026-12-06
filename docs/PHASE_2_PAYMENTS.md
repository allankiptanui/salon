# Phase 2 — M-Pesa deposits, balance settlement and refunds

## Scope

Phase 2 implements the payment lifecycle for the initial Kenya deployment:

- Customers pay a configurable deposit (30% default) through Safaricom Daraja STK Push before the booking is confirmed.
- The remaining balance is collected at the salon and recorded by a manager/admin as cash, card or an M-Pesa receipt.
- Successful deposits and balance payments are stored in a tenant-scoped payment ledger.
- Managers/admins can review branch-level payment totals, daily receipts/refunds and export payment ledger records to CSV.
- A salon owner/admin can record a refund after it has been completed with Safaricom or the original payment provider.
- Callback delivery is durable: a callback received before its STK request IDs are saved is queued and replayed once those IDs are persisted.

Notifications by email, SMS and WhatsApp are Phase 3 and are deliberately not included in this payment release.

## Migration order

Apply only in a dedicated Supabase staging project, after verifying Phase 1:

1. \`0008_tenant_foundation.sql\`
2. \`0009_distributed_rate_limits.sql\`
3. \`0010_tenant_scoped_rpcs.sql\`
4. \`0011_tenant_admin_operations.sql\`
5. \`0012_mpesa_deposits.sql\`
6. \`0013_payment_operations.sql\`
7. \`0014_phase2_payment_hardening.sql\`

Before applying 0013 or 0014, run the read-only \`supabase/verification/phase_2_reconciliation_audit.sql\` in staging and compare its output with the existing schema. Preserve the existing \`salon_payments\` table and all ledger rows; never rerun 0012 against an existing payment table.

Take a verified backup before any production migration. Do not apply 0012, 0013 or 0014 to production until all Phase 1 and Phase 2 staging acceptance checks pass.

Run \`supabase/verification/phase_1_tenant_verification.sql\`, then the read-only reconciliation audit, then \`supabase/verification/phase_2_payment_verification.sql\` after migrations.

The second script checks payment tables, RLS, browser-role grants and service-role-only RPC permissions. These scripts do not replace transaction testing with Safaricom sandbox credentials.

## Customer payment flow

1. Customer selects a service, stylist, date and time.
2. The booking is created as pending, holds the selected slot for ten minutes, and appears in My appointments.
3. The customer enters a Kenyan mobile number and requests the configured deposit.
4. The server calculates the amount from the persisted appointment price. The browser cannot submit an amount, customer ID or salon ID.
5. Daraja sends an STK prompt to the phone.
6. The customer enters their M-Pesa PIN.
7. The callback is matched against the stored CheckoutRequestID and MerchantRequestID, amount, normalized phone and receipt number.
8. A valid successful callback marks the ledger payment succeeded, updates the appointment to \`deposit_paid\` and confirms a pending appointment.
9. The customer sees the payment state update in My appointments. The remaining balance is payable at the salon.

The customer payment screen polls the tenant-scoped payment-history endpoint while a payment is pending. An unpaid hold expires on the next availability, booking or payment request after ten minutes, provided there is no active STK attempt. The callback remains the authoritative source for a successful receipt.

## API

### Start a deposit

\`POST /api/v1/salon/appointments/:id/payments/mpesa\`

Headers: \`Idempotency-Key: <unique random value>\`

Body: \`{ "phone": "07XXXXXXXX" }\`

The authenticated customer must own the appointment. The amount is calculated in the database from the appointment price and \`MPESA_DEPOSIT_PERCENT\` (default 30).

### Read payment attempts

\`GET /api/v1/salon/appointments/:id/payments/mpesa\`

Customers see their own payment records. Salon managers/admins see records for appointments in their active salon. Staff are denied.

### Query a pending STK request

`POST /api/v1/salon/payments/:id/reconcile`

Manager/admin only. This calls Daraja STK Query for a pending M-Pesa ledger entry and returns the provider's current result. It is a read-only reconciliation check: it does not mark a payment successful or failed. The verified STK callback remains authoritative because STK Query does not provide the receipt/phone/amount metadata required by the payment callback RPC. The action is audit logged.

### Safaricom callback

\`POST /api/v1/payments/mpesa/callback?token=<MPESA_CALLBACK_TOKEN>\`

Daraja STK callbacks do not provide a cryptographic signature that this application can verify. The high-entropy callback token is an endpoint access control, not a provider signature. The callback is matched to the persisted provider IDs and payment metadata.

Migration 0013 adds a durable callback inbox for the narrow race where Safaricom calls back before the STK response IDs have been saved. The callback is stored and replayed by \`record_mpesa_stk_request\`.

### Record the in-salon balance

\`POST /api/v1/salon/appointments/:id/payments/balance\`

Manager/admin only. Requires an idempotency key and a method of \`cash\`, \`card\` or \`mpesa\`. For M-Pesa, the receipt number is mandatory. The database calculates the remaining balance from successful ledger entries and marks the appointment paid in full.

### Financial reporting and CSV export

`GET /api/v1/reports/payments?from=YYYY-MM-DD&to=YYYY-MM-DD`

Manager/admin only. Exports payment rows created in the selected Nairobi date range plus refunds recorded in that range, deduplicated by payment ID. The export is branch-scoped, formula-injection-safe, capped at 10,000 unique rows and audit logged. The Reports page displays gross receipts, refunds, net collected, pending payments and daily activity for the current month.

### Record a refund

\`POST /api/v1/salon/payments/:id/refund\`

Owner/admin only. Requires a reason and external refund reference. This endpoint records a refund that has already been completed with Safaricom or the original payment provider. It does **not** initiate a Safaricom reversal or send money. Do not mark a payment refunded before the external refund is confirmed.

## Security and accounting controls

- Payment records are scoped by salon, branch, appointment and customer.
- Payment ledger and callback inbox tables have RLS enabled and no anon/authenticated table grants.
- Payment RPCs are executable only by \`service_role\`; application routes perform session/role checks and pass the active salon ID.
- The client never chooses the deposit amount.
- Unique idempotency keys prevent duplicate deposit and balance ledger entries.
- Checkout IDs and M-Pesa receipt numbers have uniqueness constraints.
- Callback processing locks the payment row and ignores duplicate terminal callbacks.
- The Daraja OAuth access token is cached per server instance until shortly before expiry.
- Callback URLs and raw callback payloads must not be written to application logs.

## Build and dependency security

The Phase 2 branch pins Next.js 15.5.29, Zod 4.6.7, Sharp 0.35.6, PostCSS 8.5.23, Vitest 5.1.2 and Vite 8.4.1 (including an npm override for nested PostCSS). CI runs `npm audit --audit-level=high` across production and development dependencies, reports any remaining moderate advisories, and then runs type checking, lint, unit tests and a production build. System font stacks avoid build-time Google Fonts network fetches.

## Environment variables

Set these as server-only Vercel/Supabase deployment environment variables. Never commit real values or expose them through \`NEXT_PUBLIC_*\`.

- \`MPESA_ENVIRONMENT=sandbox\` (use \`production\` only after Safaricom approval and certification)
- \`MPESA_CONSUMER_KEY\`
- \`MPESA_CONSUMER_SECRET\`
- \`MPESA_SHORTCODE\`
- \`MPESA_PASSKEY\`
- \`MPESA_TRANSACTION_TYPE=CustomerPayBillOnline\` (use the transaction type configured for the shortcode)
- \`MPESA_CALLBACK_TOKEN\` (at least 32 random bytes)
- \`MPESA_DEPOSIT_PERCENT=30\`
- \`NEXT_PUBLIC_SITE_URL\` must be the public HTTPS origin reachable by Safaricom callbacks

A localhost URL cannot receive Safaricom callbacks. Use a deployed sandbox environment or a secure HTTPS tunnel during local integration tests. Do not put Daraja secrets in browser variables.

## Staging acceptance checklist

1. Run the read-only reconciliation audit in the staging project and review all existing payment objects, constraints, grants, policies and triggers.
2. Apply/reconcile migrations 0008–0014 in order in staging, preserving any existing payment records.
3. Migration 0014 sends `NOTIFY pgrst, 'reload schema'` after its DDL; if applying a manual repair outside the migration, run that notification after the transaction commits.
4. Run Phase 1 verification and Phase 2 payment verification; require PASS.
4. Confirm the payment and callback inbox tables have RLS enabled and no anon/authenticated grants.
5. Confirm all payment RPCs are executable by \`service_role\` and not by \`authenticated\` or \`anon\`.
6. Use Daraja sandbox credentials and a registered sandbox test MSISDN to initiate an STK Push.
7. Confirm a successful callback creates exactly one succeeded deposit, updates the appointment to \`deposit_paid\`, and confirms the appointment.
8. Replay the same callback and confirm no duplicate payment, receipt or state transition occurs.
9. Exercise the early-callback race: deliver a callback before saving the STK IDs, then save the IDs and confirm the inbox event is replayed.
10. Test failed/cancelled STK, wrong amount, wrong phone, unknown checkout ID, invalid callback token and duplicate receipt.
11. Confirm a different customer or salon cannot start or read the payment.
12. Record the remaining balance using cash, card and M-Pesa receipt; confirm the due amount is computed server-side and the appointment becomes \`paid\`.
13. Retry a balance request with the same idempotency key; confirm there is only one ledger row.
14. Record a refund only after a real external refund has been completed; confirm the audit entry and appointment payment status are recalculated.
15. Confirm existing appointments and their historical payment statuses remain unchanged after migration.
16. Run \`npm run typecheck\`, \`npm run lint\`, \`npm run test\` and \`npm run build\`.
17. Confirm an unpaid booking hold is released after ten minutes on the next availability request, and that an active STK attempt is not released prematurely.
18. Complete a real operator walkthrough in the deployed sandbox environment before enabling payments in production.

## Not included / release blockers

- Automated Safaricom reversal initiation. Refund recording is deliberately separate from the external refund operation.
- Automated scheduled transaction-status reconciliation with Safaricom for callbacks that never arrive. Managers/admins can manually query a pending STK request; a missing callback still requires operator follow-up and is not auto-marked paid.
- Hold cleanup is request-driven rather than scheduled; stale holds are released on the next availability, booking or payment request, not by a background worker.
- Production Daraja credentials, Safaricom approval/certification and settlement verification.
- Email, SMS and WhatsApp delivery (Phase 3).
- The migrations have not been applied or verified against the user's Supabase staging database by this repository change. A successful Vercel build alone does not prove database readiness.
