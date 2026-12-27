# Walk-in, QR check-in and queue lifecycle reconciliation

**Target branch:** `integration/full-reconciliation`  
**Reviewed source:** `integration/full-reconciliation`, `feature/independent-marketplace-booking`, `security/platform-capability-remediation`, `phase-3-notifications-hardening`  
**Live database:** `lilland-salon` (`tqcrorcnawcdlvscztfr`)  
**Audit date:** 2026-12-27  
**Audit type:** read-only source and live catalog/ledger inspection. No queue entries, appointments, QR credentials, migrations or live data were changed.

## Executive decision

The Marketplace/security donor branches contain a complete Salon walk-in and QR queue workflow, and the live database contains the corresponding tables, triggers, functions, constraints and migration history. The integration branch does not contain the corresponding walk-in, queue, public check-in, booking-invite or branch QR API routes. The workflow is therefore not integrated into the reconciliation target.

**P1 — feature/API gap:** integration is missing the donor's QR check-in and queue route surface. This is a release blocker if walk-in/QR functionality is in the release scope. The live database already has the required objects, so this is not a reason to replay historical migrations; the missing work is source/API reconciliation and acceptance.

**P2 — stale queue lifecycle:** the public queue status endpoint reports an old active queue entry as `expired` when its queue date is before today, but this is a presentation-only status. The inspected live functions do not persist the terminal status, and the live cron catalog contains no queue/walk-in/offer cleanup job. Old `waiting`/`called` rows can therefore remain non-terminal in storage even though the public view masks them.

## 1. Cross-branch source comparison

The donor branch contains:
- `POST app/api/v1/public/check-in/[token]/route.ts` — public QR check-in.
- `GET app/api/v1/public/queue/[accessToken]/route.ts` — customer queue status.
- `POST app/api/v1/public/booking-invites/[token]/accept/route.ts` — authenticated customer invitation acceptance.
- `GET/POST app/api/v1/salon/branches/[id]/checkin-qr/route.ts` — manager QR recovery and rotation.
- `GET/PATCH app/api/v1/salon/queue/route.ts` — staff queue read and atomic transition.
- `POST app/api/v1/salon/queue/offer/route.ts` and `POST .../offer/reissue/route.ts` — appointment offer and invitation reissue.
- `POST app/api/v1/salon/walk-ins/route.ts` and availability route — receptionist-created walk-in appointments.
- Staff queue, walk-in and QR management pages/components, plus queue/check-in tests.

These exact route paths were not found on `integration/full-reconciliation`. The integration branch therefore cannot expose the donor's end-to-end workflow through its current API surface.

## 2. Positive controls confirmed in donor source and live database

### Public QR check-in
- QR tokens are random high-entropy values; the database stores a SHA-256 hash for lookup and encrypted token material for authorized manager recovery.
- QR rotation revokes the previous active token and records the new token hash/ciphertext/IV/tag through a privileged RPC.
- The public check-in route validates token format, request schema, Kenyan phone format, notification consent and contact channel.
- It rate-limits by IP and phone, requires an idempotency key and a separate queue-access token.
- The database RPC resolves an active, non-revoked QR and active branch before creating the queue entry.
- It takes a branch/key advisory transaction lock before the idempotency lookup and queue counter update.
- It compares the stored request fingerprint on replay and rejects a changed payload with `idempotency_key_conflict`.
- Queue numbering is allocated atomically by the branch/date counter's upsert.
- Age category and price are snapshotted at check-in; non-adult categories require configured pricing.
- Reception/management notification rows are created transactionally for the assigned branch.

