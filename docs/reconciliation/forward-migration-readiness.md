# Forward migration readiness assessment

Snapshot: 2026-12-28
Database: existing `lilland-salon` project (`tqcrorcnawcdlvscztfr`).

**None of the six forward migrations below has been applied. No live database writes were made during this assessment.**

## Live prerequisite checks

| Prerequisite | Read-only result |
|---|---|
| `pg_cron` extension | Present |
| `pg_net` extension | Present |
| `vault.decrypted_secrets` | Present |
| `public.cleanup_api_rate_limits()` | Present |
| `professional_booking_policies` | Present |
| `private.compute_independent_booking_slots_core(...)` | Present |
| `public.sync_professional_application_progress(uuid)` | Absent |
| `professional_signup_auth_cleanup_queue` | Absent |
| Existing cleanup cron jobs | None |
| Deployed Edge Functions in project | None |

## Forward migration order and blockers

| Version | Purpose | Readiness |
|---|---|---|
| `20261227150000` | Atomic, actor-bound professional application progress synchronization | Source and structural test present. Function is absent from live DB. Requires separate migration approval and post-apply authenticated behavior acceptance. |
| `20261227160000` | Service-role-only professional signup Auth cleanup queue | Queue is absent. No client table access is granted. Requires separate approval and queue ACL acceptance. |
| `20261227170000` | Schedule bounded rate-limit cleanup | `pg_cron` and `cleanup_api_rate_limits()` exist; named cron job is absent. This migration creates/updates the schedule but does not execute cleanup. Requires separate approval and schedule acceptance. |
| `20261227180000` | Leased cleanup worker RPCs | Depends on the queue from `20261227160000`. Worker RPCs are absent. Grant scope is service-role-only. Requires queue migration first and security acceptance. |
| `20261227190000` | Vault-backed cron invocation of the signup cleanup Edge Function | **Blocked.** See the explicit blockers below. |
| `20261227200000` | Enforce provider-configured minimum notice and advance-booking windows in Marketplace slot generation | The policy table and current slot-core function exist, but this replacement is not applied. Requires review of all callers and booking/hold acceptance before approval. |

## Hard blockers for the Vault-backed worker schedule

The migration `20261227190000_professional_signup_auth_cleanup_schedule_v1.sql` has a strict preflight. The existing project currently fails it for several independent reasons:

1. The Vault entries `lilland_project_url`, `lilland_worker_apikey` and `lilland_professional_signup_cleanup_worker_token` are all absent. Only their names/presence were checked; secret values were not read or created.
2. The Edge Function source exists at `supabase/functions/professional-signup-auth-cleanup/index.ts`, but the live project currently has **zero deployed Edge Functions**.
3. The worker expects the Edge Function to use `verify_jwt=false` and to authenticate its own `x-lilland-worker-token` header. The repository currently has no `supabase/config.toml` function configuration. Deployment would need to explicitly set the JWT verification mode and provision the custom worker secret.
4. The `net` schema PUBLIC USAGE grant and PUBLIC SELECT grants on `net.http_request_queue` and `net._http_response` are currently owned by `supabase_admin`, not `postgres`. The migration explicitly aborts when these managed grants are not owned by postgres. This requires a managed database ownership/upgrade prerequisite; do not try to bypass it by weakening the migration.
5. The queue and worker RPCs are not yet present, and no cleanup cron job is currently scheduled.

The migration must remain unapplied until all five conditions are resolved and rechecked. Do not deploy the Edge Function, create Vault secrets, alter managed grants, or schedule a worker as part of routine repository reconciliation.

## Acceptance files

- `professional_application_progress_atomic_sync_acceptance.sql`
- `professional_signup_auth_cleanup_queue_acceptance.sql`
- `shared_rate_limit_cleanup_schedule_acceptance.sql`
- `professional_signup_auth_cleanup_worker_acceptance.sql`
- `professional_signup_auth_cleanup_schedule_acceptance.sql`
- `marketplace_booking_policy_window_acceptance.sql`

These are staged acceptance scripts, not evidence that the corresponding forward migrations have been applied. Fixture-dependent or worker-dependent checks must run only after a separately approved isolated acceptance setup.

## Release decision

Keep all six migrations staged in the repository. Do not apply any of them to the live database in this reconciliation pass. The source manifest CI check protects the 266 already-applied migrations separately from these six forward candidates.
