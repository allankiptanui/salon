# Phases J–K: Final analytics and regression checklist

This document is the acceptance runbook for the final integration pass. It is intentionally local-first. Do not deploy, merge to `main`, or enable M-Pesa as part of this run.

## Pull and prepare

```bash
git switch feature/salon-operations-workforce-redesign
git pull --ff-only origin feature/salon-operations-workforce-redesign
```

Apply all pending migrations to the **local** Supabase database in chronological order. At minimum, confirm Phase D and the Phase F, G, H and I migrations are applied. Do not apply them to the hosted production database during this acceptance pass.

Run `supabase/verification/phase_f_to_j_verification.sql` in the local SQL editor. It checks RLS, privileged RPC grants, pinned search paths, required columns and concurrency indexes.

## Automated checks

```bash
npm.cmd run typecheck
npm.cmd test
npm.cmd run lint
npm.cmd run build
```

The focused Phase J/K dashboard test is `tests/phase-j-k-dashboard.test.ts`; the complete Vitest run remains the required regression gate.

## Phase J — dashboard and analytics acceptance

- Manager dashboard totals respect all assigned branches or the selected branch.
- Admin dashboard totals respect all authorised branches or the selected branch.
- Completed service value is not labelled as cash collected.
- Cash collections include drawer payment inflows only; adjustments and cash drops are not misclassified as sales.
- Cash expenses and refunds are separate.
- Reconciliation variance is the sum of recorded daily variances; non-zero variance days are counted separately.
- Missing or failed cash queries show an unavailable state, never a fabricated zero.
- Appointment replacement, expense approval and drawer-opening queues show only pending records in the authorised branch scope.
- Each workflow KPI opens the corresponding operational page.
- All cash metrics use Nairobi month-to-date boundaries.

## Phase F — appointment replacement

- Stylist can submit a reason for an upcoming eligible appointment.
- Receptionist checks the 90-minute receipt window and 60-minute minimum lead time.
- Only active, qualified and available stylists at the same branch can be proposed.
- Customer sees the proposal and can accept or decline.
- Manager cannot approve before customer acceptance.
- Decline/rejection preserves the original appointment and offers the rescheduling path.
- Final approval revalidates availability and updates calendar sync without duplicating the appointment.

## Phase G — family identity

- Guardian can request linking an existing customer account.
- The target account must explicitly accept.
- Decline/cancel does not link the accounts.
- Age categories are configurable and non-overlapping.
- Adult transition does not silently retain guardian control.
- Existing guardian-only family profiles remain usable.

## Phase H — access governance

- Manager can activate/deactivate access only for staff in assigned branches.
- Branch deactivation is distinct from global account suspension.
- Only the owner can globally suspend or restore an account.
- Owner cannot suspend their own account or another owner through this workflow.
- Access changes are audited.
- Re-enabling one branch does not silently enable other branches.

## Phase I — cash control

- Receptionist requests drawer opening; manager authorises it.
- Requester cannot approve their own drawer or expense request.
- Above-limit receptionist expense remains outside the cash ledger until approved.
- Expense limit is branch/category specific.
- Manager-entered expenses follow the established manager authority path.
- Approved expense is recorded exactly once; rejected requests do not affect drawer balance.
- Drawer balance, close and reconciliation remain consistent.

## Final role regression

| Role | Critical journeys |
|---|---|
| Customer | Appointment replacement consent; family link response; bookings and payment history |
| Stylist | Replacement request; own schedule, history, attendance and performance |
| Receptionist | Replacement proposal; cashier drawer request; cash collections and expenses |
| Manager | Branch-scoped approvals; attendance; replacement final decision; cash reconciliation |
| Admin/owner | Cross-branch analytics; branch access; global suspension; expense limits and oversight |

## Completion rule

The phase is accepted only after the local database verification script, typecheck, full tests, lint, build and role-based smoke tests pass. Record any failures with the exact command, error output, role, branch and workflow step. Deployment remains blocked until explicit approval.
