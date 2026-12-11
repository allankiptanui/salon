# Phase F — Staff Scheduling and Workforce Operations

**Target branch:** `phase-2-payment-completion`  
**Scope:** Staff schedule, attendance, breaks, time off, overtime, tips and commission operations  
**Deployment:** No manual deployment, promotion or merge  
**Database:** No migration applied by this assistant

## Verified in source

- Staff can view their personal schedule and branch-scoped calendar.
- Staff can clock in/out and start/end breaks through server-side RPCs.
- Staff can submit time-off and overtime requests.
- Managers can review requests within assigned branches; admin/owner can review escalated overtime.
- Attendance corrections are restricted to management, require a reason and use an audited RPC.
- Tips and commission records are visible in the workforce ledger with reconciliation, approval and payout actions.
- Commission payouts and adjustments use idempotency keys and server-side RPC validation.

## Hardening completed during review

- Workforce data queries now apply staff or branch scope in the database before ordering and limiting, rather than fetching up to 500 rows for the entire salon and filtering afterwards.
- Workforce data-query failures now produce an explicit warning instead of silently presenting failed sections as empty.
- Tip reconciliation and payout updates use a conditional status transition, so two managers cannot both win the same transition.
- Overtime review UI and ledger/payout controls now handle network failures without leaving buttons permanently busy.
- Payout and adjustment idempotency keys are retained on network errors so a retry cannot silently create a duplicate payout/adjustment.
- Overtime review now uses a new RPC that returns the authoritative final status, records an audit entry and notifies the staff member; manager approvals over 120 minutes are explicitly returned as `needs_admin_approval`.

## Database migration verification

- Source: `supabase/migrations/20261207235000_return_overtime_review_status.sql`
- A subsequent read-only verification confirms `public.review_staff_overtime_with_status_for_salon(uuid,uuid,uuid,text,text)` exists, is executable by `service_role`, and is not executable by `anon` or `authenticated`.
- The assistant did not apply this migration. The updated overtime API can call the verified RPC.

## Acceptance outstanding

- Verify staff see only their own shifts, breaks, time-off and overtime requests.
- Verify managers see only their assigned branch records and admins can select authorised branches.
- Verify record counts remain accurate when a branch has more than 500 recent time entries or ledger rows.
- Verify data query errors display a warning and are not represented as genuine empty states.
- Verify a staff member cannot open two shifts, clock out during a break, or end a nonexistent break.
- Verify break minutes reconcile to break intervals and net hours.
- Verify manager attendance correction requires a reason, respects branch scope and writes an audit record.
- Verify time-off date ranges are inclusive to staff and exclusive at the stored end boundary; approval blocks new bookings and is rejected while conflicting appointments remain.
- Verify manager overtime approval above 120 minutes escalates to admin and the API/UI display the actual `needs_admin_approval` state.
- Verify admin/owner can resolve escalated overtime; staff receive the final outcome notification.
- Verify concurrent tip reconciliation/payout attempts return one success and one conflict.
- Verify commission payouts and adjustments can be safely retried after a network interruption without duplicate ledger movements.
- Verify no payroll or statutory deduction calculations are represented as authoritative payroll advice.

## Known follow-up

- Staff currently notify their manager externally when a clock punch is missed; managers can make audited corrections. A dedicated staff-submitted punch-correction request and approval workflow is not yet implemented.
- Some ledger notifications and audit writes remain best-effort after the primary state update; critical financial ledger changes should eventually move into transactional RPCs.
