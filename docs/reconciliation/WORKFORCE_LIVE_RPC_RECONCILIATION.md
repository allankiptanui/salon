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


## Cross-branch workforce source reconciliation

**Branch refs inspected from GitHub on 2026-12-27.** The branch listing returned the following exact heads:

| Branch | Head | Workforce comparison result |
|---|---|---|
| `feature/inventory` | `d18bef9ff6c7ce64d9845231fd6453d8c996b227` | Contains the main workforce implementation: API routes, workforce/schedule/handover/commission UI, workforce migrations through `20261209023626`, verification SQL and `tests/workforce-integrity.test.ts`. |
| `feature/salon-operations-workforce-redesign` | `d18bef9ff6c7ce64d9845231fd6453d8c996b227` | Exact same head as `feature/inventory`; not an independent implementation candidate. |
| `security/platform-capability-remediation` | `d679b5e8ffeae2414e46d9f37cdcce64c3fc9563` | Retains the same workforce route/UI/migration baseline and adds later workforce-specific hardening migrations and test evidence described below. |
| `phase-3-notifications-hardening` | `4ef87b1706e14958004b2632203fd312285cc4c8` | Workforce files are present, but comparison against the shared workforce head is focused on notification transport/webhook reliability; no later workforce-specific migration was identified in its delta. |
| `integration/full-reconciliation` | `6a2e5dbb9860cf4b5bd095f957e0b225f064bcb3` | Contains reconciliation reports and a small workforce scheduled-transition source-contract test, but not the workforce API routes, workforce UI, or workforce migration chain. It is not yet a complete workforce integration branch. |

### Relationship between the branches

- `feature/inventory` and `feature/salon-operations-workforce-redesign` point to the identical commit. Treat them as one source snapshot, not two independently corroborating branches.
- `phase-3-notifications-hardening` is a notification-focused branch relative to that shared snapshot. Its delta should not be treated as a newer workforce implementation.
- `security/platform-capability-remediation` is the strongest workforce source candidate among the inspected heads because it retains the baseline and adds three relevant migration files: `20261220113212_commission_idempotency_conflict_hardening_v1.sql`, `20261220113222_commission_idempotency_coalesce_expression_fix_v1.sql`, and `20261220122302_workforce_active_appointment_clockout_and_early_start_guards_v1.sql`. It also adds `tests/commission-idempotency.test.ts` and sequence 39/53 review evidence.
- GitHub compare reports that the security branch and shared workforce head have diverged from a common ancestor; this is not a safe whole-branch merge instruction. The comparison includes extensive marketplace, platform-owner, subscription and other changes outside workforce. Port only reviewed workforce-specific commits/files after dependency and live-ledger checks.

### What the later workforce migrations actually improve

1. **Commission adjustment/payout idempotency:** the later SQL strengthens payload matching for reused idempotency keys, locks the relevant financial records, checks duplicate payout targets within the salon, and keeps payout ledger, cash-drawer, audit and notification effects in one transaction. Execution is restricted to service_role (plus postgres owner). A follow-up migration corrects the generated function definition's COALESCE qualification. These changes improve adjustment/payout replay integrity; they do not implement the missing transactional commission-approval route identified above, nor do they make tip payout idempotent.
2. **Scheduled clock-out and early-start transitions:** the later SQL prevents automatic clock-out while a service/appointment remains active, calculates clock-out using the later service end, and revalidates profile, membership, staff branch and branch activity before transitioning an approved early-start request. Blocked transitions are sent to review with audit evidence.
3. **Tests/evidence:** the security branch adds source-contract tests for commission idempotency and a sequence 53 report describing a rollback-only live probe and CI evidence. These are stronger evidence than the baseline branch alone, but the sequence 53 report explicitly says no authenticated/cron E2E was possible for inactive identities or active appointments. The test file is source-contract testing, not proof of every runtime concurrency or authorization scenario.

### Reconciliation decision

**Preferred workforce source baseline: `security/platform-capability-remediation`, but only as a selective source donor—not as a branch to merge wholesale.**

Preserve the shared baseline workforce modules, then selectively retain the three workforce-specific hardening migrations and associated tests/docs after reviewing their dependency order and checking their exact live migration-ledger status. Do not replay them against live Supabase: this report's branch comparison is not migration authorization, and the earlier live audit already established that source history and the 249-row live ledger are not fully aligned.

The security branch is not yet a complete or defect-free workforce solution. The live branch-mismatch defect in attendance actions and overtime approval-duration defect remain. The API tip reconciliation/payout and commission approval paths still require transactional remediation; tip idempotency is still absent. Handover immutability also remains unresolved. These gaps are not closed merely because the security branch is the most complete source candidate.

### Porting order and blockers

1. Recover and reconcile the exact source migration history/dependencies for the three later workforce migrations against the live schema and migration ledger.
2. Port and review the scheduled-transition guard migration and its tests as a discrete unit; separately validate its cron behavior and appointment edge cases.
3. Port and review commission adjustment/payout idempotency hardening as a discrete unit; add real database concurrency and conflicting-payload tests.
4. Implement the still-missing attendance branch binding, overtime start policy, transactional tip actions, transactional commission approval and immutable handover correction workflow.
5. Restore the workforce routes/UI into `integration/full-reconciliation` only after API dependencies, role/branch authorization and migration ordering are reconciled.
6. Run unit, typecheck, build, SQL verification and authenticated browser acceptance in an approved disposable/test environment before release consideration.

No branch was merged, no application source code was changed, no migration was applied, and no deployment occurred during this comparison. GitHub branch metadata, tree listings, commit comparisons and selected source files were inspected. This was not a test run; it does not establish that the branch builds or passes runtime acceptance.
