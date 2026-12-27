# P0.1 migration and ledger audit — reconciliation update

**Target branch:** `integration/full-reconciliation`  
**Historical audit source:** `audit/p0-1-migration-reconciliation`  
**Current source snapshots checked:** operations `d18bef9`, Phase 3 `4ef87b1`, security `d679b5e`  
**Mode:** Git/source inspection only. No live Supabase connection or SQL execution.

## Executive decision

The historical P0.1 audit is useful evidence, but it is a December 14–15 snapshot and must not be treated as a current live migration ledger. Its central safety rule remains correct: do not infer that a migration should be applied merely because its filename is absent from a ledger, and do not synthesize migration-history rows to make counts match.

The current integration work must use a verified live schema/ledger snapshot from the existing `lilland-salon` project before any migration plan is finalized. That check has not been performed in this reconciliation pass. No live migration action is authorized.

## Fresh source-tree reconciliation

The current inspected Git tree snapshots contain:

| Branch snapshot | Migration files | Key observations |
|---|---:|---|
| `feature/salon-operations-workforce-redesign` at `d18bef9` | 129 | Includes inventory foundation and guest-account completion migration. |
| `phase-3-notifications-hardening` at `4ef87b1` | 132 | Adds the four Phase 3 notification migrations to the operations source set. |
| `security/platform-capability-remediation` at `d679b5e` | 250 | Contains the cash-management migration and extensive later security, marketplace and subscription migrations; does not contain the guest-account completion migration. |

These are source-tree counts, not counts of unapplied migrations. The historical P0.1 manifest's 128/132 counts were prepared against a different inventory of paths and should be refreshed against exact chosen commit SHAs before a release candidate is assembled.

## P0.1 findings that remain binding

### 1. Historical baseline and ledger mismatch

The December 14 audit reported:
- 14 numbered source migrations (`0001`–`0014`) absent from the then-observed migration ledger;
- a reception-handover source filename whose ledger name differed;
- five source migrations not present in that earlier ledger snapshot;
- 113 migration-history records in the prior read-only snapshot of project ref `tqcrorcnawcdlvscztfr`.

These are historical observations, not current status. The old report explicitly said that the migration ledger's version timestamps did not always match source filename prefixes. Therefore:
- do not replay `0001`–`0014` as a block;
- do not rename source migrations to match old ledger labels;
- do not insert synthetic history records;
- do not assume a matching ledger row proves that the current schema still matches the original SQL.

The prior report also noted that project `btbifhstsaqcyvwpdozg` had zero migration records in that snapshot. It was not classified as production or staging. Do not use it as a migration target.

### 2. Cash-management migration remains explicitly restricted

The source preamble of `0054_branch_cash_management.sql` still states: “Commit for local testing only. Do not apply to the connected hosted database yet.”

The migration adds cash drawers/entries, refund requests and day reconciliation, modifies payment and role constraints, creates privileged RPCs, normalizes existing waived-deposit appointments, and adds an exclusion constraint for overlapping active appointments.

The security branch also contains this migration file. Its presence on a newer branch does not revoke the explicit local-only restriction or establish that it has been applied safely to the live project.

Before considering it deployable, require:
- a fresh read-only live catalog/ledger snapshot;
- a disposable copy with representative appointment/payment data;
- a repeatable preflight for the exclusion constraint and any required GiST support;
- validation of cash/refund separation, no-self-approval, drawer uniqueness, idempotency, reconciliation arithmetic and rollback;
- review of RLS, direct table privileges, function owners and EXECUTE grants;
- proof that the waived-deposit normalization affects only the intended rows.

Treat cash management as a separate release gate, not as an incidental part of the general branch merge.

### 3. Privileged functions need semantic review, not only lexical checks

The old audit found explicit `SET search_path` declarations on the scanned SECURITY DEFINER functions. That is a useful hygiene check, not proof of safe authorization.

For every privileged function in the selected migration set, verify:
- actor identity is derived from trusted claims or an authenticated server boundary;
- supplied salon, branch, user and resource IDs are cross-checked;
- NULL role/authority cannot bypass guards;
- row locks and idempotency prevent races and replay;
- browser roles have no unintended EXECUTE or direct table privileges;
- function owner, search_path, RLS behavior and grants are correct.

The old audit specifically identified the ordered dependency between `0016_owner_admin_authority_hardening.sql` and `0017_authority_null_guard.sql`. Do not separate those changes or assume the earlier function definitions are safe without the follow-up null guard.

### 4. Notification and marketing findings need refreshed execution evidence

The historical reports disagree on PR #9 readiness and test evidence:
- one P0.1 update records PR #9 as Ready for review and describes a passing CI run;
- the later P0.2 branch report says the real database-backed workflow had no manual run on the inspected head and recommends keeping it draft;
- the P0.2 pull-request report says a CI run passed and describes the acceptance cases as exercised, while distinguishing Mailpit transport evidence from external Resend deliverability.

These statements refer to different snapshots/workflows and are not interchangeable. The current acceptance status must be established from the exact Phase 3 head and its current workflow runs before the notification branch is considered accepted. Tests existing in source are not execution evidence.

The PR #8 marketing code must still be ported selectively. Its numbered `0008`/`0009` migrations conflict with the established tenant/rate-limit numbering, and its inline-send/webhook path must not be reintroduced alongside the queue-based notification architecture.

## Updated disposition matrix

| Item | Current disposition |
|---|---|
| Numbered historical migrations `0001`–`0014` | **Do not replay**; map against live schema and exact historical SQL first. |
| Handover migration source/ledger alias | **Reconcile by exact SQL identity and catalog state**; do not rename or duplicate. |
| `0054_branch_cash_management.sql` | **Hold from hosted use** until its explicit local-only restriction is resolved through separate acceptance. |
| Operations migrations after the verified common baseline | **Review by exact source SHA and object delta**; no bulk replay. |
| Four Phase 3 notification migrations | **Pending exact-head acceptance verification**; preserve as a separate forward-only layer. |
| PR #8 marketing migrations/routes | **Selective port only**, fresh migration versions and existing queue/webhook architecture. |
| Security/platform migrations | **Use as authorization baseline**, but reconcile each migration against live ledger/schema before applying. |
| Guest-account completion migration | Present on operations/Phase 3 source snapshots, absent from security snapshot; reconcile its function and API dependencies before integration. |

## Required next steps

1. Obtain a fresh read-only migration ledger from `lilland-salon`, including version, name and timestamp, and export exact applied SQL/provenance where available.
2. Capture the live schema catalog for all objects affected by candidate migrations: relations, columns, constraints, indexes, policies, grants, functions, triggers, extensions and sequences.
3. Build a three-way migration identity map: source path + blob SHA, ledger version/name, and observed catalog state. Classify each as applied-and-matching, applied-but-drifted, absent-and-safe-to-apply, or unresolved.
4. Reconcile the security branch's 250 migration files against the live ledger without assuming the entire branch is pending.
5. Keep `0054` and the Phase 3 notification acceptance workflow as separate gates.
6. Only then prepare an ordered forward-only migration package for the integration branch. Use the existing database and do not reset it or replay the full directory.

## Explicit boundary

This update was prepared from repository source and historical audit documents only. It did not connect to Supabase, inspect current live schema or ledger, apply SQL, modify a database, change a pull request, merge source code, or deploy an application.