### Appointment offers and queue transitions
- Offer creation locks the queue entry, validates salon/branch scope, checks active service and stylist membership/service qualification, and serializes reservations using a staff advisory lock.
- The offer creates a bounded slot hold and invitation record, then changes the queue entry to `offered` and writes an audit record.
- Reissue invalidates earlier unconsumed tokens and retains the original hold expiry.
- Queue transitions lock the queue row, enforce allowed status/action pairs and branch assignment, release held slots and invalidate unused invitations when an offered entry is returned, left or cancelled.
- Queue transitions record audit events and customer notifications in the same transaction.
- Invitation acceptance requires an authenticated active customer profile; the same customer can replay an already-consumed invitation and receive the existing appointment ID.
- Appointment creation, hold claiming, queue conversion, invitation consumption, notification and audit writes are performed inside the acceptance RPC transaction.

### Queue/appointment synchronization
- The live `sync_walkin_queue_status_from_appointment` trigger mirrors appointment `in_service`, `completed`, `cancelled` and `no_show` transitions into the linked queue row.
- Completion timestamp is set once when the appointment completes.
- The trigger only updates queue rows linked by appointment ID and salon ID and currently in `converted` or `in_service`.
- The live schema has composite salon/branch/service foreign keys, unique branch/day queue numbers, unique branch/idempotency keys, unique access-token hashes, unique invitation token hashes and valid status/price/contact checks.
- RLS is enabled on `walk_in_queue_entries`, `walk_in_queue_counters`, `appointment_slot_holds`, `branch_checkin_qr` and `walk_in_booking_invites`.
- The inspected privileged QR/queue/invite RPCs have EXECUTE grants only to `postgres` and `service_role`; no anon/authenticated/PUBLIC execute grant was returned.

## 3. P2 — old queue entries are masked as expired but not terminalized

The public queue GET route calculates:
- `staleQueueDay = entry.queue_date < nairobiToday() && status in waiting/called/offered`
- `visibleStatus = staleQueueDay ? 'expired' : entry.status`

This does not update the stored `walk_in_queue_entries.status`. The staff queue GET route filters to today's queue date, so old active rows disappear from the operational queue without being terminalized by that route.

The live `expire_walkin_appointment_offers` function only:
- expires overdue held slot holds;
- shortens expiry on associated unconsumed invitations;
- returns `offered` queue entries to `waiting` when no live hold remains.

It does not expire stale-day `waiting` or `called` entries. The live cron query returned no active job whose command references walk-ins, queue, check-in or appointment offers.

**Required remediation:** add a reviewed, idempotent day-boundary cleanup operation that terminalizes prior-day active queue entries, expires/revokes their access tokens and invitations, releases any associated still-held slots, and writes a durable audit event. It must not modify converted entries or linked appointments. Schedule it only after a separate scheduler-change approval; no cron job was created during this audit.

## 4. P2 — queue position semantics need one canonical contract

The donor's staff queue uses `queuePositions`, which counts only `waiting` entries; called and offered entries receive no numeric position. The public queue endpoint also returns a position only while the entry is `waiting`. The SQL check-in RPC's initial/replay position calculation counts `waiting` and `called` entries, however.

This creates a response-contract inconsistency: immediately after check-in or idempotent replay, the returned position may include called entries, while subsequent public polling and the staff queue exclude them.

**Required remediation:** choose and document one definition. Recommended: position means number of waiting entries ahead, with the current called/offered customer represented by status rather than a waiting position. Align the initial check-in RPC, replay path, public queue GET and staff queue projection; add tests for waiting/called/offered mixtures and cross-branch/day isolation.

## 5. P2 — walk-in guest creation has a multi-step identity boundary

The receptionist walk-in route can create a guest Auth user, upsert a profile, create the salon-customer link, expire holds and then call the booking RPC. On later failure it attempts to delete the newly created Auth user. The appointment/price/audit writes themselves are transactional inside the database RPC, but the entire Auth/profile/customer-link plus appointment flow is not one transaction.

