# Tips, commissions and staff payout reconciliation

Date: 2026-12-27  
Target branch: `integration/full-reconciliation`  
Baseline: `809f28a481cd199eb1f90d6c11ec60b6a04c8884`  
Donor branches inspected: `feature/independent-marketplace-booking` (`2144dfe994d661029040fd7847a9a0cbed506fe8`) and `security/platform-capability-remediation` (`d679b5e8ffeae2414e46d9f37cdcce64c3fc9563`)  
Live database: `lilland-salon` (`tqcrorcnawcdlvscztfr`), read-only inspection.

## Scope and evidence

Compared the integration branch's API tree with donor tip, commission, attribution, adjustment and payout routes. Inspected live commission/tip tables, constraints, indexes, RLS flags, RPC definitions, EXECUTE grants and migration ledger.

No live financial rows were queried or modified. No tests, typecheck, build or authenticated financial acceptance tests were run.

## Findings

### P1 — Customer tip submission is not retry-idempotent

Donor `app/api/v1/salon/customer/tips/route.ts` creates a cash tip after verifying the authenticated customer owns a completed appointment. It derives branch and stylist from that appointment and inserts a pending tip. The live database has a partial unique index on `(salon_id, appointment_id, customer_id, staff_id)` for every tip whose status is not `reversed`.

This prevents multiple active tips for the same customer/appointment/stylist, but the API accepts no idempotency key and does not compare the amount/method on a retry. A network timeout after the insert followed by a retry will hit the unique constraint and return a generic database failure; a changed-amount retry is not distinguished as a conflict. The customer cannot reliably determine whether the first request succeeded.

**Disposition:** add an explicit client idempotency key and a database transaction/RPC that compares appointment, customer, staff, amount, currency and method for same-key replay. Keep the one-active-tip uniqueness rule as a second invariant. Return the original tip for identical replay and a clear 409 for changed payload or an already active tip under a different key.

### P1 — Tip reconciliation and payout update financial state separately from audit

Donor `app/api/v1/salon/workforce/route.ts` transitions tips from `pending` to `reconciled`, then from `reconciled` to `paid_out` using a conditional status update. It subsequently inserts notification and audit rows as separate requests. Audit and notification errors are logged but the API still returns success.

The conditional update prevents two concurrent requests from both winning the same state transition, but it does not make the state change and its audit record atomic. A failed audit leaves a completed financial transition with no corresponding audit event. The payout transition also does not pass a payout method, reference, paid-by actor or idempotency key in the inspected route.

**Disposition:** replace both transitions with a database writer that locks the tip, validates role and branch, enforces expected state, records reconciler/payout actor and timestamp, requires payout method/reference where appropriate, appends immutable audit and outbox/notification event in one transaction, and accepts a payload-comparing idempotency key. Do not treat a tip as paid merely because its status was updated.

### P1 — Integration branch has no donor tip/commission operational API

The integration tree has no customer tip submission route, workforce route with tip reconciliation/commission approval/payout actions, commission adjustment route, appointment commission-attribution route or commission rule administration route at the donor paths. It also lacks the donor commission UI components/pages.

The donor route set includes customer cash-tip reporting, management tip reconciliation, admin-only tip payout, manager/admin commission approval, admin-only commission payout, adjustment request/decision, appointment service attribution and commission rule administration.

**Disposition:** port the financial workflows in separate slices, not as one broad workforce action union. Revalidate every route against the platform capability model and current session/AAL requirements before exposing the donor functionality.

### P1 — Commission approval is also a non-atomic API update/audit sequence

The donor workforce route changes a commission ledger row from `accrued` to `approved` using a conditional update, then separately writes a notification and audit record. Notification and audit errors are not checked in that code path. The conditional update is useful concurrency protection, but the state change and audit trail are not one transaction.

**Disposition:** implement approval as a narrow database RPC that locks the ledger row, enforces active actor membership and manager branch assignment, validates the transition, applies any required separation-of-duties rule, writes audit/outbox records atomically and returns the new state.

### P2 — Adjustment approval route has a partial-commit failure mode

Donor `app/api/v1/salon/commissions/adjustments/route.ts` correctly prevents a manager from approving their own adjustment and limits payout to admins. It uses a conditional `pending` status update, then sends a notification and inserts audit in separate calls. If the audit insert fails, it returns HTTP 500 after the adjustment has already changed state; notification failure is not handled as a durable retry.

The adjustment creation RPC itself is stronger: it locks the commission ledger, enforces manager branch scope, uses a salon-scoped advisory idempotency lock, compares same-key payload fields and appends the request audit in the same transaction. Reversal totals are bounded by the original commission amount.

