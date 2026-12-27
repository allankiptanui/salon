# Professional Onboarding Transaction Integrity Audit

Date: 2026-12-27
Branch: `integration/full-reconciliation`

## Scope

Read-only review of the professional setup route, signup route, current route tests, historical onboarding migration sources, and the live `lilland-salon` schema/function definitions. No live database writes or migrations were performed.

## Confirmed findings

### 1. Progress synchronization is not atomic

`app/api/v1/professionals/setup/route.ts` currently performs the following operations as separate service-role requests:

1. Link the application to the provider account and professional profile.
2. Create default booking-policy and payout-readiness rows.
3. Read source records and existing progress sections.
4. Update application delivery modes.
5. Upsert all seven progress-section rows.
6. Append section-progress events.
7. Update the application current-section cursor.

A failure after any successful earlier request leaves a partially updated application. The section event insert is explicitly fail-open: errors are logged but the request continues. The route can therefore return progress without a matching audit event. The section write and cursor update can also diverge.

### 2. The live schema supports a transactional progress RPC

The live schema confirms:
- `professional_applications` has a unique `user_id`, nullable provider/profile links, delivery modes, lifecycle status and current-section cursor.
- `professional_application_sections` has a unique constraint on `(application_id, section_key)`, status, completion timestamp and update timestamp.
- `professional_application_events` is append-only, with actor, event type, status transition fields and JSON event data.
- Existing lifecycle submission and moderation RPCs already lock the application row and append events in the same database transaction.

A forward-only RPC can therefore lock the application, revalidate the authenticated owner and active independent provider account, derive readiness from source tables, update links/defaults/sections/cursor, and append changed-section events in one transaction. It should use `auth.uid()` rather than accept an arbitrary actor ID. The route should call that RPC through the authenticated server client, not use the service-role client for progress synchronization.

### 3. Signup rollback errors are currently discarded

`app/api/v1/professionals/signup/route.ts` creates an Auth user, writes consent, then initializes the application through a service-role-only RPC. On consent or application initialization failure it attempts `deleteUser`, but ignores the deletion result. The email-configuration safety branch does the same. A failed cleanup can leave an orphan Auth identity without an application or required consent record, while the response reports only generic failure.

The correction should check and safely log the cleanup result using a correlation identifier and stable error code, without logging email, phone, password, tokens or raw request data. A durable reconciliation path for failed Auth cleanup is still needed; logging alone does not guarantee cleanup.

### 4. Other release blockers remain

- The signup route's email/IP rate limiter is currently instance-local; it is not a shared distributed limit across horizontally scaled instances.
- Professional signup still uses draft legal terms/privacy version identifiers. Public signup must remain unavailable until approved legal text and version identifiers replace them.
- The existing route unit tests mock service-role access as unavailable and do not exercise the full progress synchronization failure matrix.
- The existing onboarding tests do not prove transaction rollback, append-only event consistency, or orphan-identity cleanup behavior.

## Required implementation sequence

1. Add a new forward-only migration defining a narrowly granted, authenticated, actor-bound progress synchronization RPC. It must be atomic and must not alter existing application lifecycle states.
2. Replace the service-role multi-request synchronizer with one authenticated RPC call. Treat RPC errors as failures; do not return success with stale progress.
3. Add route tests for owner revocation, suspended/deleted actor, mismatched provider/profile links, concurrent refreshes, section event failure/transaction rollback, and idempotent repeated refresh.
4. Harden signup compensating cleanup: inspect and record cleanup failures without sensitive data; define a durable orphan-account reconciliation mechanism before public launch.
5. Replace the instance-local rate limiter with a shared atomic limiter before public launch.
6. Keep signup disabled until final legal terms/privacy versions are approved.

## Safety boundary

This commit is a documentation/audit update only. No migration was applied, no live rows were changed, no Auth users were created/deleted, and no deployment or merge to `main` occurred. Any future live migration application requires separate explicit approval.

## Implementation progress — 2026-12-27

Source implementation has now been prepared on `integration/full-reconciliation`:

