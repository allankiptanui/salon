# Workforce and Operations Reconciliation Review

**Reviewed source:** `feature/salon-operations-workforce-redesign` / `feature/inventory` / `integration/phase3-notifications-reconciled` shared snapshot `d18bef9ff6c7ce64d9845231fd6453d8c996b227`, with matching workforce paths cross-checked on `security/platform-capability-remediation`.  
**Destination:** `integration/full-reconciliation`  
**Review type:** source and migration inspection only.

## Executive assessment

The workforce feature set is broad and has a useful operational model: one attendance ledger for workforce roles, branch-aware manager/receptionist schedules, break requests and correction workflows, explicit overtime approval, time-off review, tip/commission ledgers and reception handovers. Several critical database routines are restricted to `service_role`, while the application routes derive actor and salon identifiers from the authenticated session.

The subsystem is not yet ready to merge as-is. This review identified material branch-context and financial/audit integrity issues, plus gaps in runtime acceptance evidence. The findings below are source-level; no tests or database operations were executed.

## Scope inspected

- `lib/salon/workforce.ts` and `tests/workforce-integrity.test.ts`
- `app/api/v1/salon/workforce/route.ts`
- `app/api/v1/salon/workforce-schedules/route.ts`
- `app/api/v1/salon/reception/handovers/route.ts`
- `app/app/[role]/workforce/page.tsx`
- `app/app/[role]/workforce-schedules/page.tsx`
- `app/app/[role]/schedule/page.tsx`
- Break, early-start, attendance-correction, overtime, multi-role scheduling and reception handover migrations
- `supabase/verification/workforce_overtime_lifecycle_verification.sql`

## Positive controls to retain

1. **One attendance ledger:** manager/receptionist attendance extends the existing staff time-entry model instead of creating a second attendance source of truth.
2. **Branch assignment checks:** session routes check branch access; database routines check active Salon membership, staff profile or branch assignment, and branch/salon association.
3. **Server-side write boundary:** attendance, overtime, early-start and several review RPCs are revoked from browser roles and granted to `service_role`; the server routes supply the authenticated session actor.
4. **Attendance integrity:** open-shift uniqueness, overlapping time-entry exclusion logic and row locks reduce duplicate/concurrent punches.
5. **Break governance:** two planned breaks with a combined 40-minute allowance, 20/40-minute options, break-extension requests, emergency exceptions and correction review.
6. **Overtime governance:** overtime is tied to a completed scheduled shift, approval is role-tiered, manager overtime requires admin/owner approval, and excess actual time is escalated.
7. **Nairobi time semantics:** recurring schedules and daily attendance calculations use `Africa/Nairobi`.
8. **Shift schedules:** `workforce_schedules` uses a branch-aware exclusion constraint and one-shift-per-weekday uniqueness for manager/receptionist schedules.
9. **Time-off controls:** date-range limits, overlap checks and appointment conflict checks are implemented in the request/review RPC path.
10. **Sensitive UI scoping:** workforce pages scope staff to their own records and management to assigned branches; staff appointment schedule is limited to their own appointments.

## Findings

### P1 — Attendance RPC does not bind an open shift to the requested branch

**Files:**  
- `supabase/migrations/20261208214621_workforce_early_start_break_policy.sql` — final `record_workforce_time_for_salon(...)` implementation  
- `app/api/v1/salon/workforce/route.ts` — clock/break action dispatch

The SQL routine validates that `p_branch` is an active branch and that a manager/receptionist has an active assignment there. However, its `clock_out`, `break_start` and `break_end` paths select the open time entry by `salon_id + staff_id` and do not assert `v_entry.branch_id = p_branch`. A multi-branch manager/receptionist can therefore submit a clock-out or break action while operating under another assigned branch context; the time entry is mutated while audit metadata and some notifications use the supplied branch.

**Required correction:** after locking the open entry, require its recorded `branch_id` to equal `p_branch` for all shift-scoped actions. Ensure break records, audit metadata and notification recipients use the entry's authoritative branch. Add cross-branch negative tests for clock-out, break start and break end.

### P1 — Tip and commission actions are not atomic with their audit records

**File:** `app/api/v1/salon/workforce/route.ts`

The `tip_reconcile` / `tip_payout` and `commission_approve` paths update financial ledger rows directly through the service-role client, then insert notifications and audit rows separately. In the tip path, an audit insertion failure is logged and the API still returns success. The commission-approval path does not check the notification or audit insert result at all. A financial state transition can therefore succeed without a durable corresponding audit event.

**Required correction:** move each state transition, audit event and required notification/outbox record into one SECURITY DEFINER transaction or a single database RPC. Fail the transition if the required audit insert fails. Keep idempotent state predicates and branch checks in SQL, not only in the route.

