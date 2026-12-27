# Notification Cross-Branch Reconciliation

**Target:** `integration/full-reconciliation`  
**Reviewed snapshots:**
- Marketplace: `feature/independent-marketplace-booking` — `2144dfe994d661029040fd7847a9a0cbed506fe8`
- Security: `security/platform-capability-remediation` — `d679b5e8ffeae2414e46d9f37cdcce64c3fc9563`
- Phase 3 hardening: `phase-3-notifications-hardening` — `4ef87b1706e14958004b2632203fd312285cc4c8`
- Phase 3 reconciled / operations snapshot: `integration/phase3-notifications-reconciled` — `d18bef9ff6c7ce64d9845231fd6453d8c996b227`
- Resend legacy feature: `feat/resend-email-notifications` — `dd145cba59dc098cbc665c869ff38b1668ebf9f0`

**Audit type:** read-only source comparison plus live Supabase catalog/ledger inspection on 2026-12-27. No code was merged, no live data was changed, and no tests or provider sends were run.

## Executive result

The Marketplace and security branches contain byte-identical versions of the current independent Marketplace dispatch, retry and Resend webhook routes:
- `dispatch/route.ts`: blob `95778b27f6b0a925aa2346ffd1c228fc88c1051c`
- `retry/route.ts`: blob `1441f048ee9a5909819ab85bb577fd355db4a2b6`
- `resend/status/route.ts`: blob `7c0e7d693cabf44d63ef6a626997a359372634e4`
- independent worker reliability migration: blob `381cd7999177fe3fb6db6dff23c17b094928d3d8`

The Phase 3 hardening branch contains a materially different notification implementation. It has stronger legacy Salon/guest Resend processing and global email-suppression controls, while the Marketplace branch adds independent-provider queueing, provider callback replay and conservative ambiguous-outcome handling. These are complementary capabilities, not interchangeable versions.

The `integration/phase3-notifications-reconciled` snapshot contains an older dispatch/retry/webhook set and does not contain the later Phase 3 atomic Resend RPC migrations or the independent Marketplace reliability migration. The older `feat/resend-email-notifications` branch contains only the legacy `app/api/webhooks/resend/route.ts` handler among the inspected notification paths; it is not a replacement for the modern worker.

## Cross-branch findings

### P1 — Marketplace dispatch regresses Phase 3 hard-bounce suppression for Salon and guest queues

**Phase 3 hardening source**
- `app/api/v1/notifications/dispatch/route.ts` checks `email_suppressions` before sending Salon email and guest email.
- It fails closed if the suppression lookup fails and parks the job for retry.
- It suppresses messages whose recipient is on the global suppression list.

**Marketplace/security source**
- The same dispatch route was extended to process the independent queue.
- In that revision, the legacy Salon and guest send loops no longer perform the Phase 3 `email_suppressions` checks.
- The route therefore combines newer independent Marketplace handling with older/less complete Salon and guest send behavior.

**Integration requirement**  
Retain the Phase 3 hard-bounce/complaint suppression checks for Salon and guest jobs while adding the independent queue. Do not replace the complete dispatch handler with the Marketplace version wholesale. Add regression tests proving that global suppression remains effective for Salon and guest queues and that independent channel preferences remain separately enforced.

### P1 — Marketplace Resend webhook path replaces atomic Salon/guest processing with non-transactional multi-write handling

**Phase 3 hardening source**
- `supabase/migrations/20261214121000_resend_webhook_idempotency.sql` creates the private Resend event ledger.
- `supabase/migrations/20261214121500_process_resend_webhooks_atomically.sql` defines `public.process_resend_webhook_event`.
- The Phase 3 webhook route validates a bounded request body, validates event structure, extracts recipient/bounce type, then calls the service-role-only RPC.
- The RPC inserts the deduplication record and applies Salon/guest queue changes and hard/soft bounce suppression in one database transaction.

**Marketplace/security source**
- The newer `app/api/v1/notifications/resend/status/route.ts` records all supported provider callbacks in `independent_notification_delivery_events`, then performs separate writes across Salon, guest and independent job tables.
- The independent callback ledger is appropriate for the Marketplace provider-reference replay problem, but it should not displace the existing atomic Salon/guest Resend transaction.
- The Marketplace route also lacks the Phase 3 bounded-body parsing and the detailed soft-vs-hard bounce handling.

