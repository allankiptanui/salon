# Notification Cross-Branch Reconciliation

**Target:** `integration/full-reconciliation`  
**Reviewed snapshots:**
- Marketplace: `feature/independent-marketplace-booking` — `2144dfe994d661029040fd7847a9a0cbed506fe8`
- Security: `security/platform-capability-remediation` — `d679b5e8ffeae2414e46d9f37cdcce64c3fc9563`
- Phase 3 hardening: `phase-3-notifications-hardening` — `4ef87b1706e14958004b2632203fd312285cc4c8`
- Phase 3 reconciled / operations snapshot: `integration/phase3-notifications-reconciled` — `d18bef9ff6c7ce64d9845231fd6453d8c996b227`
- Resend legacy feature: `feat/resend-email-notifications` — `dd145cba59dc098cbc665c869ff38b1668ebf9f0`

**Audit type:** read-only source comparison. No code was merged and no tests or live database checks were run.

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

## Verification status

| Check | Result |
|---|---|
| Marketplace vs security route identity | Confirmed by identical blob SHAs for inspected routes |
| Phase 3 dispatch/webhook differences | Confirmed by source comparison |
| Phase 3 atomic Resend RPC source | Present on Phase 3 hardening snapshot |
| Phase 3 atomic RPC migration presence on other snapshots | Absent from inspected Marketplace, security and Phase 3 reconciled snapshots |
| Live migration ledger/schema | Not checked |
| Runtime tests / provider delivery | Not executed |
| Functional integration | None |

**Decision:** no wholesale notification merge. The integration should be a deliberate combination of Phase 3's hardened Salon/guest behavior and Marketplace's independent queue reliability, with the P1 fixes in `MARKETPLACE_NOTIFICATION_DELIVERY_AUDIT.md` completed before activation.
