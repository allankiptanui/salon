# Marketplace Notification and Delivery Reliability Audit

**Reviewed source branch:** `feature/independent-marketplace-booking`  
**Reviewed source revision:** `2144dfe994d661029040fd7847a9a0cbed506fe8`  
**Cross-branch context:** security/remediation branch snapshot `d679b5e8ffeae2414e46d9f37cdcce64c3fc9563` contains the same notification subsystem path family.  
**Integration target:** `integration/full-reconciliation`  
**Audit type:** read-only source and migration review. No runtime tests or live database checks were performed.

## Executive result

The independent Marketplace notification implementation has a useful foundation: booking events enqueue delivery jobs transactionally; browser roles cannot directly read the private outbox; claim routines use row locks and `FOR UPDATE SKIP LOCKED`; provider callbacks are signature-checked and deduplicated; ambiguous provider outcomes are parked rather than blindly resent; and reminders are idempotently represented as appointment events.

It is **not ready for production activation or functional integration**. The highest-priority issues are consent revocation after enqueue, callback-ledger contamination by Salon/guest callbacks, and the absence of an activated dispatch/reminder schedule. Consent evidence and runtime acceptance also need strengthening.

## Findings

### P1 — queued messages can still be sent after a user opts out

**Evidence**
- `20261218200537_independent_notification_preferences_and_channel_consent_v1.sql` saves the user's email/SMS/WhatsApp preferences.
- The final outbox trigger definition in `20261219203910_notify_provider_customer_pending_reschedule_v1.sql` reads preferences when it creates jobs for a booking event.
- The final `claim_independent_notification_delivery_jobs` definition in `20261219210907_independent_notification_worker_reliability_v1.sql` claims every due `queued` or `retry` job. It does not join or re-check `independent_notification_preferences`, nor does the preference-save RPC suppress already queued jobs.
- Bounce/complaint handling separately suppresses queued/retry email jobs, demonstrating that suppression is possible, but ordinary user opt-out does not receive equivalent treatment.

**Impact**  
A user can turn off a channel after a notification job is enqueued but before it is dispatched. The worker can still send that message. This is especially material for SMS and WhatsApp, where explicit channel consent is required.

**Required remediation**
1. Re-check current channel preference and verified phone status atomically in the claim/send authorization boundary.
2. Suppress queued/retry jobs when a user withdraws channel consent.
3. Ensure a worker cannot race a preference update and send a message after the withdrawal has committed. Use a consistent lock/order or an atomic claim predicate.
4. Add regression tests for opt-out between enqueue and claim, opt-out concurrent with claim, re-opt-in, phone verification removal, and each channel.

### P1 — Salon and guest callbacks create permanently pending Marketplace ledger rows

**Evidence**
- `app/api/v1/notifications/resend/status/route.ts` records every supported Resend event in `independent_notification_delivery_events`, even when no independent job matches; in that case `delivery_job_id` is null.
- `app/api/v1/notifications/twilio/status/route.ts` likewise inserts every supported Twilio status event into the independent callback ledger before updating Salon, guest and independent jobs.
- Both handlers only mark the ledger event processed when an independent job was matched.
- The dispatcher replay path only replays events that have been linked to a delivery job.

**Impact**  
Normal Salon or guest delivery callbacks can leave null-linked, unprocessed rows in the independent callback ledger. They cannot be reconciled by the independent worker, and the Marketplace operations page counts them as pending callback reconciliation. This creates false operational alarms and unbounded pending-ledger growth.

**Required remediation**
1. Resolve the queue type before writing to the independent callback ledger.
2. Record callbacks for independent jobs in the independent ledger only; handle Salon/guest callbacks in their own ledger or mark them processed through their own queue-specific path.
3. Keep genuinely early independent callbacks pending only when they are eligible for later provider-reference matching.
4. Add tests for Resend and Twilio callbacks for all three queue types, including callbacks received before reference persistence.