- Added `supabase/migrations/20261227150000_professional_application_progress_atomic_sync_v1.sql`.
- Added `public.sync_professional_application_progress(uuid)`, a SECURITY DEFINER RPC with an empty pinned search path, authenticated actor derived from `auth.uid()`, active owner/account checks, row locks on actor/membership/account and application/profile, and one transaction for application links, default readiness rows, section state, append-only progress events and cursor.
- The RPC preserves the `review` cursor for submitted, under-review, approved, rejected and withdrawn applications; it does not rewrite application lifecycle status.
- Replaced the route's service-role multi-request synchronizer with the authenticated RPC. The route no longer imports or uses the service-role Supabase client for progress synchronization.
- Route actions now return an explicit failure if progress synchronization fails rather than silently reporting a fully successful setup operation.
- Added route tests for authenticated progress refresh and authorization failure.
- Added `supabase/tests/professional_application_progress_atomic_sync_acceptance.sql` for structural privilege, search-path, actor-binding, lock and audit-contract checks.

### Not yet verified

- The migration has **not** been applied to live Supabase.
- The structural SQL acceptance script has not been executed.
- Vitest, TypeScript, lint, build and browser acceptance have not been run.
- Concurrent transaction behavior and rollback under forced event-write failure still require isolated database acceptance.
- Signup rollback observability, orphan-Auth reconciliation and shared rate limiting remain open.
- Draft legal terms/privacy versions still block public signup.

This is source preparation only. No live database writes, Auth-user changes, production deployment or merge to `main` occurred.

Implementation refinement: the RPC now locks and binds the exact profile already linked to the application, rather than selecting an unrelated profile if multiple profiles exist for the same provider owner. The final migration source revision is recorded on the integration branch; it remains unapplied to the live database.

## Implementation progress — signup rollback reconciliation source

A source-only forward migration and route hardening have been added on `integration/full-reconciliation`:

- Added `supabase/migrations/20261227160000_professional_signup_auth_cleanup_queue_v1.sql`.
- The new `professional_signup_auth_cleanup_queue` stores only the Auth user UUID, correlation UUID, a constrained failure stage, a sanitized Auth deletion error code, retry state and timestamps.
- The queue has no foreign key to `auth.users`, so a reconciliation record is not erased by a later Auth deletion.
- RLS is enabled, there are no client policies, and direct table privileges are revoked from `public`, `anon` and `authenticated`; the service role is the only application writer.
- Signup now checks the result of every compensating Auth deletion. If deletion fails, it upserts a durable pending record. If queue persistence also fails, it logs only the correlation ID, stage and sanitized error codes.
- The route does not log email, phone, password, tokens, raw request data or the Auth user UUID.
- Added route tests for failed cleanup enqueue, queue-write failure and application-initialization rollback.
- Added `supabase/tests/professional_signup_auth_cleanup_queue_acceptance.sql` for RLS, privilege, policy and data-minimization checks.

### Important limits

- This is a durable queue record, **not an automatic retry worker**. No worker, cron schedule or operator retry endpoint has been added. Pending records require a separately designed and authorized reconciliation worker/process.
- The migration has not been applied to the live Supabase project. The acceptance SQL and Vitest tests have not been run.
- Draft terms/privacy versions remain a public-signup release blocker. Do not enable public signup.
- No live DB writes, Auth-user changes, deployment or merge to `main` occurred.

## Implementation progress — shared signup rate limiting

The live `lilland-salon` database already contains a shared atomic rate limiter, so no new table or RPC was introduced.

- Reused `public.consume_rate_limit(text, integer, integer)`, which atomically upserts one counter per key and time bucket in `public.api_rate_limits`.
- Live inspection confirmed the RPC is `SECURITY DEFINER`, pins `search_path=public`, and is executable by `service_role` only. `anon` and `authenticated` cannot execute it or directly read the rate-limit table.
- Replaced the process-local `Map` implementation in `lib/rate-limit.ts` with a service-role RPC call. Keys are SHA-256 hashed before being sent to the database.
- The wrapper fails closed on RPC errors, thrown database errors, invalid limits or invalid windows.
- Professional signup already awaits both email and IP checks, so both now use shared database enforcement across app instances.
- Added `tests/rate-limit.test.ts` and `supabase/tests/shared_rate_limit_acceptance.sql`.

### Rate-limiter semantics and operational cleanup

