# Notification, migration and unique application reconciliation — 2026-12-29

**Destination:** `integration/full-reconciliation`  
**Source branches reviewed:** `feat/resend-email-notifications`, `phase-3-notifications-hardening`, `integration/phase3-notifications-reconciled`, `audit/p0-1-migration-reconciliation`, `feature/inventory`, `feature/salon-operations-workforce-redesign`, `feature/independent-marketplace-booking`, `security/platform-capability-remediation`, and the six-role prototype snapshot.  
**Canonical source inspected:** `82edb6f879e3957d841c78d0866db515208697c6`.  
**Safety:** repository reads and read-only live Supabase catalog/ledger queries only. No migration, SQL write, provider call, or production action was performed.

## 1. Notification branch reconciliation

### Retained on canonical

- The canonical notification dispatcher has separate Salon, guest and independent-provider delivery paths.
- Resend webhook request bodies are read with a 256 KiB bound and strict UTF-8 validation.
- Svix signature verification uses a five-minute timestamp window and constant-time signature comparison.
- PR #12 added bounded webhook body handling.
- PR #16 restored global email suppression checks for Salon and guest email jobs. A suppression lookup error fails closed and requeues rather than sending.
- The current dispatcher keeps independent-provider dispatch behavior; the older Phase 3 dispatcher was not copied over it.

### Legacy marketing migrations

The old `feat/resend-email-notifications` branch has numbered `0008_marketing_consent.sql` and `0009_soft_bounce_tracking.sql`. Their SQL bodies are byte-for-byte equivalent in purpose and schema to the canonical timestamped files:

- `20261213140829_0008_marketing_consent.sql`
- `20261213140844_0009_soft_bounce_tracking.sql`

The selected live project's migration ledger contains versions `20261213140829` and `20261213140844`. The live catalog confirms `email_suppressions` and `email_soft_bounces` exist. Therefore the old numbered migrations are historical duplicates and must not be imported or replayed.

The legacy `app/api/webhooks/resend/route.ts` is not imported. It reads the body without the canonical byte limit and performs event deduplication and multi-table writes in application code. The canonical versioned webhook path has bounded parsing and queue-specific provider event ledgers.

### Phase 3 atomic webhook migrations — held

The Phase 3 branch contains four migrations not present in the canonical source tree or the inspected live migration ledger:

- `20261214121000_resend_webhook_idempotency.sql`
- `20261214121500_process_resend_webhooks_atomically.sql`
- `20261214122000_email_first_delivery_pipeline.sql`
- `20261214133000_appointment_transactional_email_reliability.sql`

These are **not safe to cherry-pick as-is**:

1. The proposed `20261214121000` creates `resend_webhook_events` with `email_id` and `received_at`. The existing live table instead has `event_id`, `event_type`, `email`, and `created_at`. The two schemas are incompatible.
2. The proposed atomic RPC `process_resend_webhook_event(text,text,text,text,text)` is absent from the live function catalog. Its SQL assumes the Phase 3 table layout and older queue/notification semantics.
3. The email-claim migration replaces Salon/guest claim functions and depends on exact preference and queue contracts. The live function catalog does not expose the proposed claim function names.
4. The appointment reliability migration replaces `set_appointment_status_for_salon` and related functions. It must not overwrite the newer canonical appointment authorization, booking, payment and notification behavior.
5. The proposed webhook RPC applies Salon/guest state transitions atomically, but the current canonical route also handles distinct Salon and independent-provider callback ledgers. Those queue boundaries must remain explicit.

The design intent is retained: callback processing should be transactional, replay-safe, queue-specific, and preserve hard-bounce/complaint suppression. A future implementation must be adapted to the current live schema and canonical event-ledger model, then tested in disposable PostgreSQL before any separately approved live migration.

### Current live verification

Read-only queries against project `lilland-salon` (`tqcrorcnawcdlvscztfr`) confirmed:

- `email_suppressions` exists with `email`, `reason`, `source_event_id`, `details`, `created_at`.
- `email_soft_bounces` exists with `email`, `bounce_count`, `last_event_id`, `updated_at`.
- `resend_webhook_events` exists with the existing four-column shape described above.
- `salon_notification_delivery_events` and `independent_notification_delivery_events` exist as separate provider callback ledgers.
- `mark_notification_delivery_delivered(uuid,text)` exists.
- `process_resend_webhook_event`, `claim_email_notification_delivery_jobs`, and `claim_guest_email_notification_jobs` are absent under those exact names.