**Required remediation:** review cleanup behavior for failures at each step and ensure no orphan profile/customer-link remains after Auth-user deletion. Prefer a dedicated idempotent guest-provisioning operation or a compensating cleanup routine with explicit ownership checks. Add fault-injection tests for failure after Auth creation, profile upsert, salon-customer linking, hold expiry and booking RPC. This is not evidence that an orphan currently exists; no user data was inspected or changed.

## 6. Queue lifecycle and payment boundary

The queue-to-appointment invitation acceptance creates a pending appointment with a configured payment-hold expiry and deposit percentage snapshot. The customer is notified to pay the deposit before the hold expires. The appointment's authoritative payment state remains in the Salon payment ledger; queue conversion itself does not mean paid or confirmed.

Preserve these invariants:
- `offered` is only a temporary slot-hold/invitation state, not a confirmed appointment.
- `converted` means an appointment record exists; it does not mean the deposit was paid.
- An expired/released offer must not be accepted.
- A consumed invite can be replayed only by the same customer and must return the existing appointment, not create another.
- Appointment payment/cancellation/completion transitions remain governed by the appointment and payment RPCs, not by direct queue status writes.
- A queue entry's `appointment_id` is nullable with `ON DELETE SET NULL`; any future appointment deletion path must be reviewed so it cannot silently leave a converted queue row without an appointment.
- Do not add inventory reservation/consumption side effects to queue conversion until the inventory write workflow and permission matrix are approved.

## 7. Live migration lineage

The live ledger contains:
- `qr_queue_age_pricing_foundation`
- `qr_queue_foreign_key_indexes`
- `sync_walkin_queue_appointment_status`
- `serialize_walkin_slot_reservations`
- `age_price_reception_walkins`
- `fix_reception_walkin_idempotency`
- `reissue_walkin_booking_invite`
- `atomic_walkin_queue_transitions`
- `persist_encrypted_branch_checkin_qr_tokens`
- `optimize_walkin_queue_position_lookup`
- `qr_checkin_and_balance_payment_boundary_v1`

The donor contains a second source file named `20261220114230_qr_checkin_and_balance_payment_boundary_v1.sql`, while the live ledger records `20261220114138_qr_checkin_and_balance_payment_boundary_v1`. Do not replay either file based on filename comparison. Recover and compare exact source/catalog definitions before proposing any forward-only change.

## 8. Required integration sequence

1. Port the donor's QR, walk-in, queue, offer, invite, public status and branch QR management routes/pages to the integration application, preserving API contracts and tenant boundaries.
2. Align queue position calculation across check-in response, replay, public polling and staff queue.
3. Add a safe day-boundary queue cleanup function and tests; obtain separate approval before scheduling it.
4. Make guest Auth/profile/customer-link provisioning failure-safe and idempotent.
5. Add rollback-only SQL concurrency tests for same-key QR retries, different-payload key conflicts, counter allocation, simultaneous slot offers, normal booking versus held slots, invitation acceptance races, invite expiry/reissue and queue cancellation.
6. Run Vitest/typecheck/build and authenticated browser acceptance only after the routes are ported. No such execution is claimed by this report.

## Verification status

| Check | Result |
|---|---|
| Cross-branch route/source comparison | Source reviewed |
| Live QR/queue/invite tables and constraints | Read-only inspected |
| Live RLS on queue/QR/hold/invite tables | Confirmed enabled |
| Live privileged RPC EXECUTE grants | Read-only inspected |
| Live QR/queue migration ledger | Read-only inspected |
| Relevant active cron jobs | None returned |
| Queue/appointment records inspected or changed | No |
| Live DB writes/migrations/scheduler changes | Not performed |
| Vitest / typecheck / build / SQL concurrency tests | Not run |
| Authenticated browser acceptance | Not run |
| Production deployment or merge to main | Not performed |

**Decision:** the donor and live database contain a robust foundation for QR check-in and walk-in queue operations, but the integration branch lacks the API/UI surface. Porting is required before the feature can be accepted. Queue-day terminalization and position semantics need correction before the workflow is treated as operationally complete.
