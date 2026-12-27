# Guest booking and email-delivery migration source recovery

Date: 2026-12-27  
Target database: existing Supabase project `lilland-salon` (`tqcrorcnawcdlvscztfr`)  
Review branch: `integration/full-reconciliation`  
Method: fetched five source migrations from `phase-3-notifications-hardening`; read-only comparison with live migration ledger, catalog objects and function definitions.

## Executive result

The five migration versions below are absent from the live migration ledger. This does **not** mean that all related schema is absent: several guest-booking and notification tables already exist from other applied migrations. The live database has the earlier guest notification queue/claim routine and appointment status workflow, but does not have the Resend webhook idempotency/atomic processor or the newer email-only claim functions from the reviewed source set.

One of the five files (`20261214133000_appointment_transactional_email_reliability.sql`) explicitly says it is committed for review and isolated testing only and is not applied to production by that workflow. It must not be treated as an approved production migration or replayed.

## Source recovery

All five source files were recovered from `phase-3-notifications-hardening`:

| Migration | Source blob | Live ledger |
|---|---|---|
| `20261214120000_guest_booking_compulsory_account_completion.sql` | `6f94de2c19d01a78dff595215419ce5259fd5e43` | No matching version |
| `20261214121000_resend_webhook_idempotency.sql` | `6f33424a95a493f98cd65d0b2a1cd61b5dc01ae3` | No matching version |
| `20261214121500_process_resend_webhooks_atomically.sql` | `44f3a29b3fea085815154289ad0451fd5b804c91` | No matching version |
| `20261214122000_email_first_delivery_pipeline.sql` | `fdfdc0938f4f07d702d45e669afdd703bd40cc92` | No matching version |
| `20261214133000_appointment_transactional_email_reliability.sql` | `fdcec424f34acb17c33adba13959584adf6bc29b` | No matching version; source explicitly review/test-only |

The absence of these ledger versions is a provenance gap, not authorization to apply them. Compare current schema and application callsites before proposing any forward-only changes.

## Live state observed

### Existing guest-booking objects

Live objects include:
- `guest_booking_claims`
- `guest_notification_delivery_jobs`
- `walk_in_booking_invites`
- `appointment_slot_holds`

Live functions include:
- `book_guest_appointment_for_salon_with_age(...)`
- `book_guest_appointment_with_policy_consent_for_salon(...)`
- `claim_guest_booking_for_customer(text,uuid)`
- `claim_guest_notification_jobs(integer)`
- `expire_guest_booking_holds(uuid,uuid)`

The reviewed source migration `20261214120000` adds `get_guest_booking_claim_for_signup(text)`, a server-only lookup for an unclaimed, unexpired guest booking whose appointment and payment hold remain pending/valid. That exact function is absent from the live function catalog. The source function revokes EXECUTE from public/anon/authenticated and grants it only to service_role.

The live `claim_guest_booking_for_customer(text,uuid)` does validate token hash, expiry, appointment state, customer role and active profile, exact email equality, confirmed Auth email, and one-time claim state. It converts the guest appointment to a customer-linked appointment and starts the configured payment hold. It is a separate flow from the missing pre-signup lookup.

### Resend webhook pipeline

Live `resend_webhook_events` table exists with the reviewed schema migration version absent from the ledger. The live catalog does **not** contain `process_resend_webhook_event(text,text,text,text,text)`.

The recovered `20261214121500` source defines an atomic SECURITY DEFINER processor that inserts the deduplication event and updates normal/guest delivery jobs, bounce counts, suppressions and email preferences in one transaction. It is service_role-only. That processor is not present in the live function catalog.

Live tables `email_suppressions` and `email_soft_bounces` also exist, but their existence alone does not prove the Resend webhook processing path is active.

### Email-first delivery claim functions

The live catalog does not contain:
- `claim_email_notification_delivery_jobs(integer)`
- `claim_guest_email_notification_jobs(integer)`

It does contain the earlier `claim_guest_notification_jobs(integer)` routine. That routine claims encrypted guest notification jobs across channels and checks invite/slot-hold validity, but it is not the email-only claim contract introduced in `20261214122000`.

The recovered email-first migration creates an email-only normal-job claimer and an email-only guest-job claimer. The latter resets expired processing leases, suppresses expired invitations/holds, and uses `FOR UPDATE SKIP LOCKED`. Do not replace the existing multi-channel guest claimer without reviewing the deployed dispatcher and channel behavior.

### Appointment transactional email reliability migration

Live `set_appointment_status_for_salon(uuid,uuid,uuid,text)` and `set_appointment_status_with_reason_for_salon(uuid,uuid,uuid,text,text)` exist. The inspected live four-argument function performs role/branch checks, appointment transitions, workflow events, notifications and audit. It does not match the recovered 202612141330 source's new event-key/email-required notification contract.