No live objects were modified.

## 2. Migration source-history reconciliation

- The canonical migration directory is now a large timestamped source history, not the nine-file snapshot described in an older audit note.
- The legacy numbered `0008`/`0009` marketing migrations are represented by timestamped canonical migrations and live ledger records.
- The four Phase 3 migrations above are source-only and unresolved against the current schema. Do not add them under their original timestamps.
- The old Phase 1 tenant migrations and Phase 2 payment migrations remain excluded from bulk merge/replay. The existing tenant, branch, payment and notification schema must be treated as the compatibility baseline.
- The audit branch is highly divergent and contains a broad repository snapshot; it is not a safe migration-only cherry-pick source.
- Do not synthesize historical migration entries or backfill the live migration ledger to match filenames.

## 3. Remaining unique application code

### Inventory UI/API — identified but not eligible for direct port

The `feature/inventory` / workforce snapshot contains unique inventory application files that are absent from canonical, including:

- `app/app/[role]/inventory/page.tsx` and the inventory detail page.
- `app/api/v1/salon/inventory/**` routes.
- `components/inventory/**`, `lib/salon/inventory.ts`, and `lib/salon/inventory-server.ts`.

The current 17-table canonical inventory foundation is materially different from the older UI/API contract. The donor code expects fields and objects such as:

- `inventory_products.sku`, `barcode`, `unit_of_measure`, `purchase_cost_minor`, `retail_price_minor`, and `reorder_level`;
- `inventory_stock_balances`, `inventory_branch_costs`, and `inventory_movements`;
- direct product inserts and legacy RPCs such as `transfer_inventory_stock_for_salon`.

The approved 17-table foundation instead separates products, variants, units, packaging, barcodes, price history, custody accounts, batches, locations and ledger records. Its migration explicitly withholds stock-writing RPCs until the role permission matrix is approved. A direct UI/API merge would therefore create schema/API mismatches and could expose write paths that the new foundation intentionally keeps closed.

**Disposition:** retain the donor UI as a design/reference source only. Port it later against the approved variant/custody/ledger model and the canonical guarded RPCs. Do not merge the old routes or helpers unchanged.

### Workforce

The workforce and inventory donor names share the same historical snapshot. Canonical already contains the newer workforce application and database controls; no older route replacement is warranted from the inspected diff. The donor remains a reference for any specifically identified missing screen, not a wholesale merge source.

### Marketplace and platform owner

The Marketplace and security snapshots are highly divergent. The canonical branch already contains the current Marketplace booking, profile/media, moderation, suspension and platform-owner control-plane implementations. The previously reviewed canonical routes have stronger authorization, tenant scoping and publication/consent constraints than the older donor versions. No replacement was made.

### Six-role demo prototype

The static six-role screens remain UX references only. Their actions are browser simulations, not authenticated API/RPC workflows. They do not prove tenant isolation, financial transactions, notification delivery or audit persistence. Do not port simulated actions into production.

## 4. Reconciliation decisions

| Area | Decision |
|---|---|
| Global email suppression for Salon and guest dispatch | Retain canonical implementation; PR #16 merged |
| Bounded Resend webhook body and signature verification | Retain canonical implementation |
| Legacy marketing migrations 0008/0009 | Already represented by timestamped canonical migrations and live ledger; do not duplicate |
| Phase 3 atomic Resend migrations | Hold; adapt only after schema-specific design and disposable PostgreSQL acceptance |
| Legacy inline Resend webhook route | Do not import |
| Old inventory UI/API | Hold for rewrite against the 17-table schema and guarded RPCs |
| Workforce donor snapshot | No wholesale merge; canonical is newer |
| Marketplace/security donor snapshots | No wholesale merge; canonical implementations retained |
| Static role demo pages | UX reference only |

## 5. Release boundary

- No changes to `main`.
- No live Supabase schema, data, grants, policies, or migration-ledger writes.
- No Resend, Twilio, or M-Pesa provider calls.
- M-Pesa remains disabled.
- No production deployment.
- The approved Render preview was updated to canonical commit `82edb6f879e3957d841c78d0866db515208697c6`; Render reported build and deploy succeeded and status `live`.
- Authenticated browser acceptance remains a separate gate.
