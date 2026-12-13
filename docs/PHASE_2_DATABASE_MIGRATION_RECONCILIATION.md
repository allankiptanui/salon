# Phase 2 — Supabase Migration Reconciliation Snapshot

**Read mode:** Metadata and catalog queries only  
**Project:** Existing Supabase project  
**Snapshot:** 7 December 2026, approximately 20:10 Africa/Nairobi  
**No database writes were issued by the assistant.**

## Migration ledger

- Recorded migration count: **75**
- Latest recorded version: `20261207171533`
- Latest eight recorded versions:
  - `20261207164951`
  - `20261207164957`
  - `20261207165049`
  - `20261207165212`
  - `20261207170629`
  - `20261207170745`
  - `20261207170754`
  - `20261207170808`
  - `20261207171533`

The migration ledger's `name` field maps all eight entries to SQL source files present in the inspected Git tree, but the recorded `version` timestamp does not match the source filename prefix. The current mapping is:

| Recorded version | Ledger name | Git source |
|---|---|---|
| `20261207164951` | `0055_customer_family_profiles` | `supabase/migrations/0055_customer_family_profiles.sql` |
| `20261207164957` | `0056_scheduled_finish_overtime_calculation` | `supabase/migrations/0056_scheduled_finish_overtime_calculation.sql` |
| `20261207165049` | `0057_workforce_breaks_and_attendance_reconciliation` | `supabase/migrations/0057_workforce_breaks_and_attendance_reconciliation.sql` |
| `20261207165212` | `0058_staff_time_off_and_booking_blocks` | `supabase/migrations/0058_staff_time_off_and_booking_blocks.sql` |
| `20261207170629` | `0059_staff_transfer_approval_workflow` | `supabase/migrations/0059_staff_transfer_approval_workflow.sql` |
| `20261207170808` | `0060_enforce_staff_transfer_effective_date` | `supabase/migrations/0060_enforce_staff_transfer_effective_date.sql` |
| `20261207171533` | `phase_g_incident_escalation_details` | `supabase/migrations/20261207240000_phase_g_incident_escalation_details.sql` |
| `20261207170745` | `atomic_walkin_queue_transitions` | `supabase/migrations/20261207234000_atomic_walkin_queue_transitions.sql` |
| `20261207170754` | `return_overtime_review_status` | `supabase/migrations/20261207235000_return_overtime_review_status.sql` |

This is a version-prefix convention mismatch, not missing SQL source. The ledger names and source files provide a one-to-one mapping. Before using the standard Supabase CLI migration workflow, confirm how the project tooling interprets these custom version/name pairs; do not rename files or replay migrations merely to make timestamps look aligned.

## Live catalog checks

| Object | Read-only result |
|---|---|
| `transition_walkin_queue_entry(uuid,uuid,uuid,text)` | Present |
| Queue transition execute: `service_role` | Allowed |
| Queue transition execute: `anon` / `authenticated` | Denied |
| `review_staff_overtime_with_status_for_salon(uuid,uuid,uuid,text,text)` | Present |
| Overtime review execute: `service_role` | Allowed |
| Overtime review execute: `anon` / `authenticated` | Denied |
| `staff_transfer_requests` | Present |
| `manager_requests` RLS | Enabled; direct anon/authenticated SELECT denied; service_role SELECT allowed |
| Staff transfer table RLS | Enabled |
| Staff transfer table SELECT: `anon` / `authenticated` | Denied |
| Staff transfer request/review RPCs | Present; service-role only |

## Pending migration not yet present in live schema

- `supabase/migrations/20261207241000_atomic_manager_request_audit.sql`
- Its RPCs `submit_manager_request_for_salon(...)` and `update_manager_request_for_salon(...)` were absent in the latest read-only catalog check.
- The manager-request API returns HTTP 503 until these RPCs exist; it does not fall back to non-transactional inserts/updates.
- Do not add a migration ledger record manually or claim this migration is applied before the functions and grants are verified.

## Required reconciliation procedure

1. Export or retrieve the exact SQL applied for each of the eight recorded versions.
2. Compare each applied SQL body with the migrations currently in Git.
3. Preserve the verified ledger-name-to-source-file mapping above in the repository documentation.
4. Confirm how the existing migration tooling handles version/name pairs whose timestamp prefix differs from the source filename.
5. Check for duplicate DDL, changed function signatures, policy changes and grants before running any migration command.
6. Only after tooling behavior is confirmed, decide whether any unapplied migrations remain.
7. Do not delete migration records, rename versions, reset the database, or replay the migration directory as a shortcut.

## Operational boundary

The assistant only queried PostgreSQL catalogs and migration metadata. It did not apply, alter, drop or repair any database object, change project settings, rotate credentials, or trigger deployment.

The new source migrations in Git remain the canonical code review artefacts. Keep deployment and M-Pesa on hold until local acceptance and migration reconciliation are complete.
