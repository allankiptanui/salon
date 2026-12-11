# Priority 3 — Receptionist financial controls

**Scope:** receptionist-facing financial operations on `phase-2-payment-completion`. This phase does not authorize deployment, production promotion, M-Pesa testing, or manager/admin financial permissions changes.

## Implemented on the branch

- Receptionists have `cash:collect` and `cash:manage` in the central permission map. They do not have `cash:reconcile`, `cash:refund`, `reports:view`, or `audit:view`.
- Receptionists can open and close their assigned branch cash drawer, record drawer expenses, collect cash deposits and balances, and view their branch cash shift records. Branch membership remains checked by the API.
- Receptionists can record card balance settlement from the bookings screen. The endpoint validates the appointment's salon and assigned branch and uses the existing idempotent balance-payment RPC. Receptionist balance settlement does not expose M-Pesa.
- Receptionists can submit a refund approval request from payment history. The request is branch-scoped, records the payment and reason in the manager request queue, and writes a reception refund audit event. It does not change the payment status, return cash, or initiate an external provider refund. Duplicate pending requests from the same receptionist for the same payment return the existing request.
- Managers/admins retain the existing refund execution and approval paths. Receptionists cannot access those execution paths.
- Shift handover no longer accepts a manually entered cash variance. The API reads the variance from the latest closed cash drawer for the selected branch and includes it in the handover record. The existing database trigger writes the handover and acknowledgement audit events.
- The payment history combines cash refund request state with receptionist refund approval requests so the receptionist sees a pending request rather than being encouraged to submit it repeatedly.
- The existing cash receipt page is role- and branch-scoped. Cash receipts remain printable and include cash received, change returned, and amount applied.

## Existing database state checked

Read-only inspection of the existing shared Supabase project confirmed the required columns exist on `cash_drawer_sessions`, `reception_shift_handovers`, `manager_requests`, and `salon_payments`. Migration `20261207220240_receptionist_card_balance_payment_authorization.sql` was applied to the existing project. It updates the server-only balance-payment RPC to admit receptionist membership for card settlement only, retains the appointment row lock/idempotency/audit behaviour, revokes browser-role EXECUTE, and grants EXECUTE only to `service_role`. No application data rows were inserted, updated, or deleted during the schema change.

## Automated tests added

- Permission tests assert that reception can collect and manage its operational till but cannot reconcile branch totals, approve refunds, view management reports, or view the audit log.

## Required acceptance tests before marking Priority 3 verified

These require the application running with an authenticated receptionist/manager/admin account. They have **not** been run from this remote editing session; deployment remains on hold.

1. **Payment ledger and appointment status**
   - Record a partial cash deposit from reception and confirm the appointment remains pending until the configured deposit threshold is met.
   - Record the remaining cash balance and confirm the appointment, payment history, cash drawer inflow, and receipt show the same final paid amount/status.
   - Record a card balance from reception and confirm the appointment and payment history update once; retry the same request safely and confirm no duplicate ledger row.
   - Confirm reception cannot submit an M-Pesa balance through the receptionist UI/API.

2. **Cash shift and handover**
   - Open a branch drawer with an opening float, record a cash expense, collect cash, close the shift with a physical count, and verify expected closing and variance.
   - Record a handover and confirm the variance matches the latest closed drawer record, not a browser-entered value.
   - Acknowledge from a different team member; confirm self-acknowledgement and duplicate acknowledgement are rejected and both events appear in the audit log.

3. **Refund role boundaries**
   - Submit a refund request as receptionist; confirm it appears in the manager request queue and payment history shows pending.
   - Retry the same request and confirm the existing pending request is returned.
   - Confirm receptionist cannot approve, execute, or mark a refund as paid.
   - Process an eligible refund through the manager/admin screen and verify the original payment, refund ledger, cash drawer outflow (for cash), and audit event agree.

4. **Branch scope and reporting**
   - As a receptionist assigned to one branch, try to open a different branch's cash drawer, read its handovers, view its payment history, and submit a refund request against its payment. Each must be denied.
   - Confirm the receptionist sees only assigned-branch cash movements, shift history, and daily reconciliation history. Branch-day reconciliation remains manager/admin only.
   - As manager/admin, reconcile the branch day after all drawers close and compare the reconciliation totals with the underlying payment and cash ledgers.

5. **Customer receipt**
   - Open a successful cash payment receipt as the customer and as an authorized receptionist; verify customer ownership and branch restrictions.
   - Print the receipt and confirm receipt number, branch, service, booking reference, collector, cash received, change, and amount applied.
   - Confirm non-cash payment history does not expose the cash-only receipt route as though it were a cash receipt.

## Release status

**Implementation committed; runtime acceptance pending.** The receptionist card-balance authorization migration is applied and recorded in the existing Supabase migration history. Do not mark Priority 3 fully verified until the authenticated role/branch tests above pass. No deployment or M-Pesa transaction was started.
