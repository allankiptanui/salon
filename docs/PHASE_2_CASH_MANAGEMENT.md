# Phase 2 — Branch cash collection and management

## Scope and rollout boundary

This workflow is implemented on `phase-2-payment-completion` only. It does not authorize a merge, Production deployment, Supabase migration against the shared hosted project, or M-Pesa rollout. Keep M-Pesa integration work last. The existing shared Supabase project is not an isolated staging database, so migration `0054_branch_cash_management.sql` must not be applied there during local implementation.

The cash workflow extends the existing appointment/payment ledger; it does not replace or recreate `appointments`, `salon_payments`, profiles, memberships, or existing payment records.

## Approved operating rules

- Receptionists and managers may open a branch drawer, collect and record cash, record expenses, and close their own branch shift.
- Administrators oversee all assigned branches and can reconcile the branch day. They do not collect or record ordinary cash payments.
- A cashier confirms physical cash receipt in the payment form. There is no second approval for a normal cash collection.
- A partial deposit is stored as a succeeded cash ledger payment for the amount actually applied. The appointment remains `pending` / `unpaid` until the cumulative deposit requirement is met.
- The existing temporary booking hold remains active after a partial deposit. On expiry, the appointment is cancelled and its slot becomes available; the partial payment remains in the ledger and the customer and management are notified.
- Once the deposit threshold is met, a pending appointment is confirmed and its payment hold is cleared. Further cash collections settle the remaining balance.
- Walk-in appointments use the same deposit percentage, temporary hold, payment ledger, cash drawer and receipt workflow.
- Managers may complete cash refunds up to the configured `manager_refund_limit`. Larger cash refunds create an approval request for an administrator. Administrators may process any amount. Physical cash must be confirmed as handed back before a refund is posted.
- Managers/admins reconcile branch-day totals after all shift drawers are closed.

## Cash collection and receipts

API: `POST /api/v1/salon/appointments/:id/payments/cash`

Required request header: `Idempotency-Key`.

Body: `{ "amountReceived": 1000, "confirmedCashReceived": true }`.

The database locks the appointment and the active drawer, validates the cashier's membership and branch assignment, checks the booking hold and deposit state, and calculates the amount applied and change due. The server—not the browser—determines the amount still payable. Duplicate retries with the same key return the original payment instead of creating another ledger entry.

Every successful cash posting stores:
- Payment method, amount applied and payment kind (deposit/balance/full).
- Actual cash received and change due.
- Unique receipt number, collector, branch and drawer session.
- Cash drawer inflow, audit event and customer/stylist notifications.

The receipt is available from payment history and the role-scoped route `/app/:role/receipts/:paymentId`. It includes the branch, customer, service, booking reference, collector, amount received, change returned and amount applied, and supports browser printing.

## Branch drawer and reconciliation

Dashboard: `/app/:role/cash`.

- Open one drawer per branch with an opening float.
- Record expenses with category, description and an idempotency key; expenses cannot exceed the available drawer balance.
- Review cash inflows/outflows and expected balance during the shift.
- Close the shift with a physical count. Expected closing is opening float + collections − expenses − refunds; the system records variance and the closer.
- Managers/admins perform a branch-day reconciliation after all drawers for that branch are closed. The daily record includes opening float, collections, expenses, refunds, expected closing, counted closing and variance.
- Shift history and daily reconciliation history remain visible on the branch cash dashboard.

All cash tables have RLS enabled and direct browser-role table grants revoked. Privileged database functions are callable by `service_role`; API routes enforce the authenticated user's role and branch assignment before invoking them. Every money movement and reconciliation is audit logged.

## Refund handling

Cash refunds are paid from an open drawer at the original collecting branch. The API requires a reason and an explicit confirmation that physical cash was handed to the customer. A manager over the configured limit creates a pending `cash_refund_requests` record; an administrator can approve or reject it from the branch cash dashboard. Approval and cash-out posting occur in one database transaction. A refund request must not be treated as a completed refund before the cash is returned.

Non-cash refunds remain on the existing provider refund-recording path. That path records an externally completed refund; it does not initiate a Safaricom reversal. M-Pesa provider testing remains deferred until the cash workflow is accepted.

## Walk-in appointments

Receptionists, managers and administrators can create a walk-in from `/app/:role/walk-ins`. The API creates or links the customer, verifies branch/service/stylist eligibility and working hours, checks overlap protection, and creates a pending booking with the same configured deposit hold. The booking then appears in the normal bookings list, where an authorized receptionist or manager records cash using the standard collection form. No separate walk-in cash ledger exists.

## Database migration and verification

Migration: `supabase/migrations/0054_branch_cash_management.sql`.

Read-only verification: `supabase/verification/phase_2_cash_management_verification.sql`.

The verification script checks cash tables, RLS, grants, receipt sequence, indexes, receptionist role constraints, active appointment overlap protection, payment ledger columns and privileged RPC permissions. It is not a substitute for transactional acceptance tests.

Before any hosted schema change:
1. Run the migration and verification only in an isolated local/staging database with a copy of the current schema.
2. Test partial deposits below and at the deposit threshold, duplicate idempotency keys, change calculation, expired holds, and concurrent booking/cash attempts.
3. Test opening float, multiple shift sessions, expense limits, shift close variance, branch-day reconciliation and duplicate reconciliation.
4. Test manager refunds below/above the configured limit, admin approval/rejection, insufficient drawer cash, and the physical-cash confirmation guard.
5. Test walk-in customer matching, new guest creation, service eligibility, off-shift rejection and slot conflicts.
6. Run `npm run typecheck`, `npm run lint`, `npm run test` and `npm run build`.
7. Verify the preview branch end-to-end with controlled test appointments and confirm test artefacts are cleaned up.

## Current status

- Cash workflow migration, API routes, cashier form, receipt page, walk-in path and branch cash dashboard are present on the Phase 2 branch.
- Receptionist cash collection was explicitly restricted; the latest role correction is committed.
- A read-only cash workflow verification script and this handover document have been added to the branch.
- The verification script has not yet been run against an isolated database with migration 0054 applied.
- Do not apply migration 0054 to the currently connected shared Supabase project, deploy/promote, merge to `main`, or begin M-Pesa acceptance until local testing and the remaining review are complete.
