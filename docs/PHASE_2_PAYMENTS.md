# Phase 2 — M-Pesa deposits and customer notifications

## Current implementation: M-Pesa deposit foundation

Phase 2 starts on `phase-2-payments-notifications`, based on the Phase 1 tenant foundation. This branch is not merged and its migration must not be applied to the production database until it has been reviewed and tested in a separate Supabase staging project.

Implemented:
- Tenant-scoped `salon_payments` ledger with unique provider references and idempotency keys.
- Server-calculated deposit amount from the appointment price and `MPESA_DEPOSIT_PERCENT` (defaults to 30%).
- Customer-only STK Push initiation for their own appointment.
- Safaricom Daraja sandbox/production endpoint selection.
- Callback URL token check plus database matching of CheckoutRequestID, MerchantRequestID, amount, and payer phone.
- Duplicate callback handling, customer/stylist in-app notifications, audit entry, and appointment state transition to `deposit_paid` / `confirmed`.
- Tenant-scoped payment history endpoint for the customer and salon managers.

## Migration

The additive migration is:

`supabase/migrations/0012_mpesa_deposits.sql`

Apply it only after Phase 1 migrations 0008–0011 are installed in a staging project. It creates the payment ledger and service-role-only RPCs. It preserves existing appointment rows and extends the appointment payment status check to include `deposit_paid`.

Do not run this migration on the current production database yet. First create/restore a staging Supabase project, apply the migration there, and run the tests below.

## API

### Start an STK Push

`POST /api/v1/salon/appointments/:id/payments/mpesa`

Headers:
- `Idempotency-Key: <unique random value>`

JSON:
```json
{ "phone": "07XXXXXXXX" }
```

The amount is calculated by the database from the stored appointment price. The client cannot choose the amount or salon. The authenticated customer must own the appointment.

### Read payment attempts

`GET /api/v1/salon/appointments/:id/payments/mpesa`

Customers see only their own payment records. Salon managers/admins see records for appointments in their active salon. Staff are denied.

### Safaricom callback

`POST /api/v1/payments/mpesa/callback?token=<MPESA_CALLBACK_TOKEN>`

The callback is matched to the stored CheckoutRequestID and MerchantRequestID. Successful callbacks must also match the expected amount, normalized payer phone, and a non-empty M-Pesa receipt number.

Daraja STK callbacks do not provide a cryptographic signature that this implementation can verify. The high-entropy callback token is an additional endpoint control, not a provider signature. Rotate it if exposed and never log the full callback URL. Reconciliation with Safaricom transaction-status APIs and manual exception handling remain required before production launch.

## Environment variables

Copy the following server-only settings into the deployment environment. Never commit real values or expose them through `NEXT_PUBLIC_*`.

- `MPESA_ENVIRONMENT=sandbox` (use `production` only after approval and certification)
- `MPESA_CONSUMER_KEY`
- `MPESA_CONSUMER_SECRET`
- `MPESA_SHORTCODE`
- `MPESA_PASSKEY`
- `MPESA_TRANSACTION_TYPE=CustomerPayBillOnline` (use the Safaricom-configured transaction type for your shortcode)
- `MPESA_CALLBACK_TOKEN` (generate a long random secret)
- `MPESA_DEPOSIT_PERCENT=30`
- `NEXT_PUBLIC_SITE_URL` must be the public HTTPS origin reachable by Safaricom callbacks

A localhost URL cannot receive Safaricom callbacks. Use a deployed sandbox environment or a secure HTTPS tunnel during local integration tests.

## Staging acceptance checklist

1. Apply migration 0012 in staging only.
2. Confirm the new payment table has RLS enabled and no anon/authenticated grants.
3. Confirm the four payment RPCs are executable by `service_role` and not by `authenticated`.
4. Use Safaricom sandbox credentials and a registered sandbox test MSISDN to initiate an STK Push.
5. Confirm a successful callback changes the payment to `succeeded`, the appointment to `confirmed`, and `payment_status` to `deposit_paid`.
6. Replay the same callback and confirm no duplicate payment or state change occurs.
7. Test cancelled/failed STK, wrong amount, wrong phone, unknown checkout ID, and invalid callback token.
8. Confirm another salon/customer cannot start or read the payment.
9. Confirm existing appointments and their current payment statuses remain unchanged after migration.
10. Complete typecheck, lint, unit tests, and production build before creating a reviewable PR.

## Not yet complete

- Automated sandbox integration tests and payment reconciliation.
- Full-balance payment collection (current scope is deposit online, balance at salon).
- Customer-facing payment UI and polling/refresh integration.
- Email, SMS, and WhatsApp notification providers (next Phase 2 workstream).
- Production credentials, Safaricom approval, operational monitoring, and deployment.
