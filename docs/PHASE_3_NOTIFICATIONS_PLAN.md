# Phase 3 — Customer and staff notifications

**Working branch:** `phase-3-notifications-hardening`  
**Base:** `feature/salon-operations-workforce-redesign`  
**Scope:** implement and verify Resend transactional email and consent-based marketing email on this branch. No merge, deployment, production migration, or live customer email is authorized by this plan.

## Phase transition

The guest-account E2E implementation is complete on the base feature branch. The latest CI run for that implementation passed. The separate real Supabase Auth + Mailpit acceptance run remains pending because no dedicated disposable Lilland Supabase project is available; the live salon project is not a safe test target.

Phase 3 begins with email notifications. SMS/WhatsApp delivery is not included until a provider, sender identity, pricing, opt-in policy and test environment are explicitly selected.

## Existing notification work to reuse carefully

Pull request #8 (`feat/resend-email-notifications`) contains a useful first implementation:
- Resend server-side transport.
- Booking and appointment-status email notifications.
- Marketing double opt-in, unsubscribe and suppression records.
- Resend webhook signature validation and bounce/complaint handling.

It must not be merged directly into this branch. It targets `main`, while this feature branch contains a newer tenant/security migration history. Its `0008_marketing_consent.sql` and `0009_soft_bounce_tracking.sql` filenames collide with existing feature-branch migrations. The .env example also contains a personal notification email and the footer has two competing newsletter components.

## Required hardening before acceptance

1. Reconcile marketing schema into uniquely named, forward-only migrations after reviewing the actual feature-branch migration ledger. Do not rename/replay existing migrations or apply anything to hosted Supabase.
2. Make transactional delivery independent of marketing-only tables; missing marketing schema must not suppress booking/account email.
3. Make booking email idempotency atomic with the booking operation or a durable outbox. A pre-read followed by a booking RPC is race-prone and may duplicate email on concurrent retries.
4. Persist delivery attempts and provider message IDs; retry transient failures without duplicating messages. Keep booking success independent from provider availability.
5. Make Resend webhook event processing atomic/idempotent, validate payload size and recipient shapes, and handle unknown event types safely.
6. Ensure bounce/complaint suppression is global for future sends while marketing opt-out only disables marketing, not account/booking messages.
7. Audit marketing consent, double opt-in, unsubscribe (including RFC 8058), sender identity, postal address, retention and data minimization before enabling campaigns.
8. Remove personal addresses from committed examples; use placeholders only.
9. Keep exactly one newsletter footer component and use unique accessible form IDs.
10. Add unit and integration tests for provider success/failure, timeouts, idempotency, concurrent webhook retries, duplicate booking retries, suppression, consent, token expiry/tampering and one-click unsubscribe.
11. Configure Resend webhook and verified sender only in a dedicated test/preview environment. Never send real customer messages during automated tests.

## Acceptance gates

- `npm ci`, dependency audit, typecheck, lint, all unit tests, mocked browser tests and production build pass on the final branch head.
- Mailpit integration verifies actual email content and callback handling without contacting Resend.
- A controlled Resend test to an explicitly approved test mailbox verifies sender authentication and webhook delivery.
- Tenant/branch authorization tests pass for notification triggers and admin campaign controls.
- No production migration, deployment, marketing campaign or live customer email until explicitly approved.

## SMS follow-up

After email is accepted, compare supported SMS providers for Kenya, delivery receipts, sender ID approval, per-message pricing, DND/opt-out handling and sandbox support. Do not choose a provider or send SMS without approval.
