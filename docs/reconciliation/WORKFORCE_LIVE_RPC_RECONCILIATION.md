# Workforce live RPC reconciliation

**Target:** live Supabase project `lilland-salon` (`tqcrorcnawcdlvscztfr`)  
**Branch:** `integration/full-reconciliation`  
**Method:** read-only catalog inspection of live function definitions, ACLs, table grants, RLS flags and triggers. No SQL was applied and no rows were changed.

## Executive result

The live database confirms that the earlier workforce source audit identified real remaining issues. Some controls are stronger than a simple source-level reading suggests: workforce write functions are SECURITY DEFINER and restricted to postgres/service_role; commission adjustment and payout paths write their audit records in the same database transaction; commission accrual is performed by an appointment-completion trigger. The following defects remain in the live definitions.

## Confirmed live gaps

### P1 — attendance actions do not bind the open entry to the requested branch

Both live overloads of `public.record_workforce_time_for_salon` are SECURITY DEFINER and executable only by postgres/service_role. The seven-argument definition validates that the actor has an active membership, is acting on their own staff identity, and is assigned to the supplied branch (for staff, via active staff profile; for manager/receptionist, via active branch assignment).

However, the `clock_out`, `break_start`, and `break_end` branches select the open `staff_time_entries` row by salon + staff + open status. They do not also require `v_entry.branch_id = p_branch`. A user assigned to multiple branches can therefore submit an action in one branch context against an open attendance entry belonging to another branch. The final audit row records the supplied branch, not necessarily the entry's branch.

**Required correction:** after locking the open entry, reject unless its salon, staff and branch match the request context; use the locked entry's branch in audit/notifications. Add cross-branch negative tests for clock-out, break start and break end.

### P1 — approved overtime duration still starts at request creation

The live `submit_staff_overtime_for_salon` inserts `overtime_started_at = now()` when the request is submitted. The live review function records `approved_at` when approval occurs, but does not reset the start timestamp. `finish_staff_overtime_for_salon` calculates actual minutes as `now() - overtime_started_at`.

Consequently, the elapsed time spent waiting for approval is included in actual overtime. This confirms the source-level finding; it is not corrected in the live database.

**Required correction:** define and persist the actual overtime start according to the approved policy (normally approval time or a separately verified actual-work start), and calculate duration from that field. Preserve any pre-approval work only where it has been explicitly authorized and independently evidenced. Add tests where approval is delayed and where the recorded work interval differs from request submission.

### P2 — reception handover audit is transactional but not immutable

The live `reception_shift_handovers` table has RLS enabled and no direct anon/authenticated table grants; postgres and service_role have table privileges. Its trigger `reception_shift_handover_audit_trigger` invokes `audit_reception_shift_handover()` after INSERT and after updates of `acknowledged_by, acknowledged_at`. The trigger writes an audit_logs row for creation and acknowledgement, so those two audited actions are atomic with the row mutation.

The table is not protected by an append-only trigger. Service-role writes can update other handover fields or delete rows without this audit trigger producing a corresponding event. RLS is enabled but not forced; service_role bypasses RLS regardless.

**Required correction:** expose narrowly scoped transactional handover create/acknowledge operations, validate actor/branch membership inside the trusted boundary, reject mutation of recorded handover facts, and make corrections append-only with explicit audit events. Do not treat RLS alone as protection from service-role mistakes.

## Controls confirmed in live database

- Workforce write RPCs inspected are SECURITY DEFINER and have EXECUTE ACLs limited to postgres/service_role; anon/authenticated do not have EXECUTE on these RPCs.
- Attendance and overtime tables have RLS enabled. The inspected attendance/overtime tables do not grant direct application-role table writes; their privileged writes are through trusted server-side paths.
- The appointment-completion commission accrual trigger writes commission ledger rows as part of the appointment update transaction.
- `record_staff_commission_adjustment_for_salon` validates active membership and profile suspension/deletion, restricts managers to assigned branches, uses an advisory transaction lock for idempotency, and writes the audit row in the same transaction as the pending adjustment.
- `record_staff_commission_payout_for_salon` restricts payouts to admin/owner, uses an advisory transaction lock, records the payout, updates the ledger/adjustment, writes cash-drawer entries where applicable, and writes the audit event in one transaction. This corrects the broad concern that all commission operations necessarily use separate application-level audit writes.
- These findings do not prove the API callsites derive `p_actor` from a verified request identity. The functions accept actor UUID parameters and are service-role-only, so backend callsite review remains necessary to rule out actor spoofing/confused-deputy behavior.

## Still source/API-level, not resolved by this database inspection

