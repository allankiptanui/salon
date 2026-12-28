# Workforce financial transaction atomicity audit

Date: 2026-12-29
Branch: `integration/full-reconciliation`
Audited commit: `9e5d1d4564b266c1e69edb8293319d549228706a`
Supabase project: `lilland-salon` (`tqcrorcnawcdlvscztfr`), read-only catalog/function inspection only.

## Scope and method

Inspected the integration branch's tip submission, tip reconciliation/payout, commission approval, commission adjustment decision and commission payout routes; relevant migration definitions; current live PostgreSQL function definitions, table columns, indexes, triggers, RLS flags and policies.

No financial application rows were selected. No live data was modified. No migration was applied. This is a source and catalog audit, not behavioral acceptance testing.

## Executive result

There are four API-level partial-commit / missing-audit paths in the current Salon financial routes:

1. Customer tip submission inserts the pending tip, then separately attempts a notification; it writes no audit event and has no request idempotency contract.
2. Tip reconciliation and tip payout update the tip row, then separately insert notification and audit rows. Both insert errors are logged and ignored, and the route still returns success.
3. Commission approval updates the ledger row, then separately inserts notification and audit rows. Both results are ignored and the route returns success.
4. Commission adjustment approval/rejection updates the adjustment row, then inserts notification and audit separately. Notification errors are ignored; audit failure returns HTTP 500 after the financial state has already committed.

Commission payout and commission adjustment creation are materially stronger: they execute their financial state changes and audit writes inside SECURITY DEFINER PostgreSQL RPCs. The current live commission payout RPC also inserts a notification inside the same transaction. The notification trigger creates delivery-job rows in the same transaction when the recipient has an opted-in channel. These paths should be preserved and tested, not rewritten without cause.

## Findings

### P1 — Tip submission can commit without an audit record

Source: `app/api/v1/salon/customer/tips/route.ts`, POST.

The route verifies that the authenticated customer owns a completed appointment, derives branch/staff from that appointment, and inserts a pending cash tip. It then inserts an in-app notification in a separate request. Notification failure is logged; the route still returns success. No audit row is written.

The current live `appointment_tips` schema includes `recorded_by`, `reconciled_by`, `reconciled_at` and `paid_out_at`, but no tip-specific idempotency key, payout actor, payout method or payout reference. The active-tip unique index prevents a second active tip for the same salon/appointment/customer/staff, but does not provide same-payload replay semantics.

**Consequence:** the tip can exist without an audit event or notification; a client retry after a lost response receives a uniqueness/database error rather than the original tip result. The API does not reliably distinguish an identical retry from a changed-amount retry.

**Correction direction:** move creation to a single transactional RPC. Require a customer request idempotency key and compare appointment, customer, staff, amount, currency and reported method on replay. Insert tip, immutable audit event and notification/outbox event in one transaction. Preserve the existing one-active-tip uniqueness constraint as an independent invariant.

### P1 — Tip reconciliation and payout can commit without audit

Source: `app/api/v1/salon/workforce/route.ts`, `tip_reconcile` and `tip_payout` actions.

The route performs a conditional status update (`pending -> reconciled`, then `reconciled -> paid_out`). This compare-and-set protects against two concurrent requests both winning the same transition. However, the update is committed as a separate PostgREST request from the later notification and audit inserts. Both insert failures are only logged. The route still returns success.

The current live tip schema records `reconciled_by` and `reconciled_at`, but `paid_out_at` is the only payout-specific evidence. There is no `paid_out_by`, distinct payout method/reference, or tip payout idempotency key. The customer-reported `method` column is not equivalent to proof of the salon's later settlement to the stylist.

**Consequence:** a tip can be marked reconciled or paid out with no durable audit event. It can also be marked paid out without an accountable payout actor or settlement reference.

**Correction direction:** replace both transitions with one narrowly scoped transactional writer that locks the tip, validates expected state and actor/branch permissions, writes reconciler/payout actor and timestamps, requires payout evidence, inserts audit and notification/outbox records, and returns the persisted state. Add payload-comparing idempotency for payout. Keep M-Pesa/external payment methods disabled until separately accepted; do not infer settlement from the customer's reported tip method.

### P1 — Commission approval can commit without audit

Source: `app/api/v1/salon/workforce/route.ts`, `commission_approve` action.

The route loads the commission row, checks manager branch assignment, and performs a conditional `accrued -> approved` update. It then awaits notification and audit inserts but does not inspect either result. The API returns success regardless of either failure.

No database RPC for commission approval was found in the inspected live public function set. Unlike payout, approval is therefore not a single database transaction with its audit event.

**Consequence:** a commission can be approved without an audit row and/or notification. The conditional update prevents duplicate state transitions but does not provide transaction atomicity.

**Correction direction:** add a service-role-only approval/rejection RPC that locks the ledger row, revalidates active membership/profile and manager branch assignment, enforces the expected state and separation-of-duties policy, updates approval actor/time, inserts immutable audit and notification/outbox event, and returns the new state in one transaction. Keep route authorization as an outer check, not the sole control.

### P1 — Commission adjustment decision can commit before audit failure

Source: `app/api/v1/salon/commissions/adjustments/route.ts`, PATCH for `approved`/`rejected`.

The route loads the adjustment and applies manager/admin and self-approval checks. It then updates `pending -> approved/rejected` with a conditional update. Notification insertion is awaited but its result is ignored. Audit insertion is checked; if it fails, the route returns HTTP 500 even though the earlier status update has already committed.