**Integration requirement**
1. Route independent job callbacks into an independent-specific transactional processor that preserves early-callback linking and replay.
2. Route Salon/guest callbacks through the Phase 3 `process_resend_webhook_event` transaction (or a reviewed replacement with equivalent behavior).
3. Do not insert Salon/guest events into the independent callback ledger.
4. Preserve bounded payload parsing, event validation, hard-bounce suppression and the existing soft-bounce threshold policy for the Salon/guest queues.
5. Test callback idempotency and partial-failure recovery separately for each queue.

### P1 — Phase 3 atomic Resend migrations are absent from Marketplace/security and Phase 3 reconciled snapshots

The two Phase 3 migrations above are present on `phase-3-notifications-hardening`, but absent from the Marketplace, security and `integration/phase3-notifications-reconciled` snapshots reviewed.

This is a source-lineage difference, not proof of live database state. The migrations must not be cherry-picked or applied until the live migration ledger and actual schema/function definitions are reconciled. Preserve their design intent in the integration plan, but first establish whether equivalent objects already exist in the target database.

### P2 — older Resend feature branch is historical reference, not an integration base

The `feat/resend-email-notifications` snapshot contains a legacy `app/api/webhooks/resend/route.ts` implementation. It validates Svix signatures and writes suppression records, but its event deduplication and cross-table writes are performed in the route rather than through the later Phase 3 atomic RPC. It also lacks the modern independent-provider queue and callback-replay model.

Do not copy this legacy route over the modern `/api/v1/notifications/resend/status` handler. Use it only as historical context if an unrepresented behavior needs tracing.

### P2 — notification architecture should remain queue-aware

The reviewed branches show three distinct delivery domains:
- Salon transactional notifications, scoped by salon and channel preferences.
- Guest notifications, using encrypted payloads and invite/hold validity.
- Independent Marketplace notifications, scoped by provider account and independent booking events.

They may share provider adapters and a dispatch process, but callback routing, retry authority, consent state, suppression and audit must remain queue-specific. A single provider callback must never create misleading pending records in an unrelated queue's ledger.

## Recommended integration design

1. **Dispatch:** start with Phase 3 hardening's bounded send/suppression behavior for Salon and guest queues; add the independent worker's separate ten-attempt budget, provider idempotency key, guarded sent-state persistence, ambiguous-outcome parking and callback replay.
2. **Resend callbacks:** retain the Phase 3 atomic RPC for Salon/guest; introduce a distinct independent callback RPC/ledger path with queue resolution before event insertion. Avoid multi-request application-level state transitions.
3. **Twilio callbacks:** route by exact provider reference and queue type; only independent callbacks enter the independent ledger. Apply state transitions transactionally and monotonically.
4. **Consent:** enforce current preferences at claim/send time and suppress queued jobs after opt-out. Keep provider hard-bounce/complaint suppression independent from user preference state.
5. **Retry:** preserve Salon-scoped admin retry, guest salon scoping and the independent exact-provider-account owner/admin RPC. Never broaden retry authority to any salon admin.
6. **Scheduler:** retain the disabled-by-default posture until authenticated delivery, callback and reminder acceptance passes and activation is separately approved.
7. **Migrations:** reconcile Phase 3 atomic Resend migrations, independent outbox/reliability migrations, duplicate retry-migration aliases and the live ledger before creating any new forward migration.

## Live Supabase reconciliation addendum — 2026-12-27

Target project: `lilland-salon` (`tqcrorcnawcdlvscztfr`). All queries in this addendum were read-only.

### P1 — required Phase 3 email claimers and atomic Resend processor are absent from the live database

The live migration ledger contains the independent notification migrations and the earlier guest-notification foundations, including:
- `20261213184243 guest_booking_claim_foundation`
- `20261218195241 independent_booking_notification_outbox_v1`
- `20261218195338 independent_booking_notification_event_fk_fix_v1`
- `20261218195545 enable_pg_net_for_scheduled_notification_dispatch`
- `20261218200537 independent_notification_preferences_and_channel_consent_v1`
- `20261218232220 independent_booking_reminders_v1`
- `20261219210907 independent_notification_worker_reliability_v1`
- `20261220112614 independent_notification_retry_authorization_v1`