- The existing RPC uses **fixed time buckets**, not a true sliding window. Requests can therefore cluster around a bucket boundary. A sliding-window change requires separate review.
- The live cleanup function `public.cleanup_api_rate_limits()` deletes rows whose `updated_at` is older than two days. It is SECURITY DEFINER with `search_path=public`; EXECUTE is granted to `service_role`, not `anon` or `authenticated`.
- Live `pg_cron` is installed. The database currently has four active jobs (shift clock-out, early-start transition, provider trial expiry and Free-period rollover); none schedules rate-limit cleanup. Recent runs for those jobs succeeded.
- Live inspection found 49 rate-limit rows, with the oldest updated on 2026-12-05. The cleanup function was not invoked during this audit.
- The source tree contains no Supabase Edge Functions, and the live project currently lists no deployed Edge Functions. The professional Auth cleanup queue table is also absent from the live database because its migration remains unapplied.
- Added source migration `20261227170000_shared_rate_limit_cleanup_schedule_v1.sql`, which registers the named `lilland-api-rate-limit-cleanup-v1` job hourly at minute 17. The job calls only the existing cleanup function; it does not touch Auth users or the signup cleanup queue.
- Added `supabase/tests/shared_rate_limit_cleanup_schedule_acceptance.sql` to verify the extension, function security contract, grants and exactly one active job with the expected schedule/command.

### Not yet verified / approval boundary

- The new scheduling migration is source-only and has **not** been applied. No cron job has been created or changed in the live database.
- The cleanup function has not been manually invoked, and no rate-limit rows have been deleted.
- The new SQL acceptance script, existing rate-limit acceptance script, Vitest, TypeScript, lint, build and browser acceptance have not been run.
- The professional Auth cleanup queue still needs a separate worker design. Any worker must act only on explicit queue records and must verify that the Auth identity is still an incomplete rollback artifact; it must never sweep or delete ordinary customer accounts.
- Draft terms/privacy versions remain a public-signup release blocker.
- No live database writes, Auth-user changes, production deployment or merge to `main` occurred.


## Implementation progress — professional signup Auth cleanup worker source

A guarded, source-only Supabase Edge Function and its database control plane have been added to `integration/full-reconciliation`.

### Live-schema discoveries that shaped the guard

- Supabase Auth user creation fires `public.handle_new_user()`, which creates the base `public.profiles` row. A profile row alone therefore cannot be treated as evidence of completed onboarding.
- The signup route's rollback queue is created only after a compensating Auth deletion fails.
- Consent and application records do not both have guaranteed foreign-key coverage to `profiles`; the preflight therefore checks them explicitly rather than relying only on catalog-discovered foreign keys.
- Application-initialization failure happens after consent persistence. Those records are intentionally excluded from automatic deletion and require manual review, preserving consent evidence.

### Source implementation

1. Added `supabase/migrations/20261227180000_professional_signup_auth_cleanup_worker_v1.sql`.
   - Extends queue state with `processing`, claim timestamp and lease token.
   - Adds a bounded claim RPC using `FOR UPDATE SKIP LOCKED`, with a 15-minute stale-lease recovery window.
   - Adds a pre-delete gate that requires a valid queue lease, a minimum 15-minute safety delay, a matching active customer-role profile/email, no consent record, no professional application/profile/provider account, and no other public-table FK references to the profile or Auth identity.
   - Automatic deletion is explicitly restricted to `email_verification_configuration` and `consent_persistence` failure stages. `application_initialization` is held for manual review.
   - Adds a lease-checked completion/retry RPC. Transient failures retry with exponential backoff; after eight failed attempts the record becomes `abandoned`.
   - All three RPCs use SECURITY DEFINER with an empty pinned search path and are executable only by `service_role`.
2. Added `supabase/functions/professional-signup-auth-cleanup/index.ts`.
   - Processes a maximum of ten claimed queue records per invocation.
   - Uses Supabase Auth Admin `getUserById` and `deleteUser`; missing Auth identities resolve idempotently.
   - Performs the database preflight before any deletion.
   - Rejects requests without the service-role bearer while leaving the platform JWT gate enabled.
   - Logs only correlation ID, queue ID and sanitized error codes/reasons; no email, phone, Auth UUID, token or raw request data is logged.
   - Requires lease ownership when completing, abandoning or retrying a queue item.
3. Added `supabase/functions/_shared/retry-policy.ts` and Deno tests for sanitized error codes and missing-user classification.
4. Added `supabase/tests/professional_signup_auth_cleanup_worker_acceptance.sql` for RPC security/grants, claim concurrency, preflight guards and retry-state structure.

### Deliberate safety behavior

- The worker never enumerates Auth users. It only processes identities explicitly present in the professional signup cleanup queue.
- It does not automatically delete records from the `application_initialization` failure stage, even if a later check appears clear; these cases retain accepted-consent evidence and are left for manual reconciliation.
- Any profile/business reference, identity mismatch, missing profile, missing email, unsupported stage or too-recent queue record causes the item to be abandoned for review rather than deleted.
- A missing Auth user is treated as already resolved.
- The worker has **not** been scheduled. Scheduling requires a separate source migration and a secure secret-delivery design; no Vault secrets or cron jobs were created.

