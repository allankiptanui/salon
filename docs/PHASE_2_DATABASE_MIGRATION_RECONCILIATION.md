# Phase 2 — Supabase Migration Reconciliation Snapshot

**Read mode:** Metadata and catalog queries only  
**Project:** Existing Supabase project  
**Snapshot:** 7 December 2026, approximately 20:10 Africa/Nairobi  
**No database writes were issued by the assistant.**

## Migration ledger

- Recorded migration count: **74**
- Latest recorded version: `20261207170808`
- Latest eight recorded versions:
  - `20261207164951`
  - `20261207164957`
  - `20261207165049`
  - `20261207165212`
  - `20261207170629`
  - `20261207170745`
  - `20261207170754`
  - `20261207170808`

No SQL source files with those exact version prefixes were present in the inspected `phase-2-payment-completion` Git tree. The branch does contain source files for the queue transition and overtime review RPCs under different version prefixes (`20261207234000` and `20261207235000`).

This is a migration source/history mismatch. It does not prove the live schema is missing the objects: catalog verification confirms several corresponding objects exist. It does mean future migration replay cannot be treated as safe until each recorded version is mapped to its exact SQL source.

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
| Staff transfer table RLS | Enabled |
| Staff transfer table SELECT: `anon` / `authenticated` | Denied |
| Staff transfer request/review RPCs | Present; service-role only |

## Required reconciliation procedure

1. Export or retrieve the exact SQL applied for each of the eight recorded versions.
2. Compare each applied SQL body with the migrations currently in Git.
3. Restore the original versioned migration source files, or document a verified one-to-one mapping where the source filename differs.
4. Check for duplicate DDL, changed function signatures, policy changes and grants before running any migration command.
5. Only after the mapping is complete, decide whether any unapplied migrations remain.
6. Do not delete migration records, rename versions, reset the database, or replay the migration directory as a shortcut.

## Operational boundary

The assistant only queried PostgreSQL catalogs and migration metadata. It did not apply, alter, drop or repair any database object, change project settings, rotate credentials, or trigger deployment.

The new source migrations in Git remain the canonical code review artefacts. Keep deployment and M-Pesa on hold until local acceptance and migration reconciliation are complete.