**Disposition:** move approval/rejection into a transactional RPC and durable outbox. Preserve the existing no-self-approval rule and reversal ceiling.

### Positive controls — commission accrual and payout foundation

Live database inspection confirms:

- Commission accrual is attached to the appointment transition to `completed`; the trigger does not accrue again if the old state was already completed.
- Service attribution totals are checked against appointment gross price. Discount allocation uses deterministic largest-remainder allocation; commission basis is net of the allocated discount.
- Commission amounts are capped at the net basis; the rule snapshot is stored on each ledger row.
- Unique indexes prevent duplicate attribution accrual and duplicate default per-staff commission accrual.
- Adjustment RPC requires manager/admin/owner membership, active profile, branch assignment for managers, row lock, reason and idempotency key; self-approval is prevented by the adjustment constraint and route logic.
- Payout RPC is admin/owner-only, locks its ledger/adjustment source, requires approved state, enforces one payout per source, serializes same-salon idempotency keys, compares target/method/trimmed reference on replay and rejects changed payload.
- Cash payout writes the payout, cash drawer entry, source paid state, audit and notification in the same database transaction.
- Live payout/adjustment/attribution RPCs are SECURITY DEFINER with EXECUTE denied to `anon` and `authenticated`, and granted to `service_role` only. API callsites therefore remain a critical authorization boundary.
- Financial tables have RLS enabled. Catalog inspection returned no policies for the inspected set; direct authenticated access should therefore not be assumed. Service-role API code must enforce tenant and branch checks itself.

The two commission idempotency hardening migrations are already present in the live migration ledger and live RPC definitions. Do not replay them.

### P2 — Payout actor and accounting evidence differ between tips and commissions

Commission payouts record method, reference, paid-by actor and timestamp, with cash payouts linked to a branch cash drawer session. The donor tip payout transition only updates `status` and `paid_out_at`; it does not record a payout method/reference or the actor in the inspected code. Tip schema supports method values including cash, M-Pesa, card and other, but that alone is not proof a settlement was executed.

**Disposition:** define tip settlement evidence separately from tip reconciliation. Preserve M-Pesa as unavailable until payment acceptance and separate approval. For cash tips, link payout to the branch drawer using a unique financial reference; for external methods, require verifiable settlement reference and actor. Never silently infer a payout from a customer-reported tip.

### P2 — Commission policy creation does not fail closed on audit failure

Donor commission rule creation inserts the rule, then attempts notification and audit as separate requests. The notification failure is logged, and the audit insert result is not checked before returning success. This can leave a newly effective compensation policy without a durable audit record.

**Disposition:** use a transactional policy-writer RPC or equivalent transaction that validates policy scope/effective dates, inserts the rule and immutable audit event atomically; dispatch notifications through an outbox. Require owner/admin capability and step-up authorization for policy changes as dictated by the platform security model.

## Live schema and migration observations

- RLS is enabled on `appointment_tips`, `staff_commission_rules`, `staff_commission_ledger`, `staff_commission_adjustments`, `staff_commission_payouts`, `appointment_service_attributions` and `cash_drawer_entries`.
- The tip uniqueness index is present, but no tip-specific idempotency-key index was found.
- Commission adjustment and payout idempotency/target uniqueness indexes are present.
- The live ledger contains the tip/audit integrity, commission accrual, commission attribution/discount allocation, no-self-approval, payout reconciliation, cash drawer payout, payout idempotency and 2026-12-20 commission idempotency hardening migrations.
- Migration filenames/timestamps differ from some donor filenames in the live ledger. Match by migration contents and live definitions; never replay based on a missing filename alone.

## Required remediation order

1. Implement a tip submission idempotency contract and a transactional tip state/payout writer.
2. Port the missing tip customer route and tip management workflow only after capability/session/branch review.
3. Replace commission approval and adjustment decision state changes with transactional audit/outbox writers.
4. Port commission attribution and rules with active membership, branch, service and stylist checks; preserve the existing net-basis allocation.
5. Port the hardened commission payout route and UI without weakening service-role-only RPC grants.
6. Add integration tests for duplicate/retried tips, changed-payload conflicts, concurrent reconcile/payout, failed audit/outbox writes, cross-branch managers, self-approval, payout target reuse and cash drawer closure.
7. Run authenticated isolated financial acceptance tests before release; source-contract tests alone are not sufficient.

## Safety and release boundary

- Read-only live schema/function/ACL/ledger inspection only; no financial rows were queried or modified.
- No migrations applied or replayed.
- No payouts, tips, adjustments, commission rules or cash drawer entries created.
- No M-Pesa/Daraja activity, production deployment or merge to `main`.
- No test/build/typecheck/browser or authenticated financial acceptance claimed.