### Verification and approval boundary

- The queue migration `20261227160000` and worker migration `20261227180000` are both source-only and have not been applied to live Supabase.
- No Edge Function was deployed; live Supabase still reports zero deployed Edge Functions.
- No cleanup queue records were claimed or modified; no Auth users were read or deleted by the worker.
- The Deno tests and SQL acceptance script have not been run. No typecheck, lint, build or browser acceptance has been run.
- No live database writes, Auth-user changes, production deployment or merge to `main` occurred.


Worker hardening refinement: the retry budget is consumed when a claim is acquired, not only when an error response is recorded. Repeated Edge Function crashes therefore cannot cause infinite retries; stale leases are reclaimed with `SKIP LOCKED`, and a record with eight claimed attempts is abandoned on lease expiry. The acceptance script now checks this crash-recovery bound and the exact empty search path.


## Implementation progress — secure worker invocation and scheduling preparation

A further source-only phase now prepares secure scheduled invocation for the Auth cleanup worker.

### Invocation authentication hardening

- Replaced the incoming service-role bearer requirement with a dedicated `LILLAND_CLEANUP_WORKER_TOKEN` environment secret.
- The worker validates `x-lilland-worker-token` using SHA-256 digests and a fixed-length comparison loop.
- The project publishable key is carried separately in the `apikey` header; it is not treated as worker authorization.
- The Edge Function must be deployed with `verify_jwt=false`, because this is a service-to-service request authenticated by the dedicated worker token rather than a user session JWT.
- The Supabase service-role key remains server-side in the function environment and is never placed in the scheduled HTTP request or cron command.

### Scheduler and pg_net privilege hardening

Added `supabase/migrations/20261227190000_professional_signup_auth_cleanup_schedule_v1.sql`:

- Requires `pg_cron`, `pg_net`, Vault, the queue/worker RPCs, the existing rate-limit cleanup function, and all three expected Vault secret names.
- Schedules the cleanup worker every 15 minutes with a 10-row claim limit.
- Idempotently registers the existing hourly API rate-limit cleanup job.
- Stores only Vault secret names in `cron.job.command`; it does not embed URL keys or token values.
- Revokes PUBLIC, anon, authenticated and service_role access to the `net` schema, request queue, response table and queue sequence.
- Verifies that no untrusted login role retains net-schema usage or queue/response read access, while trusted platform roles retain the required schema access.
- Explicitly checks that the cron owner can execute the rate-limit cleanup function.

Added `supabase/tests/professional_signup_auth_cleanup_schedule_acceptance.sql` to verify the role boundary, cron definitions, Vault references and absence of embedded credential literals. Updated the rate-limit schedule acceptance check to verify postgres cron-owner execution.

### Live infrastructure findings and activation blockers

Read-only inspection of `lilland-salon` found:

- `pg_cron` 1.6.4, `pg_net` 0.20.4 and Supabase Vault 0.3.2 are installed.
- Four existing cron jobs are active.
- Vault currently contains no secrets.
- No Edge Functions are currently deployed.
- The `net` schema and pg_net request/response objects currently inherit PUBLIC grants. The ACL grantor is `supabase_admin`; Supabase's November 30, 2026 changelog explains that existing projects receive the updated revoke behavior on their next Postgres upgrade/restore. The migration performs post-revoke checks and will abort rather than schedule a credential-bearing request if access remains broad.
- The existing `cleanup_api_rate_limits()` function is owned by postgres and postgres already has EXECUTE permission.

The exact Vault secret names, setup sequence, deployment settings, activation order, monitoring and rollback steps are documented in `docs/reconciliation/PROFESSIONAL_SIGNUP_CLEANUP_SCHEDULER_RUNBOOK.md`.

### Not yet performed

- No Vault secrets were created or read.
- No Postgres upgrade was requested or performed.
- No live pg_net grants were changed.
- No migration was applied and no cron job was created or altered.
- No Edge Function was deployed and no worker token was provisioned.
- No HTTP request was enqueued; no queue rows or Auth users were touched.
- Deno tests, SQL acceptance, TypeScript checks, lint, build and browser acceptance have not been run.
- No production deployment or merge to `main` occurred.

This is source preparation only. Activation requires a separate approval for the Postgres upgrade if needed, Vault/Edge Function secret provisioning, function deployment, and the forward migrations.
