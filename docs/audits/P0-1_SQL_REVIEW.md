# P0.1 — SQL-level migration review

**Review branch:** `audit/p0-1-migration-reconciliation`  
**Reviewed baseline:** `feature/salon-operations-workforce-redesign` at `d18bef9ff6c7ce64d9845231fd6453d8c996b227`  
**Prepared:** 2026-12-14

## Scope and confidence

This is a static review of migration patches and accessible source files; it is not a database execution or a proof of schema equivalence.

- Reviewed migration SQL patches: 4 from PR #1, 111 from PR #6, and 4 from PR #9.
- Also fetched and reviewed the operations-branch guest-account completion migration directly.
- Total full SQL text/patches inspected: 120 migration files.
- Twelve of the 132 manifest entries remain content-unreviewed in this pass: the seven initial baseline files whose suffixes were not exposed by the available GitHub file index, and five later operations migrations whose suffixes/content could not be fetched from the current file listing. Their metadata and known purposes are recorded in the manifest.
- The 111 PR #6 patches are a PR patch snapshot. Re-fetch and hash those exact paths at the operations baseline commit before any database run.
- No SQL was run against either Supabase project; no production/staging designation was assumed.

## Findings

### P1 — Do not apply the cash-management migration to a connected hosted project yet

`0054_branch_cash_management.sql` contains the comment: “Commit for local testing only. Do not apply to the connected hosted database yet.” The migration adds cash drawer sessions/entries, refund requests and day reconciliations; modifies payment columns and role constraints; creates multiple privileged cash RPCs; normalizes waived-deposit appointment rows; and adds an exclusion constraint preventing overlapping active appointments.

Required before it is considered deployable:

- Confirm the target database already has the required GiST operator support for the exclusion constraint and the referenced unique keys.
- Re-run the overlapping-appointment preflight against a representative disposable copy; the migration's comment says a read-only preflight found no conflicts, but that statement is not a substitute for repeatable evidence.
- Verify all four cash tables have RLS enabled, browser roles have no direct table access, and service-role function grants are exact.
- Test cashier/refund separation, no-self-approval, one-open-drawer-per-branch, payment/receipt idempotency, close/reconciliation arithmetic, and rollback.
- Confirm the one-time data normalization for waived deposits is correct for existing appointment records.

### P1 — The historical migration/ledger mismatch is a release blocker

The 14 source migrations `0001`–`0014` are absent from the prior ledger snapshot, and the reception handover migration is named differently in source and ledger. Do not replay these files or create synthetic ledger rows merely to make counts match. Compare their intended schema effects with actual catalog state on a disposable copy, then produce a migration-specific reconciliation record.

### P1 — Five new source migrations are not in the prior ledger snapshot

The guest-account completion migration plus the four Phase 3 migrations are not recorded in the prior ledger snapshot. Keep them as an explicit pending set. A source file being present is not proof that its DDL has been applied, and a ledger entry is not proof that the live schema still matches that migration.

### P2 — Privileged function review

Static scan of the 111 PR #6 migration patches identified 168 `SECURITY DEFINER` function definitions; each definition had an explicit `SET search_path` in its function header. The Phase 3 webhook, queue-claim, enqueue and appointment-status functions also use `SECURITY DEFINER` with an explicit search path and revoke execution from `PUBLIC`, `anon` and `authenticated`, granting execution to `service_role` where appropriate. The guest-signup lookup function uses `search_path = pg_catalog, public` and is executable only by `service_role`.

This is a lexical check, not a proof of safe authorization. Before release, review every privileged RPC's caller trust boundary, actor/salon/branch binding, null-role behavior, row locking, and the API route that supplies actor IDs. Also verify that the `public` schema's CREATE privilege is not available to untrusted roles and that function owners/ACLs match expectations.

### P2 — Role NULL guard depends on the follow-up migration