**Consequence:** the client sees a failure while the adjustment has already transitioned. A retry then sees an invalid transition. This is a direct partial-commit inconsistency and an audit gap.

**Correction direction:** move approval/rejection into a transactional RPC. Lock the adjustment, revalidate actor membership, role, branch and no-self-approval, enforce `pending` state, update status/approver/timestamp, and append audit plus notification/outbox in the same transaction. Return an idempotent result for an identical completed decision; reject a conflicting decision.

### Positive control — Commission adjustment creation is already atomic

Source: `record_staff_commission_adjustment_for_salon`, current live definition from migration `20261220113212_commission_idempotency_conflict_hardening_v1.sql` plus `20261220113222_commission_idempotency_coalesce_expression_fix_v1.sql`.

The RPC validates active membership/profile, role and manager branch assignment; takes a salon-scoped advisory transaction lock; locks the commission ledger; compares the complete idempotency payload; enforces the reversal ceiling; inserts the pending adjustment and its audit row. A failure in the audit insert aborts the RPC transaction, rolling back the adjustment insert.

The function is SECURITY DEFINER with empty search_path and EXECUTE restricted to service_role. Preserve this behavior. A notification/outbox event for adjustment-request creation is not currently inserted by this RPC and should be added transactionally if the product requires staff notification.

### Positive control — Commission payout is already atomic

Source: current live `record_staff_commission_payout_for_salon(uuid,uuid,uuid,uuid,text,text,text)`, hardened by migration `20261220113212_commission_idempotency_conflict_hardening_v1.sql` and corrected by `20261220113222_commission_idempotency_coalesce_expression_fix_v1.sql`.

The current live RPC:
- validates active, non-suspended admin/owner membership;
- takes a salon-scoped advisory transaction lock;
- compares idempotency key, target, method and normalized reference;
- locks the source ledger/adjustment row and checks approved state;
- enforces one payout per source;
- inserts payout evidence including method, reference, actor and timestamp;
- writes a cash drawer entry in the same transaction for cash payouts;
- marks the source ledger/adjustment paid;
- inserts audit and in-app notification rows.

The current live `notifications_enqueue_external_delivery` trigger calls `enqueue_notification_delivery_jobs()`. That trigger inserts opted-in channel jobs into `notification_delivery_jobs` in the same transaction as the notification. Therefore payout, cash drawer entry, source paid state, audit, in-app notification and opted-in delivery-job enqueue all roll back together if any required insert fails.

This is the transaction pattern to reuse. It does not guarantee the external provider has delivered a message; it guarantees durable queue creation for eligible/opted-in channels. Delivery/retry operations remain an asynchronous concern.

### Notification outbox boundary

The live public `notifications` table has an AFTER INSERT trigger that queues jobs for opted-in channels in `notification_delivery_jobs`. The table and queue both have RLS enabled; catalog inspection showed no direct RLS policies for the inspected financial and queue tables, so the current server/service-role boundary must be retained.

Important distinction:
- **Transactional enqueue:** achieved when the notification row is inserted inside the same database transaction as the financial mutation.
- **Delivery:** asynchronous and may retry/fail independently after commit.
- **Missing notification row:** cannot be repaired by the outbox if the application ignored an earlier insert error after the financial update.
- **No opted-in delivery channel:** no external job is enqueued, although the in-app notification row can still exist.

For financial notifications, the transaction must write the in-app notification; its trigger must enqueue eligible delivery jobs atomically. The worker must then claim jobs with row locks/skip-locked, use provider idempotency where available, and persist sent/delivered/retry/failed outcomes without changing the financial transaction.

## Remediation order

1. **Tip RPCs:** submit tip, reconcile tip and pay out tip. Add audit, transactional notification/outbox, same-payload idempotency and explicit settlement evidence.
2. **Commission approval RPC:** replace the route's direct ledger update and separate notification/audit writes.
3. **Commission adjustment decision RPC:** replace PATCH's direct update and separate notification/audit writes; preserve the already-atomic adjustment creation RPC and payout RPC.
4. **Disposable PostgreSQL acceptance:** inject audit insert failure and notification/outbox enqueue failure; assert the financial state, payout/cash drawer rows, audit rows and notification rows all roll back. Test duplicate identical requests, changed-payload conflicts, concurrent transitions, branch scope, self-review and valid reviewer positive controls.
5. **Delivery worker acceptance:** test claim concurrency, lease expiry, retry backoff, max attempts, duplicate provider callbacks and idempotent completion. Do not make provider delivery a prerequisite for committing a financial mutation.

## Acceptance matrix

| Mutation | Current transaction boundary | Audit gap | Target |
|---|---|---|---|
| Customer tip submission | Separate API inserts | No audit; notification failure ignored | One transactional RPC |
| Tip reconciliation | Separate update/notification/audit requests | Audit failure logged; success still returned | One transactional RPC |
| Tip payout | Separate update/notification/audit requests | Audit failure logged; no payout actor/reference | One transactional RPC with settlement evidence |
| Commission approval | Separate update/notification/audit requests | Both insert results ignored | One transactional RPC |
| Commission adjustment create | One DB RPC transaction | No audit partial commit found; no notification/outbox event | Preserve; add event if required |
| Commission adjustment approve/reject | Separate update/notification/audit requests | Audit failure after state commit returns 500 | One transactional RPC |
| Commission payout | One DB RPC transaction | No audit partial commit found in current function | Preserve; add behavioral tests |

## Explicit boundaries

This audit did not apply migrations, alter live data, inspect individual financial records, deploy code, or merge to `main`. All corrections must be forward-only and validated in disposable PostgreSQL before any separate approval for live application.
