# Supabase migration reconciliation

Snapshot date: 2026-12-28
Project: `lilland-salon` (`tqcrorcnawcdlvscztfr`)
Working branch: `integration/full-reconciliation`

## Verified applied migration ledger

- Live ledger records: **266**.
- Canonical timestamped migration files: **266**.
- SQL source content matches the database-stored migration statements byte-for-byte: **266/266**.
- Missing canonical files: **0**.
- Content mismatches: **0**.
- No migration was executed as part of this source-recovery operation.

The CSV beside this file records the exact canonical path and Git blob SHA for each applied migration. Hashes are calculated using Git's blob object format over the SQL statement stored in `supabase_migrations.schema_migrations`.

## Files retained outside the active migration directory

- Seven legacy bootstrap scripts (`0001`–`0007`) are preserved under `supabase/migrations-archive/legacy-bootstrap`. They are not entries in the current live migration ledger and must not be replayed automatically.
- Two non-ledger files with names overlapping canonical migrations are preserved under `supabase/migrations-archive/non-ledger-aliases`. Their content differs from the canonical applied SQL; they require separate semantic review and are not active migrations.

## Forward-only migrations still staged

These six timestamped files remain in `supabase/migrations` because they are not yet present in the live ledger:

- `20261227150000_professional_application_progress_atomic_sync_v1.sql`
- `20261227160000_professional_signup_auth_cleanup_queue_v1.sql`
- `20261227170000_shared_rate_limit_cleanup_schedule_v1.sql`
- `20261227180000_professional_signup_auth_cleanup_worker_v1.sql`
- `20261227190000_professional_signup_auth_cleanup_schedule_v1.sql`
- `20261227200000_independent_booking_policy_window_enforcement_v1.sql`

They are **not applied**. Their dependency order, security review, CI acceptance and any required Vault/extension configuration must be checked before any separate approval to apply them.

## Safety rule

Do not use `supabase db push` or replay historical migrations until the active migration directory has been checked against this manifest and the six forward migrations have passed their own acceptance gates.