`0016_owner_admin_authority_hardening.sql` creates privileged membership functions using a `NOT IN` check on a nullable role variable. In SQL, a NULL comparison evaluates to NULL rather than TRUE; the guard is therefore incomplete in that file by itself. `0017_authority_null_guard.sql` recreates both functions using `COALESCE(v_actor_role,'')` and revokes direct execution from browser roles. Preserve and validate the ordered pair; do not apply 0016 alone or omit 0017 during branch reconciliation.

### P2 — Trigger/function replacements need catalog verification

The PR #6 patch scan found 18 explicit `DROP` statements. They are trigger, policy or function replacement operations (not table/column/schema drops). The QR-token migration replaces `rotate_branch_checkin_qr`; other examples drop and recreate appointment, notification, attendance and workflow triggers. Verify the final trigger/function definitions, enabled state, owners and grants after the complete sequence. In particular, the notification enqueue trigger is replaced again in the Phase 3 reliability migration.

### P2 — Phase 3 email reliability is structurally safer, but still needs acceptance tests

The four Phase 3 migrations contain several useful database-level safeguards:

- `resend_webhook_events.event_id` is a primary key, webhook processing uses `ON CONFLICT DO NOTHING`, and the event table has RLS enabled with browser-role privileges revoked.
- Delivery claim functions use `FOR UPDATE SKIP LOCKED` and clamp batch sizes, reducing duplicate concurrent worker claims.
- Appointment notifications gain a partial unique index on `event_key`; queue insertion uses conflict handling to deduplicate the same event.
- The appointment status RPC retains role/branch checks and transition/payment/timing guards, and records cancellation reasons in the transaction.

These mechanisms reduce duplicate queueing and webhook replay risk, but they do not by themselves prove exactly one email reaches a recipient. Keep PR #9 draft until all four approved acceptance tests pass against Mailpit and a disposable Supabase database: booking confirmation, cancellation with reason, duplicate prevention, and retry/recovery behavior.

### P2 — Guest-account completion lookup is narrowly scoped

`20261214120000_guest_booking_compulsory_account_completion.sql` validates a 64-character lowercase hex token hash, joins the claim and appointment on both appointment and salon IDs, and only returns unclaimed, pending and unexpired guest appointments whose payment hold is still valid. It is a `SECURITY DEFINER` function with `search_path = pg_catalog, public`, and execution is revoked from browser roles and granted to `service_role`. Verify that the token hash is never logged or returned to the client and that the signup/claim transaction consumes it exactly once.

## Cross-branch reconciliation risks

1. PR #6 is a large integration change (440 changed files, including 111 migration paths); compare it by domain and file identity, not as a single wholesale merge.
2. PR #2 includes `0012_mpesa_deposits.sql`, also included in the PR #6 migration sequence. Preserve one authoritative copy and verify the API/RPC signatures before reconciling.
3. PR #8's numeric migration filenames collide with the operations baseline. Port marketing consent/suppression and campaign delivery into the current notification architecture under fresh migration versions; do not run the two competing email stacks side by side.
4. Main still has older M-Pesa routes and `lib/mpesa/daraja.ts`; the operations branch has a salon-scoped appointment payment route and newer `lib/mpesa.ts`. The old files must not be restored without caller-by-caller analysis. The main-only marketing campaign route is a separate functionality gap to port deliberately.
5. Phase 3 is three commits behind/diverged from its operations base in the compare result. Reconcile the exact branch heads and ensure the final notification migrations are based on the reviewed operations commit before opening or updating a PR.

## Release gate

Do not deploy until all are true:

- The 132-entry manifest has exact file paths and blob hashes at the chosen source commit.
- The 14 historical baseline discrepancies and handover alias are reconciled without blind replay.
- The five new source migrations are tested on disposable fresh-install and existing-schema fixtures.
- The 0054 local-only restriction has been resolved and its preflight/tests pass.
- Catalog checks confirm expected RLS, policies, grants, function signatures/owners, triggers, constraints, indexes and sequences.
- The four Mailpit notification acceptance tests pass; PR #9 remains draft until then.
- The owner confirms which Supabase project is production and separately approves any production migration plan.

## Boundary statement

No SQL was executed. No Supabase project, existing branch, or pull request was changed. This branch contains only audit documentation.
