# Phase 2 — Branch cash collection and management

## Scope and rollout boundary

This workflow is implemented on `phase-2-payment-completion` only. The user explicitly approved applying the required migrations to the existing shared Supabase project for database acceptance testing. This does not authorize a merge, Vercel deployment/promotion, or M-Pesa rollout. Keep M-Pesa integration work last.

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

Migrations applied to the existing shared Supabase project in order: `0053_atomic_appointment_cancellation_reason.sql`, `0054_branch_cash_management.sql`, and `20261207033046_cash_refund_request_status_qualification.sql`.

Read-only verification: `supabase/verification/phase_2_cash_management_verification.sql`.

The verification script checks cash tables, RLS, grants, receipt sequence, indexes, receptionist role constraints, active appointment overlap protection, payment ledger columns and privileged RPC permissions. It completed successfully against the connected project.

Database transaction tests were run using nested rollback blocks and controlled existing pending appointments. They verified: manager drawer opening; partial deposits remaining pending/unpaid; duplicate payment idempotency; deposit-threshold confirmation and hold clearing; overpayment change calculation; expense recording and idempotency; insufficient-funds rejection; shift closing; zero-variance branch-day reconciliation; duplicate reconciliation rejection; manager cash refunds below the approval limit; above-limit refund requests; owner/admin approval and cash payout; the physical-cash confirmation guard, and retrying a previously recorded partial cash payment after its unpaid booking hold expires. The expiry test confirmed that the booking is released while the original receipt is returned on a duplicate request. A separate rollback-only walk-in acceptance test verified creation for an existing customer, idempotent retry, rejection of an overlapping slot, rejection outside staff hours, and rejection of a service unavailable at the selected branch. The walk-in test temporarily adjusted a staff-hours row inside the transaction; rollback verification confirmed the original 09:00–18:00 hours were restored and zero test appointments, notifications, or audit records persisted. All test blocks rolled back. Follow-up queries confirmed zero persisted cash test rows and unchanged original appointment state/hold timestamps.

A refund acceptance test exposed an ambiguous PL/pgSQL reference in the refund-request function. It was corrected in migration `20261207033046_cash_refund_request_status_qualification.sql`, applied to the connected project, and the refund test then passed. The cash API was also adjusted so its pre-check cannot block a legitimate idempotent retry after an expired hold; the database remains the authority for rejecting a new payment against an expired booking.

Remaining acceptance tests:
1. Walk-in new-guest creation and authenticated receptionist/manager/admin HTTP/UI tests against a Preview deployment after the user explicitly authorizes deployment. Deployment remains on hold.

## Current status

- Cash workflow migration, API routes, cashier form, receipt page, walk-in path and branch cash dashboard are present on the Phase 2 branch.
- Receptionist cash collection was explicitly restricted; the latest role correction is committed.
- A read-only cash workflow verification script and this handover document have been added to the branch.
- Migrations 0053, 0054 and the cash-refund qualification fix are applied to the existing shared Supabase project and recorded in migration history.
- The read-only verification script passed. RLS is enabled on all four cash tables; direct browser-role table access and privileged RPC execution are denied; service-role RPC execution is granted.
- Transactional tests passed for partial deposits, deposit-threshold confirmation, idempotent retry, overpayment/change, expenses, insufficient drawer cash, shift closing, daily reconciliation, refund limits, owner/admin refund approval, physical-cash confirmation, walk-in creation for an existing customer, walk-in idempotency, overlap rejection, off-shift rejection and branch-service eligibility. All test data was rolled back.
- No cash drawers, cash entries, cash receipts, refund requests or reconciliation records were left behind; existing appointment state was preserved.
- GitHub CI for the Phase 2 branch passed dependency audit, type check, lint, unit tests and production build.
- Supabase security warnings remain for leaked-password protection being disabled and `btree_gist` being installed in `public`; these were pre-existing project-level findings and are not migration failures. Existing RLS performance warnings also remain.
- Vercel deployment, merge to `main`, and M-Pesa testing remain on hold. Database-level acceptance has passed for the tested paths; remaining expense, refund, reconciliation, walk-in and authenticated UI/HTTP tests are outstanding.