- Tip recording in `app/api/v1/salon/workforce/route.ts` was previously found to update records through the service-role client and write audit/notifications separately. The inspected live function inventory did not expose a dedicated tip transactional RPC. Recheck the current API route and its exact table mutations before declaring this fixed.
- Workforce UI pagination limits (500 attendance/overtime/tip/commission rows and lower limits on some request queues) are application concerns, not resolved by database catalog inspection.
- Schedule model restrictions around overnight shifts and multiple shifts per weekday remain application/schema design questions.
- Cron job execution, retries, missed-run recovery and concurrency were not validated in this pass.

## Verification boundary

This report is a live-definition/ACL inspection, not an execution test. No function was invoked with test data. No RLS policy behavior was simulated. No migrations, data writes, deployments, browser acceptance, typecheck, build or automated tests were run. The fixes above remain unimplemented and require separate review before any live database change.


## Application/API callsite reconciliation (source branch review)

**Source examined:** `feature/inventory`, workforce route blob `c1683e6ce564586e3580d52f95664e2b64a270f2`; session helper blob `a5e8db1c4e115d1c473c2500c2035d72c50e674d`; admin client blob `3cb39114e6572c5b795216f3b90586916256fed0`. These are source-branch findings, not proof that the files are present in `integration/full-reconciliation`.

### Authentication and actor provenance — positive control

The route calls `authed()` before processing the action. `authed()` calls `getSession()`; `getSession()` obtains the subject from Supabase `auth.getClaims()`, then verifies the profile is active and not suspended/deleted and resolves active salon membership and branch assignments from the database. It does not accept a browser-supplied actor ID or role. The route supplies `g.s.userId` and `g.s.salonId` to privileged RPCs.

The service-role client is explicitly server-only and its module comment requires explicit authorization and tenant/record scoping at every callsite. This is a meaningful positive control. It does not make direct service-role writes atomic or audited automatically.

### P1 — tip reconciliation and payout are non-atomic with audit

For `tip_reconcile` and `tip_payout`, the route:
1. reads the tip scoped to the active salon;
2. checks manager branch assignment (admins can act salon-wide);
3. updates `appointment_tips` with an expected-status predicate;
4. separately inserts a notification;
5. separately inserts the audit log.

The update can succeed while either later insert fails. Both failures are logged and the API still returns success. This leaves a committed financial/status transition without a guaranteed audit event and may omit staff notification.

**Required correction:** replace the sequence with a transactional SECURITY DEFINER RPC or equivalent single database transaction. Derive actor from request-bound verified claims at the trusted boundary where feasible; validate role and branch there; update tip, audit, and notification/outbox atomically. Add fault-injection tests proving an audit failure rolls back the status transition.

### P1 — commission approval bypasses the transactional commission RPC path

The route's `commission_approve` action reads the ledger row, checks salon and manager branch scope, checks status = accrued, then directly updates the commission ledger using the service-role client. Notification and audit inserts are separate calls, their errors are ignored, and the route returns success regardless.

This differs from the live payout and adjustment RPCs, which the database inspection confirmed write audit records in the same transaction. The approval transition has no equivalent atomic guarantee in this route.

**Required correction:** implement a transactional commission-approval RPC with in-database role, branch, active-profile, state-transition, and self-approval rules; atomically write approval, audit, and notification/outbox. Ensure the API cannot mutate the ledger directly.

### P1 — tip payout lacks a durable idempotency key

The tip action schema accepts only a tip ID for reconciliation/payout. The route uses an expected-status conditional update, which protects against a simple duplicate transition, but it does not persist a caller-supplied idempotency key or a durable request/result record. Retries after an uncertain response cannot be reconciled as robustly as the commission payout flow.

**Required correction:** add durable idempotency keyed by salon, actor, operation and request key, with payload conflict detection and a stored result. Do not rely only on expected-status updates for financial command replay safety.

### Branch-scope assessment

The route applies branch scope to manager tip and commission-approval actions using the branch ID on the target row and the session's active `branchIds`. The corresponding live database table ACLs restrict direct application-role writes; the route's service-role client therefore makes these application checks security-critical. For stronger defence in depth, move those checks into the transactional database functions rather than leaving them only in the route.

### Reconciliation boundary and next actions

The reviewed source branch includes the workforce route, while the same path was not found on `integration/full-reconciliation` at the time of this check. Therefore these are candidate port/remediation findings, not claims that the integration branch already contains the route. Before porting, compare the exact source commit against the intended current workforce branch and review every callsite of the relevant RPCs.

No source files were changed in this pass. No tests, typecheck, build, browser acceptance or live writes were run. The previously identified live attendance branch mismatch, overtime timing defect, and handover mutability gap remain separate database-level blockers.
