# Cash management and branch reconciliation audit

Date: 2026-12-27
Target branch: integration/full-reconciliation
Baseline: 307dc409c941efbb70f42fd569f0fa279c400f35
Donor branch: feature/independent-marketplace-booking (2144dfe994d661029040fd7847a9a0cbed506fe8)
Live database: lilland-salon (tqcrorcnawcdlvscztfr), read-only catalog/function/ACL/ledger inspection.

## Scope and evidence

Compared integration and donor cash-management file trees; inspected donor API, dashboard, cashier UI, approval UI, migration/verification sources and live cash tables, constraints, indexes, RLS, RPC definitions, grants and migration ledger.

No cash or payment rows were read or modified. No tests, build, typecheck, deployment or browser acceptance were run in this sequence.

## Findings

### P1 — Cash management is absent from the integration branch

The integration branch has no donor cash API route, cash dashboard/page, cash-management UI, expense approvals/limits UI, cash receipt flow or branch-day reconciliation UI at the reviewed paths. The donor branch has a broad cash operations API and supporting UI.

The live database already has the cash foundation: drawer sessions and entries, opening requests, expense limits and approval requests, refund requests, daily reconciliation, payment receipt columns, and corresponding privileged RPCs. This is an application-source integration gap, not evidence that the live schema is missing its cash foundation.

Disposition: port in reviewed slices only after aligning with the platform capability model and the two-person reconciliation requirement below. Do not replay the cash migrations.

### P1 — Required manager fortnightly close and admin verification are not implemented

The donor workflow supports a per-shift drawer close and a daily branch reconciliation. The daily RPC allows owner/admin/manager to invoke the same operation and stores only prepared_by; the daily record has no verification status, verifier, verification timestamp, approval note or dispute state. There is no separate admin verification endpoint or UI.

This does not implement the requested control: manager prepares a fortnightly reconciliation against targets, then an administrator independently verifies it. The existing daily process must remain operational evidence, but it cannot be treated as the requested fortnightly approval.

Disposition: design a distinct fortnightly close record with immutable period boundaries, expected-versus-target totals, manager preparer, admin verifier, verified/rejected state, timestamps and reasoned variance/dispute handling. The verifier must be a different active authorized person; managers must not self-verify. Keep daily drawer close/reconciliation as source evidence and aggregate it into the fortnightly record rather than replacing it.

### P1 — Daily reconciliation calculation omits supported cash entry types

The live cash_drawer_entries.entry_type constraint allows cash_drop and adjustment in addition to payment, expense and refund. The live reconcile_branch_cash_day_for_salon RPC calculates daily expected closing using only payment inflows, expense outflows and refund outflows. It does not include cash drops or adjustments in its totals.

If those entry types are ever recorded, the saved expected closing will not represent the complete drawer ledger. There is no current donor API action for cash drops/adjustments in the inspected cash route, but the schema explicitly permits them and they must not be silently ignored by financial reconciliation.

Disposition: define sign and approval semantics for cash drops and adjustments, include all valid ledger movements in the reconciliation calculation, and reject unsupported entry types from reconciliation until their semantics are defined. Add test vectors for each direction/type.

### P1 — Daily reconciliation records can be prepared by a manager or admin, but there is no independent review

The daily RPC checks branch membership and that all drawers are closed, then snapshots totals and inserts the record plus audit event. The unique (salon_id, branch_id, business_date) constraint prevents duplicate daily records. However, both managers and admins may prepare the same reconciliation; no second-person review is enforced. The UI labels the action “Reconcile branch day”, and the admin role does not receive a separate verification action.

Disposition: separate preparation and verification permissions. A manager's prepared reconciliation should be immutable evidence awaiting admin verification; a correction should be a separately audited adjustment/revision, not an overwrite.

### P2 — Drawer opening and above-limit expense request paths have partial-commit audit gaps

In the donor API, receptionist drawer-open request creation and above-limit expense request creation are followed by notification and audit inserts issued as separate requests. Their results are not checked before returning a successful pending response. A failed audit insert can therefore leave a live approval request with no matching audit event; failed notification delivery can leave approvers unaware.

The actual approval/decision RPCs are stronger: they lock the request, prevent self-approval, validate actor role and branch, create the cash entry when approved, and write audit/notification within the database transaction.