### P1 — notification dispatch and reminders are not scheduled

**Evidence**
- `20261218195545_enable_pg_net_for_scheduled_notification_dispatch.sql` enables `pg_net`, but explicitly says the schedule remains disabled until a stable production URL and secret are configured.
- `20261218232220_independent_booking_reminders_v1.sql` defines an idempotent reminder-enqueue function and explicitly says it is intended for a 15-minute `pg_cron` job only after operations are approved.
- The Phase 2C-5 operations document states that no cron job or scheduler was enabled.
- A protected dispatch HTTP route exists, but the reviewed source does not establish a live scheduled caller.

**Impact**  
The code can enqueue and dispatch messages when invoked, but source presence alone does not establish automatic delivery or 24-hour/2-hour reminders. Without a separately approved scheduler or verified external worker, queued messages may remain queued.

**Required remediation**
1. Keep schedules disabled until delivery acceptance and separate activation approval.
2. Document the chosen scheduler, cadence, endpoint, secret rotation, timeout, retry, alerting and recovery procedures.
3. Verify dispatch and reminder schedules independently in a controlled environment before activation.
4. Never activate schedules or send real messages as part of this reconciliation audit.

### P1 — callback state changes span multiple independent writes

**Evidence**
- Resend callback handling writes the provider-event ledger, then updates Salon, guest and independent job tables using separate parallel database requests, then updates preferences/suppression in further requests.
- Twilio callback handling follows a similar multi-write pattern.
- These operations are not one database transaction.

**Impact**  
A partial failure can leave queue state, preference suppression and callback-ledger state inconsistent. Provider retries may repeat the handler, but idempotent individual updates do not make the whole cross-table operation atomic.

**Required remediation**
1. Move callback application into queue-specific transactional database RPCs, or introduce an equivalent durable processing state machine.
2. Make callback-event completion and all associated job/preference changes atomic for the relevant queue.
3. Preserve provider event deduplication and the current rule that ambiguous send outcomes are not automatically resent.
4. Test injected failures between each write and prove safe replay.

### P2 — channel consent evidence is too thin for an auditable consent record

**Evidence**
- `independent_notification_preferences` stores booleans and `sms_consent_at` / `whatsapp_consent_at`.
- SMS and WhatsApp require a verified Supabase Auth phone and an explicit preference toggle.
- The preference record does not preserve consent-text/version, capture source, actor/context, or a durable opt-out event history.
- The save RPC updates the current row but does not append a dedicated consent audit event.

**Impact**  
The application can determine the current preference and whether a phone is verified, but the source does not provide a complete historical record of what wording was accepted, how consent was obtained, or when it was withdrawn and re-granted.

**Required remediation**
- Add an append-only channel-consent event history with channel, action, timestamp, consent wording/version, source, and verified recipient identity.
- Preserve current preference state as a convenient projection, not the only evidence.
- Ensure consent capture and event history are committed atomically.
- Confirm applicable Kenya and destination-market messaging/privacy requirements before production activation.

### P2 — manual retry authority exists, but operational recovery is not fully demonstrated

**Evidence**
- `app/api/v1/notifications/retry/route.ts` routes independent retries through verified Supabase claims and the service-role-only `retry_independent_notification_delivery_job` RPC.
- The RPC checks an active profile, locks the job, verifies active owner/admin membership on the exact provider account, permits only failed/suppressed transitions, and writes a provider-account event in the same transaction.
- The independent operations page is read-only; it displays queue/callback status and does not expose a retry action.
- The retry authorization source exists in `20261220112614_independent_notification_retry_authorization_v1.sql`; `20261220114000_independent_notification_retry_authorization_v1.sql` is explicitly a no-op filename mirror.
- The Phase 2D Sequence 38 document refers to the later filename as the matching migration, while the no-op migration itself says the actual definition is in the earlier timestamped migration.

