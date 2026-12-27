# Professional Signup Auth Cleanup Scheduler Runbook

Date: 2026-12-27
Branch: `integration/full-reconciliation`
Supabase project: `lilland-salon` (`tqcrorcnawcdlvscztfr`)

## Purpose

This runbook describes the prerequisites for safely scheduling the professional-signup Auth cleanup Edge Function. The scheduler is intentionally not active until the worker is deployed, the one-time secrets are provisioned, and the forward migrations are separately approved.

## Current observed state

- `pg_cron` is installed (1.6.4).
- `pg_net` is installed in schema `extensions`, with request objects in schema `net` (0.20.4).
- Supabase Vault is installed (0.3.2), but it currently contains no secrets.
- There are four existing active cron jobs.
- No Edge Functions are currently deployed in this project.
- The `net` schema and request/response tables currently inherit PUBLIC grants. The ACL grantor is `supabase_admin`. The scheduler migration checks grant ownership first and exits before attempting any permission changes until the managed Postgres upgrade has transferred the relevant grants to `postgres`. It then verifies the revoke result and aborts if access remains broad.
- The existing API rate-limit cleanup function is owned by `postgres` and can be executed by the cron owner.

## Security model

The scheduled request does **not** carry the Supabase service-role key.

- Edge Function environment variable: `LILLAND_CLEANUP_WORKER_TOKEN`.
- Vault secret containing the same random token: `lilland_professional_signup_cleanup_worker_token`.
- Vault project URL: `lilland_project_url`.
- Vault publishable API key: `lilland_worker_apikey`.
- HTTP header used for worker authentication: `x-lilland-worker-token`.
- The publishable key is sent only in the `apikey` header. It is not treated as worker authorization.
- Deploy this function with `verify_jwt=false`; the handler validates the dedicated token using a SHA-256 digest comparison. The function still uses its server-side `SUPABASE_SERVICE_ROLE_KEY` only for its own privileged database/Auth operations.
- Cron command text contains Vault secret names, not secret values.
- The migration removes PUBLIC/anon/authenticated/service_role access to the `net` schema and its request/response objects. It preserves trusted platform access for `postgres`, `supabase_admin`, and `supabase_functions_admin`. A post-revoke check covers every login role.

## One-time operator setup (do not commit secret values)

1. Generate a cryptographically random token of at least 32 characters in a local trusted environment, for example:

   ```sh
   openssl rand -base64 48
   ```

2. In Supabase Dashboard → Edge Functions → Secrets, set `LILLAND_CLEANUP_WORKER_TOKEN` to that value. Do not paste it into chat, GitHub, SQL migration files, or logs.

3. In the Supabase SQL Editor, create the following Vault secrets. Replace placeholders locally; never commit the expanded SQL or its values:

   ```sql
   select vault.create_secret(
     'https://tqcrorcnawcdlvscztfr.supabase.co',
     'lilland_project_url'
   );

   select vault.create_secret(
     '<project publishable key>',
     'lilland_worker_apikey'
   );

   select vault.create_secret(
     '<same random token configured as LILLAND_CLEANUP_WORKER_TOKEN>',
     'lilland_professional_signup_cleanup_worker_token'
   );
   ```

4. Confirm only the three secret names and metadata are present; do not query or display `decrypted_secret` values in logs or chat.

## Deployment and migration order

1. Confirm the project's Postgres upgrade/revoke behavior is ready. The live ACL currently shows `supabase_admin` as grantor for PUBLIC pg_net grants; the scheduler migration intentionally fails before permission changes until the managed upgrade makes those grants revocable by `postgres`.
2. Deploy `professional-signup-auth-cleanup` with `verify_jwt=false` and the function secret configured. This is a separate privileged action and is not performed by this source commit.
3. Apply the prerequisite queue migration `20261227160000_professional_signup_auth_cleanup_queue_v1.sql` and worker migration `20261227180000_professional_signup_auth_cleanup_worker_v1.sql` only after separately approved migration reconciliation.
4. Apply `20261227190000_professional_signup_auth_cleanup_schedule_v1.sql` only after the three Vault secret names exist and the worker endpoint is deployed.
5. Run `supabase/tests/professional_signup_auth_cleanup_schedule_acceptance.sql` and the existing worker acceptance SQL.
6. Inspect `cron.job`, `cron.job_run_details`, and recent `net._http_response` rows. Cron history proves enqueue/SQL execution, not successful worker completion; the HTTP response status/body and Edge Function logs must also be reviewed.
7. Keep the existing rate-limit cleanup schedule separate in operational monitoring. The scheduler migration also idempotently registers its named hourly job and grants the trusted cron owner execute permission.

## Schedule and safety limits

- Professional signup Auth cleanup worker: every 15 minutes, max 10 queue claims per invocation.
- Queue claim leases expire after 15 minutes; attempt budget remains capped at 8.
- The worker only processes explicit queue records. It never scans all Auth users.
- Only approved pre-application failure stages can be auto-cleaned. Application initialization failures and any identity with business/consent references remain held for manual review.
- The hourly rate-limit cleanup only calls the existing retention function.
- No queue rows are created, claimed, resolved, abandoned, or deleted by this runbook.

## Rollback

- Disable the named cron job with `cron.alter_job(..., active := false)` before changing worker secrets or redeploying.
- To stop future invocations without deleting history, deactivate the job rather than removing its run details.
- Rotate the dedicated worker token in both Edge Function Secrets and Vault together; then re-enable the job.
- Do not drop `pg_net` or its schema as a rollback step; doing so removes pending request and response records and can affect unrelated webhooks.
