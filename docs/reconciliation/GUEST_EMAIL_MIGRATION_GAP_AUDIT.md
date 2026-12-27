# Guest Booking and Email Migration Gap Audit

**Review branch:** `integration/full-reconciliation`
**Live project:** `lilland-salon` (`tqcrorcnawcdlvscztfr`)
**Review date:** 2026-12-27
**Review type:** Source retrieval from known branches and read-only Postgres catalog inspection. No writes.

## Summary

Five timestamped guest-booking/email migration files were previously found in source trees but had no matching live migration-ledger records. The current inspection confirms that some related database objects exist, but the expected server-side helper and webhook processing functions were not found. This is a partial schema/source state, not evidence that the five migrations were applied.

## Source retrieval

The file `20261214120000_guest_booking_compulsory_account_completion.sql` was recovered from both:
- `feature/salon-operations-workforce-redesign`
- `integration/phase3-notifications-reconciled`

Both refs returned the same blob SHA: `6f94de2c19d01a78dff595215419ce5259fd5e43`.

It defines `public.get_guest_booking_claim_for_signup(text)` as a SECURITY DEFINER server-only lookup, validates a 64-character lowercase SHA-256 hex token hash, and returns only an unclaimed, unexpired claim linked to a pending guest appointment whose payment hold remains valid. It revokes execution from PUBLIC, anon and authenticated, then grants execution to service_role.

The other four files were not retrievable from the reviewed refs:
- `20261214121000_resend_webhook_idempotency.sql`
- `20261214121500_process_resend_webhooks_atomically.sql`
- `20261214122000_email_first_delivery_pipeline.sql`
- `20261214133000_appointment_transactional_email_reliability.sql`

Attempts to fetch these from `feature/salon-operations-workforce-redesign`, `integration/phase3-notifications-reconciled`, and `feat/resend-email-notifications` returned 404. This is not proof the files do not exist in a local backup, fork, archived ref, or PR patch.

## Live database observations

### `public.guest_booking_claims`

The table exists with:
- UUID identity, salon and appointment linkage;
- a 32-byte `token_hash`;
- expiry and claim timestamps;
- paired `claimed_at` / `claimed_by` state validation;
- unique appointment claim and composite appointment/salon FK.

RLS is enabled but not forced. Table ACL grants full privileges only to postgres and service_role. No RLS policies were returned.

**Important gap:** the live catalog query found no function matching `get_guest_booking_claim_for_signup` or other guest-booking-claim helper. Therefore, the recovered migration's core lookup function is absent from the live schema at inspection time, despite the backing claim table existing.

### `public.resend_webhook_events`

The table exists with only four columns: `event_id`, `event_type`, `email`, and `created_at`. It has a primary key on `event_id`. RLS is enabled but not forced, and no RLS policies were returned. The table ACL grants no SELECT/INSERT/UPDATE/DELETE privileges to anon or authenticated; the ACL listing shows only MAINTAIN for those roles, while postgres and service_role have full table privileges.

**Important gap:** the live catalog query found no function matching the Resend webhook or processing patterns searched. The table alone does not establish idempotent, atomic webhook processing or a complete email delivery pipeline.

## Reconciliation decision

- Do not apply any of the five migrations just because they are absent from the ledger.
- Do not treat the existing claim or webhook tables as proof that their full pipelines are installed.
- Recover the four missing SQL files and compare the recovered source to live columns, constraints, indexes, triggers, RLS, grants and function definitions.
- For the guest claim migration, determine whether the missing helper function was intentionally omitted, dropped later, or never applied. Only then prepare a separately approved forward-only correction if required.
- For Resend, verify webhook signature validation, event idempotency, atomic event processing, retry behavior, delivery status transitions and appointment email triggers before accepting the pipeline.

## Verification and safety

- One of five source migration files recovered from two branches: yes.
- Four source files recovered: no.
- Live table/column/constraint/RLS/ACL inspection: read-only.
- Guest claim lookup function present in live catalog: no matching function found.
- Resend webhook processing function present in live catalog: no matching function found.
- Runtime, webhook delivery, retry, or browser tests: not run.
- Live SQL changes or migrations applied: none.
- Production deployment: none.