**Impact**  
The core authorization design is materially stronger than the earlier cross-provider retry path. However, operational staff need a clear provider-scoped recovery workflow, and the migration filename/ledger history needs reconciliation before any migration action.

**Required remediation**
1. Provide a provider-owner/admin recovery UI or a documented, authenticated operational workflow; do not grant arbitrary salon admins the ability to retry independent jobs.
2. Preserve the exact provider-account authorization and atomic audit event.
3. Compare both migration filenames against the live migration ledger and actual function definition. Do not replay either migration or synthesize ledger entries based on documentation.
4. Do not treat the historical statement that a migration was applied as current live-database verification.

### P2 — consent, callback and delivery acceptance coverage is incomplete

**Evidence**
- `tests/independent-notification-delivery-operations.test.ts` is predominantly source-contract testing.
- `tests/resend-webhook.test.ts` exercises signature verification for valid, modified, stale and malformed signatures.
- `supabase/tests/independent_notification_preferences_acceptance.sql` checks defaults, preference updates, denial of unverified SMS, and private table access.
- `supabase/tests/independent_booking_lifecycle_transactional_acceptance.sql` contains rollback-only booking/outbox/reminder/cancellation assertions.
- The reviewed test set does not establish end-to-end delivery through real provider test accounts, queue-specific callback isolation, opt-out-after-enqueue behavior, or fault-injected atomic callback recovery.

**Required remediation**
- Execute the existing Vitest and SQL acceptance suites only in a controlled test environment with suitable actors.
- Add database and API integration tests for the P1 findings above.
- Verify provider-side delivery and callback ordering with authorized test recipients.
- Keep all real customer messages and production scheduler activation separately approved.

## Controls worth preserving

- Booking event to outbox insertion is performed by a database trigger in the booking transaction.
- Outbox and provider callback tables have RLS enabled and browser-role access revoked.
- Claim RPCs are service-role-only and use `FOR UPDATE SKIP LOCKED`.
- Independent jobs use a unique event/recipient/channel key to prevent duplicate enqueue.
- Independent dispatch uses a ten-attempt retry budget and staged backoff; the five-attempt threshold in the same route applies to the separate Salon queue, not the independent queue.
- A stale processing lease or ambiguous provider response is parked for review rather than blindly resent.
- Resend webhook signatures use a time window and constant-time comparison; callback events are deduplicated.
- Twilio callback signatures are validated before processing.
- Provider callbacks arriving before the provider reference is persisted can be linked and replayed later for independent jobs.
- Bounce/complaint callbacks disable the independent email preference and suppress queued/retry email jobs.
- Reminder events are idempotent, and queued reminders are suppressed after appointment cancellation.
- Independent notification operations omit recipient contact details and message bodies from the admin-facing health page.

## Integration decision

**Do not merge the notification subsystem wholesale.** Retain the independent outbox and callback-recovery design as the baseline, then make focused, separately tested corrections for opt-out enforcement, queue-specific callback routing, transactional callback application, consent evidence and operational recovery.

Keep Salon, guest and independent Marketplace queues logically separated even if they share provider adapters or worker infrastructure. Do not let a Marketplace fix change Salon queue semantics without its own acceptance tests.

## Verification status and release gates

| Area | Status |
|---|---|
| Source and migration inspection | Reviewed at the source revision above |
| Vitest source-contract tests | Present; not executed in this audit |
| Resend signature unit tests | Present; not executed in this audit |
| SQL acceptance tests | Present; not executed in this audit |
| Authenticated callback / retry E2E | Not executed |
| Provider-side delivery | Not verified |
| Live Supabase migration ledger/schema | Not checked |
| Scheduler activation | Not enabled or verified |
| Production deployment | Not performed |
| Functional code integration | None |

**Decision:** hold production delivery activation and functional merge until P1 remediation and controlled acceptance are complete. No live database writes, provider credential changes, real message sends, scheduler activation, deployment, or changes to source branches were made during this audit.