The following Phase 3 source migration versions are not present in the inspected live ledger:
- `20261214121000_resend_webhook_idempotency.sql`
- `20261214121500_process_resend_webhooks_atomically.sql`
- `20261214122000_email_first_delivery_pipeline.sql`
- `20261214133000_appointment_transactional_email_reliability.sql`

Live function catalog checks confirmed these exact functions are absent:
- `public.process_resend_webhook_event(text,text,text,text,text)`
- `public.claim_email_notification_delivery_jobs(integer)`
- `public.claim_guest_email_notification_jobs(integer)`
- `public.get_guest_booking_claim_for_signup(text)`

Live counterparts that do exist:
- `public.claim_notification_delivery_jobs(integer)`
- `public.claim_guest_notification_jobs(integer)`
- `public.claim_independent_notification_delivery_jobs(integer)`
- `private.enqueue_independent_booking_notifications()`
- `private.enqueue_independent_booking_reminders()`

The three live claim functions inspected have EXECUTE grants only to `postgres` and `service_role`; no PUBLIC, anon or authenticated execute grant was found. The existing guest claimer is not a drop-in replacement for the email-only guest claimer because its contract is the earlier multi-channel queue. The independent claimer is scoped to the independent queue and does not replace the missing Salon/guest email claimers.

The live database does contain `resend_webhook_events`, `email_suppressions`, `email_soft_bounces`, `notification_delivery_jobs`, `guest_notification_delivery_jobs`, and the independent notification tables. Table presence does not substitute for the missing transactional processor or email-only claim functions.

### P1 — dispatch and reminder schedules are not configured in live pg_cron

The live database has both `pg_cron` and `pg_net installed. Four active cron jobs were returned, but they are limited to:
- scheduled-shift auto clock-out;
- approved early-start transition;
- provider trial expiry/downgrade;
- provider Free-period rollover.

No active cron job invokes notification dispatch, guest email delivery, independent notification dispatch, or independent booking reminders. The reminder enqueue function exists, but the corresponding scheduled invocation does not. The earlier migration enabling `pg_net` only enables the extension; it does not schedule dispatch.

This is a confirmed live scheduling gap, not merely an absence of scheduler configuration in the checked-in source. Do not create or activate a schedule during reconciliation. A scheduler requires separate operational approval after delivery acceptance, secret management, monitoring and failure-recovery procedures are in place.

### Integration decision

1. Recover and review the source definitions for the missing guest signup lookup, atomic Resend processor and email-only claimers; do not infer or recreate them from names.
2. Reconcile the missing migration versions against the live object definitions and migration ledger before any migration proposal. Do not replay the appointment transactional-email migration; it remains isolated for disposable-database acceptance only.
3. Preserve Phase 3 suppression checks for Salon and guest jobs while integrating the independent queue.
4. Keep provider callback handling queue-aware and transactional. Do not use the legacy `feat/resend-email-notifications` route as the integration base.
5. Leave all notification/reminder cron schedules disabled until a separately approved acceptance and operations plan is complete.

## Verification status

| Check | Result |
|---|---|
| Marketplace vs security route identity | Confirmed by identical blob SHAs for inspected routes |
| Phase 3 dispatch/webhook differences | Confirmed by source comparison |
| Phase 3 atomic Resend RPC source | Present on Phase 3 hardening snapshot |
| Phase 3 atomic RPC migration presence on other snapshots | Absent from inspected Marketplace, security and Phase 3 reconciled snapshots |
| Live migration ledger/schema | Read-only inspected; four Phase 3 email migrations and four required functions absent, while independent notification schema/functions exist |
| Live pg_cron schedules | Four active non-notification jobs; no dispatch/reminder schedule |\n| Runtime tests / provider delivery | Not executed |
| Functional integration | None |

**Decision:** no wholesale notification merge. The integration should be a deliberate combination of Phase 3's hardened Salon/guest behavior and Marketplace's independent queue reliability, with the P1 fixes in `MARKETPLACE_NOTIFICATION_DELIVERY_AUDIT.md` completed before activation.