The source migration adds `appointment_id`, `event_key`, `email_required` to notifications; `required_delivery` to notification jobs; a trigger that enqueues durable email delivery; replaces the email claimer to honor required transactional email; and replaces appointment status functions to create idempotent event-key notifications and required transactional email jobs.

**Critical provenance note:** the migration header explicitly labels this file as review/isolated-test only and says it is not applied to production by that workflow. Its absence from the ledger is expected, not a production drift defect. Do not apply it to the live database. Before considering any equivalent future migration, verify all existing notification enqueue triggers, event-key uniqueness, route behavior, required-delivery semantics, and compatibility with current appointment status RPCs.

## Risks and required follow-up

1. **Guest signup recovery:** inspect the deployed signup/guest-claim route to determine whether it needs the missing server-only claim lookup or uses a different lookup mechanism. Do not expose token lookup to anon/authenticated.
2. **Resend webhooks:** inspect the deployed webhook route and exact event signature verification. Determine whether it writes `resend_webhook_events` directly or calls another atomic processor. Confirm duplicate delivery and rollback semantics before introducing a replacement.
3. **Email dispatch:** inspect deployed worker/cron/Render service callsites and channel routing. The live database exposes an older multi-channel guest claimer but not the email-first claim functions. Confirm whether email-first behavior is implemented outside SQL or remains a gap.
4. **Transactional appointment email:** keep the 202612141330 source isolated. It replaces core appointment status RPCs and queue triggers; it requires full regression testing of every appointment transition, payment guard, cancellation reason, audit, event-key idempotency, required delivery, suppression, retries and dispatch.
5. **Migration history:** recover the original PR/commit lineage for the four potentially production-relevant migrations and identify why their ledger versions are absent while some objects exist. Do not reconstruct and replay historical migrations solely from a source snapshot.
6. **Verification:** use a disposable database or approved test project for SQL tests, replay/concurrency tests and webhook signature tests. No live writes are authorized by this report.

## Verification boundary

- Source files: fetched from exact branch `phase-3-notifications-hardening`.
- Live ledger: read-only query; all five exact version prefixes returned no ledger rows.
- Live catalog: read-only inspection of related tables and functions.
- Live database changes: none.
- Application route/worker callsites: not yet fully reconciled in this report.
- Tests, typecheck, build, browser acceptance, webhook replay tests: not run.
- Production migration/deployment: none.

## Recommended next sequence

Inspect the current guest signup and Resend webhook/dispatch callsites on the strongest application source branch, then map each RPC to its actual worker/route caller. Only after that should a forward-only migration proposal be prepared for genuinely missing behavior. Keep the review-only appointment transactional email migration isolated pending its own acceptance review.


## Application route and worker callsite reconciliation (2026-12-27)

The application callsites were fetched from the exact source branch `phase-3-notifications-hardening` at commit `4ef87b1706e14958004b2632203fd312285cc4c8`. These files are donor-branch evidence, not proof that the routes exist in `integration/full-reconciliation`.

### Guest account completion

| Callsite | Database/provider dependency | Result |
|---|---|---|
| `app/api/v1/auth/signup/route.ts` | Calls `get_guest_booking_claim_for_signup` when the HTTP-only guest-claim cookie is present; uses Supabase Auth Admin `generateLink`; sends the invitation directly through Resend | Hard dependency on the missing live claim lookup. The email is sent synchronously, outside the durable notification queue. |
| `app/api/v1/auth/guest-booking/resend/route.ts` | Calls the same lookup; checks customer profile and Auth confirmation; generates a fresh invite link; sends directly through Resend | Same missing lookup dependency. Direct delivery path is separate from queued notification delivery. |
| `app/api/v1/public/guest-booking/restore/route.ts` | Calls `get_guest_booking_claim_for_signup` before restoring the HTTP-only cookie | Hard dependency on the missing live claim lookup. |
| `app/api/v1/public/guest-booking/claim/route.ts` | Uses request-bound `auth.getClaims()`, checks active customer profile and confirmed Auth email, then calls `claim_guest_booking_for_customer` | The final claim RPC exists live. Route performs prechecks and SQL repeats critical claim constraints. |

The signup route rate-limits by email hash and IP hash; the resend route rate-limits by email hash. Both avoid returning the full email address in the resend success response. The signup/resend mail helper uses a fresh random Resend idempotency key per send, so application-level retries are not deduplicated by a stable guest-invitation event key. This is a reliability consideration, not evidence of an authorization bypass. The direct-send flow also has no durable outbox/retry record if the provider call fails after link generation.

### Resend webhook