### P1 — Overtime duration includes time before approval

**Files:**  
- `supabase/migrations/20261208142157_scheduled_shift_auto_clockout_overtime_lifecycle.sql`
- `supabase/migrations/20261209023626_workforce_multi_role_schedules.sql`

The lifecycle migration sets `overtime_started_at` at request creation. The review RPC later sets `approved_at`, but `finish_staff_overtime_for_salon` calculates actual minutes as `now() - overtime_started_at`. If approval is delayed, time spent waiting for approval is included in payable/recorded overtime even though the request was still pending.

**Required decision and correction:** define whether overtime begins at request time or approval time. If work may only begin after approval, set the effective start timestamp atomically on approval and calculate actual duration from that timestamp. If policy intentionally pays from request time, document that rule and test delayed approval explicitly. Do not silently mix request, approval and actual-work timestamps.

### P2 — Reception handovers have no durable audit or append-only control

**Files:**  
- `supabase/migrations/20261207200713_reception_shift_handover_log.sql`
- `app/api/v1/salon/reception/handovers/route.ts`

The handover table has RLS enabled and direct browser privileges revoked, which is good. But the migration grants `service_role` SELECT and INSERT, and the API performs acknowledgement as a direct UPDATE. There is no trigger or transactional audit write in the reviewed migration/route. The UI says the closed-till variance is included in the audit trail, but the reviewed code only copies the variance into the handover row.

**Required correction:** implement a single authenticated server-side RPC for create/acknowledge, enforce branch scope and non-self-acknowledgement in SQL, and append an immutable audit event in the same transaction. If handover edits are not allowed, reject UPDATE/DELETE except for the acknowledgement transition.

### P2 — Schedule model disallows overnight shifts and multiple shifts per weekday

**Files:**  
- `supabase/migrations/20261209023626_workforce_multi_role_schedules.sql`
- `app/api/v1/salon/workforce-schedules/route.ts`

The table requires `end_time > start_time` and has a unique index on `(salon_id,user_id,weekday)`. This means no overnight shifts and no split shifts at different times/branches on the same weekday. This may be an intentional v1 simplification, but it must be a confirmed product rule; otherwise the constraint will reject valid operating patterns.

**Required decision:** confirm that manager/receptionist schedules are strictly one daytime shift per weekday. If not, replace the uniqueness rule with overlap-only exclusion and model overnight intervals across calendar dates.

### P2 — Auto-clockout and early-start workers need operational acceptance, not only catalog checks

**Files:**  
- `supabase/migrations/20261208142157_scheduled_shift_auto_clockout_overtime_lifecycle.sql`
- `supabase/migrations/20261208214621_workforce_early_start_break_policy.sql`
- `supabase/migrations/20261209023626_workforce_multi_role_schedules.sql`
- `supabase/verification/workforce_overtime_lifecycle_verification.sql`

The migrations register minute-level `pg_cron` jobs for scheduled shift closure and early-start transition. The verification SQL checks that the cron job exists and is active and checks selected function privileges; it does not demonstrate successful processing, retry behavior, missed-run recovery, overlapping worker invocations, alerting or rollback. Applying these migrations changes scheduler state, not just schema.

**Required correction:** add disposable-database tests for due/not-due shifts, open breaks at scheduled end, early-start transition, already-open shift conflict, concurrent worker execution, worker failure/retry, overtime actuals and notification/audit atomicity. Add an operational runbook for job health, alerting, safe disable/rollback and replay.

### P2 — Workforce read paths and high-volume limits need explicit pagination

The workforce page fetches up to 500 rows for attendance/overtime/tips/commission and 300 rows for some request types, then displays the returned slice. This is bounded, but it can silently omit older unresolved or important records once a branch exceeds the limit. Use status-aware queues and cursor pagination, with explicit indication that additional records exist.

## Reconciliation disposition

- Use the workforce implementation as a feature reference, not as a merge-ready patch.
- Retain the attendance ledger, break governance, branch-aware schedule concept, time-off workflow and role-tiered overtime approval.
- Fix branch binding in attendance RPC before integrating workforce routes.
- Replace direct tip/commission writes with transactional, audited RPCs.
- Resolve overtime start-time policy before payroll acceptance.
- Add audited append-only handover operations.
- Confirm the one-shift-per-day/no-overnight constraint as an explicit product rule.
- Treat cron migrations as operational changes requiring separate scheduler review and acceptance.
- Preserve existing Salon role/membership and branch assignment model; do not create new global roles for workforce.

## Verification boundary

This report reflects source inspection only. The Vitest suite, SQL verification, browser workflows, cron execution, authenticated authorization tests and live Supabase catalog/ledger checks were not run. No functional source code, live database, cron job or production deployment was changed.
