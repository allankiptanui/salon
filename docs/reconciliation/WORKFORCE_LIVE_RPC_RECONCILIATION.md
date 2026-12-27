

## Revalidation addendum — 2026-12-27

This addendum supersedes earlier statements in this report that treated the live attendance branch mismatch as unresolved or not conclusively established. A fresh read-only query of the current live 7-argument `record_workforce_time_for_salon` definition confirms that `clock_out`, `break_start`, and `break_end` select the open entry by salon and staff without constraining `branch_id = p_branch`. The supplied branch is validated before the action, but the locked row's branch is not checked. Treat this as a confirmed live P1 defect.

The fresh definition review also confirms the overtime timing defect: `submit_staff_overtime_for_salon` stamps `overtime_started_at` at request submission; `review_staff_overtime_with_status_for_salon` stamps `approved_at` but leaves the start unchanged; `finish_staff_overtime_for_salon` measures from `overtime_started_at`. The reconciliation trigger also calculates from the same original start timestamp. Approval wait therefore remains included unless the product policy explicitly intends it.

### Tip and commission source path confirmation

The reviewed workforce API route blob `c1683e6ce564586e3580d52f95664e2b64a270f2` was fetched from source commit `d18bef9ff6c7ce64d9845231fd6453d8c996b227`. It confirms:
- Tip reconcile/payout directly update `appointment_tips`, then separately attempt notification and audit inserts. Both failures are logged and the API still returns success.
- Commission approval directly updates `staff_commission_ledger`, then separately attempts notification and audit inserts; those outcomes are not used to roll back the approval.
- Tip payout accepts no durable idempotency key.
- Commission payout itself uses the transactional database RPC, so the concern is specifically commission approval and tip actions, not every commission operation.

The live catalog shows RLS enabled on the inspected workforce tables. The selected tables returned no rows from `pg_policies`; `appointment_tips` has anon/authenticated table ACL entries but no matching policies in that catalog result. Privileged server routes use service_role and must enforce authorization themselves.

### Handover and scheduler recheck

The live handover trigger fires after INSERT and after updates of only `acknowledged_by, acknowledged_at`; it writes audit events for creation and acknowledgement. No append-only mutation guard was found among the table's user-defined triggers. The table ACL is limited to postgres/service_role. Changes to other handover facts or deletion are not covered by this audit trigger.

The `cron.job` lookup for jobs whose job name or command contains `workforce` returned no rows. This does not establish that no scheduled workforce job exists under another name or through an external scheduler. Runtime execution, retries and recovery remain unverified.

### Scope and status

This addendum is based on read-only live catalog queries and a source file fetched by exact commit SHA. No database writes, migrations, source-code changes, tests, typecheck, build, browser acceptance or deployment were performed. The findings are not fixed.