`app/api/v1/notifications/resend/status/route.ts`:
- Reads a bounded request body (256 KiB maximum).
- Requires `RESEND_WEBHOOK_SECRET`.
- Verifies Svix ID/timestamp/signature, including a five-minute timestamp window and constant-time signature comparison.
- Validates event type and provider email ID, normalizes a recipient address, then calls `process_resend_webhook_event`.
- Returns HTTP 500 when the atomic processor fails, allowing provider retry; reports duplicate status when the RPC returns false.

The route does not directly update delivery tables. It depends entirely on the missing live `process_resend_webhook_event` function. The recovered SQL processor is therefore the intended atomic boundary for webhook deduplication, delivery-state updates, bounce/suppression changes and preference updates. Do not replace this with a sequence of application-level service-role table writes.

### Email dispatch worker

`app/api/v1/notifications/dispatch/route.ts`:
- Requires exact bearer match against `NOTIFICATION_DISPATCH_SECRET`.
- Claims normal email jobs through `claim_email_notification_delivery_jobs(25)`.
- Claims guest email jobs through `claim_guest_email_notification_jobs(25)`.
- Sends email through `sendResendEmail` using the job ID as the stable Resend idempotency key.
- Checks global suppression before sending and fails closed/requeues if the suppression lookup fails.
- Handles provider-not-configured separately from delivery failure, retries with bounded backoff, and marks guest payload decryption failures failed.
- Uses service-role updates to transition already-claimed job rows; the claim RPC is the atomic concurrency boundary.

Both claim RPCs are absent from the inspected live function catalog. The dispatcher cannot claim jobs using its intended email-first path until those functions (or an explicitly reviewed equivalent) exist. The older live `claim_guest_notification_jobs(integer)` is not a drop-in replacement: it is a multi-channel guest claimer with a different result/lease contract. The dispatcher source also sends normal and guest email queues separately, so this is not simply a missing guest-only routine.

### Scheduling and deployment wiring

The reviewed Phase 3 source tree contains the protected dispatch route and a manual, disposable-project-only GitHub Actions workflow for real guest E2E. It contains no `vercel.json`, Render service/cron manifest, scheduled GitHub workflow or other checked-in scheduler definition matching the notification dispatch route. The route therefore has no scheduler binding established by this source snapshot. A runtime platform may configure an external cron, but that cannot be inferred from repository source; inspect the actual Render/Vercel service configuration before asserting that dispatch runs periodically.

### Branch reconciliation boundary

The current `integration/full-reconciliation` tree at commit `1a664ab4b6956800ace813816a0af88ce69ccdeb` contains the signup page and basic notification read/list routes, but not the Phase 3 guest signup API, guest claim/restore/resend routes, Resend webhook route, or dispatch route. The findings above are thus a donor-branch callsite contract to reconcile before those files are ported. Do not cherry-pick the whole Phase 3 notification subsystem blindly.

### Prioritized conclusions

1. **P1 — guest signup/restore/resend DB dependency gap:** three route paths call the absent `get_guest_booking_claim_for_signup`. Either recover the exact migration lineage and validate an equivalent live function, or prepare a forward-only function after confirming the intended token/appointment/payment-hold semantics. Keep EXECUTE service_role-only.
2. **P1 — webhook processor gap:** webhook route depends on absent `process_resend_webhook_event`. Recover and validate the exact source/lineage, ACL, idempotency key, transaction rollback and all supported Resend event mappings. Preserve provider retry on processor failure.
3. **P1 — dispatch queue claim gap:** dispatcher depends on two absent email-first claim functions. Do not substitute the older multi-channel claimer without a compatibility design. Validate expired lease recovery, `SKIP LOCKED` concurrency, suppression and expired guest hold behavior.
4. **P2 — invitation delivery reliability:** signup/resend emails are direct provider sends with fresh random idempotency keys and no durable outbox. Consider a separate durable invitation event/outbox with stable idempotency only after preserving Supabase Auth action-link semantics and avoiding persistence of raw tokens.
5. **P2 — scheduler not established in source:** inspect live hosting configuration and verify authenticated periodic dispatch. Do not expose the dispatch endpoint or create a schedule until secret handling, cadence, timeout and overlap behavior are accepted.
6. **Keep isolated:** `20261214133000_appointment_transactional_email_reliability.sql` remains explicitly review/isolated-test only. The donor E2E test exercises it, but that is not production authorization and the workflow requires a disposable Supabase project acknowledgement.

### Additional verification boundary

- Application source: exact Phase 3 branch/commit fetched; file blobs reviewed.
- Integration branch: tree checked at the commit above; donor routes are not present there.
- Live DB: no writes; earlier read-only function catalog findings remain the basis for missing-function statements.
- Scheduler: repository source checked only; hosting control plane not inspected in this sequence.
- No tests, typecheck, build, browser acceptance, provider webhook delivery, queue dispatch or production deployment were run.