Disposition: move request creation, audit and durable outbox event into a transactional writer. Keep the stronger decision RPCs and preserve the no-self-approval constraints.

### P2 — Service-role access can mutate historical cash records; append-only protection is not present

The cash tables have RLS enabled and direct anon/authenticated table grants revoked. The cash RPCs are SECURITY DEFINER, pin their search path and grant EXECUTE only to service_role. However, service_role has broad table privileges, and catalog inspection found no user-defined triggers on the cash tables enforcing append-only behavior.

This means historical immutability depends on trusted server code and operational discipline rather than a database-level guard. The current reviewed API does not expose a general ledger edit/delete action, but a privileged server regression could alter historical records.

Disposition: introduce a database-enforced immutable cash-entry/audit model. Corrections should be compensating entries with actor, reason, source reference and audit trail. Restrict direct UPDATE/DELETE paths for ledger history even for routine service-role application workflows; isolate exceptional repair authority.

### P2 — Daily reconciliation race has a database uniqueness guard but no serialized branch/day lock

The daily RPC checks for an existing row and then inserts. A unique index on (salon_id, branch_id, business_date) prevents two persisted reconciliations for the same day, so duplicate records cannot both commit. There is no branch/day advisory lock or explicit conflict mapping in the RPC; concurrent requests can surface a raw uniqueness error instead of a stable day_already_reconciled response.

Disposition: serialize by branch/date and map duplicate retries to a deterministic response. The same pattern should be used for fortnightly preparation and verification.

### P2 — Daily expected-cash calculation relies on first opening float and does not reconcile against the last shift count

The RPC selects the first drawer opening float for the business date and the last drawer counted close, but uses only the first float plus ledger collections/expenses/refunds to calculate expected closing. The last shift count is recorded in audit metadata, not compared as a control total. This is not automatically incorrect where float is continuously carried between sequential shifts, but the operational rule for transferring/counting float between shifts is not encoded.

Disposition: specify whether a branch float is continuous or whether each shift transfers a counted float. Validate opening float continuity against prior shift close, or explicitly record a cash handover/cash drop. Flag unexplained mismatch rather than assuming the opening float is continuous.

## Positive controls in the donor/live foundation

- One open drawer per salon/branch is enforced by a partial unique index.
- Opening requests have one pending request per branch and a no-self-approval constraint.
- Cash drawer close locks the session, calculates expected balance from its entries, records counted cash and variance, and appends an audit event transactionally.
- Cash expenses lock the drawer, check available balance, compare idempotent retry payload and append an audit event in the same transaction.
- Above-limit receptionist expense approvals are recorded separately; approval locks request and drawer, checks balance, inserts the expense entry and audit in one transaction.
- Cash refund completion locks payment and drawer, validates original branch, manager limit and physical-cash confirmation, then updates payment/appointment, writes drawer outflow, notification and audit in one transaction.
- Daily reconciliation refuses to run while any drawer remains open and has a unique branch/day constraint.
- Cash tables and salon payment ledger have RLS enabled; direct browser-role table grants are revoked. Reviewed privileged cash RPCs are SECURITY DEFINER and EXECUTE is granted to service_role only.
- The live migration ledger contains branch cash management, cash refund qualification, expense approval limits, cash commission payout drawer entries and later active-actor hardening. No cash migration replay is indicated.

## Required remediation order

1. Reconcile the donor cash route/UI against the integration branch's current auth/session/capability helpers before porting.
2. Implement the requested fortnightly manager preparation and separate admin verification workflow; preserve daily shift/day records as source evidence.
3. Correct the reconciliation formula to account for every supported drawer entry type and formalize shift float handover.
4. Make opening/expense request creation plus audit/outbox atomic.
5. Enforce append-only cash ledger semantics and compensating corrections.
6. Add deterministic idempotent conflict handling and branch/day serialization.
7. Add authenticated acceptance tests for cross-branch denial, manager/admin separation, self-verification denial, all ledger entry types, multi-shift float transfer, concurrent day/fortnight close, variance dispute, audit/outbox failure and retry behavior.

## Release boundary

- Read-only live database inspection only; no financial rows queried or changed.
- No migrations applied or replayed.
- No cash drawer, expense, refund, reconciliation or payment created.
- No production deployment, merge to main, or M-Pesa/Daraja activity.
- No test/build/typecheck/browser or authenticated financial acceptance claimed.
