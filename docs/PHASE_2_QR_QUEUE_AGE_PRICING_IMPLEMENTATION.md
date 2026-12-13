# QR Walk-In, Customer Journey and Age-Based Pricing — Phase 2 Specification

## Scope and operating rules

All work belongs to `phase-2-payment-completion`. Do not merge to `main`, deploy/promote production, configure live M-Pesa, or create a second database as part of this work. Reuse the current Supabase project.

The customer journey is designed to avoid requiring an account at the entrance. The customer can scan a branch QR, check in, join a private queue, and create an account only after accepting an appointment offer. Reception-assisted service remains available for customers without smartphones.

## Customer journey

1. Scan the QR code assigned to the branch.
2. The public page identifies the branch from a hashed, revocable QR token.
3. Enter the booking contact/guardian name, service-recipient name, Kenyan mobile number, requested service and recipient age.
4. Choose SMS, WhatsApp, email or no digital messages. Consent to transactional booking messages is separate from marketing consent.
5. Join the branch queue without creating an account. The server calculates the configured child/adult price and stores a price snapshot.
6. The customer sees a private queue number and status. The page refreshes automatically; no other customer's name or contact information is exposed.
7. Reception calls the customer and selects an eligible stylist and available appointment time.
8. The server creates a temporary slot hold and a single-use invitation. A ten-minute hold is the default.
9. If transactional-message consent was granted, an encrypted guest notification job is queued for the selected channel. The staff screen also exposes the secure link as a manual fallback.
10. The customer signs in or creates an account. Email-confirmation redirects preserve the invitation URL.
11. The authenticated customer accepts the invitation. The server links the guest check-in to the account and creates a normal pending appointment with the age-based price snapshot.
12. The existing deposit/payment workflow remains authoritative. The appointment is not confirmed until the required deposit is successfully recorded. Existing payment hold expiry rules apply.

If an invitation expires or the customer declines it, the hold is released and the queue entry can return to waiting. A customer can also request normal advance booking from the QR landing page.

## Staff workflow and access

- Receptionist: view and operate queue entries only in assigned branches; call, return to queue, mark left, cancel, and offer an appointment.
- Manager: same queue controls within assigned branches.
- Admin: all branches and branch QR rotation.
- Stylists: do not receive queue-management privileges by default.
- Queue entries are scoped by branch and local queue date. Queue number and position are not a substitute for a confirmed appointment.
- Every staff action and appointment offer is audit logged.
- Public queue links are unguessable, time-limited access tokens; only their SHA-256 hashes are stored in the queue table.

## Age-based service pricing

Age category types are Child and Adult; their age boundaries are configured by the administrator and are not hard-coded. Categories must not overlap. Each service can have:
- A salon-wide price for an age category.
- A branch-specific override for an age category.
- An effective-from and optional effective-to date.

A branch-specific price takes precedence over a salon-wide price. Adult base service price is used only when no explicit adult variant is configured. A child service is blocked if no child price is configured; the system must never silently charge the adult base price to a child.

The resolved price, recipient name, recipient age, category, variant and source are snapshotted on the appointment. Later price changes do not rewrite historical bookings or receipts. The same pricing resolver is used for QR walk-ins and the normal appointment-booking flow.

## Data model and endpoints

Migrations applied to the existing Supabase project:
- `20261207122000_qr_queue_age_pricing_foundation.sql`
- `20261207123000_suppress_expired_guest_notifications.sql`
- `20261207123500_fix_guest_notification_claim_ambiguity.sql`
- `20261207124000_qr_queue_foreign_key_indexes.sql`
- `20261207125000_sync_walkin_queue_appointment_status.sql`
- `20261207130000_serialize_walkin_slot_reservations.sql`
- `20261207131000_age_price_reception_walkins.sql`
- `20261207132000_fix_reception_walkin_idempotency.sql`

Tables:
- `branch_checkin_qr`
- `salon_age_categories`
- `service_price_variants`
- `customer_family_members` (server-mediated family profiles; RLS enabled, browser grants revoked, guardian ownership enforced)
- `walk_in_queue_counters`
- `walk_in_queue_entries`
- `appointment_slot_holds`
- `walk_in_booking_invites`
- `guest_notification_delivery_jobs`

Appointment snapshots add recipient name/age, age category, selected price variant and price source.

Public endpoints:
- `POST /api/v1/public/check-in/[token]`
- `GET /api/v1/public/queue/[accessToken]`
- `POST /api/v1/public/booking-invites/[token]/accept`

Staff/admin endpoints:
- `GET/PATCH /api/v1/salon/queue`
- `POST /api/v1/salon/queue/offer`
- `GET/POST /api/v1/salon/branches/[id]/checkin-qr`
- `GET /api/v1/salon/pricing/quote`
- `POST /api/v1/admin/age-pricing`

Guest notification payloads are encrypted at rest using AES-256-GCM with a dedicated stable `GUEST_NOTIFICATION_ENCRYPTION_KEY` (minimum 32 characters). The dispatcher processes guest outbox jobs through the existing Resend/Twilio adapters. Provider acceptance is recorded as sent; delivery callbacks update the status to delivered/failed. If a provider is not configured, the job remains queued for retry rather than being reported as delivered.


## Customer family profiles and dependent booking

The customer portal now includes **Family profiles**. A signed-in customer can add, edit and deactivate child/dependent/other profiles. Creation requires an explicit parent/authorised-guardian consent confirmation; the server records the consent timestamp. Date of birth is optional, validated and cannot be in the future. Removal is a soft deactivation so historical appointment records and recipient/price snapshots remain intact.

The family API is server-mediated at `/api/v1/me/family`:
- GET lists only active profiles owned by the authenticated customer in the current salon.
- POST creates a profile and records guardian consent.
- PATCH updates only a profile owned by the authenticated customer.
- DELETE deactivates only a profile owned by the authenticated customer.

The customer booking wizard loads the signed-in customer's active family profiles and allows a saved recipient to be selected. When a date of birth exists, the interface calculates the recipient's age for the selected appointment date and the booking API independently recalculates it from the stored date of birth. The booking API ignores client-supplied recipient name/age for that saved profile and uses the server-verified values. A profile without a date of birth still requires a manually entered age. Family-member IDs are never trusted without a salon, guardian and active-record ownership check.

## Security and reliability requirements

- QR tokens and booking invitation tokens are random, hashed at rest and revocable/single-use.
- Public check-in is rate-limited by source IP and phone hash.
- Public queue pages return only the caller's own queue details.
- Staff queue reads and mutations are checked against active branch assignments.
- Booking slot holds are protected by a database trigger so ordinary booking inserts cannot take an active walk-in hold.
- Queue and booking operations use idempotency keys.
- A guest message is queued only when the customer has explicitly consented to transactional messages and has supplied the destination for the selected channel.
- Transactional consent does not imply marketing consent.
- Payment confirmation remains separate from invitation acceptance and appointment creation.
- Do not expose service-role credentials or raw invitation tokens in logs.

## Implementation and verification status

Implemented in source on `phase-2-payment-completion`:
- Public QR check-in and private queue status pages.
- Branch QR token generation/atomic rotation UI with a printable QR-image link from a third-party QR service (a branded print layout and first-party QR renderer remain future improvements).
- Staff queue auto-refreshes every 15 seconds and groups the queue under Operations in the navigation.
- QR rotation is transactional: a failed replacement cannot leave a branch without an active QR credential.
- Staff queue view and queue actions.
- Temporary slot holds and single-use appointment invitations.
- Customer account continuation and invitation claim.
- Age-based pricing for QR, normal customer bookings and receptionist-created manual walk-ins.
- Admin age-category and price configuration.
- Encrypted guest notification outbox and dispatch integration.

Validated:
- Migration DDL/function compilation inside a transaction that was rolled back.
- Transactional database exercise for child QR check-in (KES 450 branch override over a KES 500 salon price), duplicate idempotency replay, appointment offer and 10-minute queue hold; all fixtures were rolled back.
- End-to-end database conversion test verified the invitation was claimed once, the queue entry became `converted`, the hold became `claimed`, and a pending/unpaid appointment retained the child recipient's name, age and KES 450 price snapshot; all fixtures were rolled back.
- QR rotation RPC was tested with a manager assigned to the target branch; temporary QR and audit rows were rolled back.
- Guest notification outbox test claimed a valid invitation job and suppressed an expired invitation job; both jobs and all fixtures were rolled back.
- Offer-expiry test verified the expired hold becomes `expired`, the invite expires, and the queue entry returns to `waiting`; all fixtures were rolled back.
- Appointment lifecycle test verified a converted queue entry changes to `in_service` when the appointment starts and `completed` with a completion timestamp when the appointment is completed; all fixtures were rolled back.
- Slot exclusivity test verified a normal booking cannot take a stylist/time held for a walk-in offer; all fixtures were rolled back.
- Offer creation and the ordinary-booking hold trigger now acquire the same per-stylist transaction advisory lock. Function-definition verification confirmed both paths use the same lock key, closing the concurrent check-then-insert race.
- Branch authorization test verified the Main Branch manager cannot rotate a QR credential for unassigned Rongai; no data was changed.
- Pricing test verified a child gets the KES 450 branch override over the KES 500 salon price, while an adult without a specific variant falls back to the KES 500 base service price; all fixtures were rolled back.
- Reception-created walk-in booking RPC test verified a child recipient receives the configured KES 450 branch price and the appointment stores recipient name, age, category, price source and pending/unpaid state; the appointment was rolled back.
- Manual receptionist walk-in idempotency test verified a repeated request returns the same appointment and changing the recipient age with the same key is rejected; all fixtures were rolled back.
- Consent validation tests verified a child without a configured child price is blocked, an SMS choice without transactional consent is rejected, and email cannot be selected without an email address; all fixtures were rolled back.
- Supabase performance advisor now reports no unindexed foreign keys on the new QR/queue/age-pricing tables after adding covering indexes.
- Function ACL verification confirmed all QR/queue/booking/guest-dispatch RPCs are executable by `service_role` only; `anon` and `authenticated` cannot execute them. New tables have RLS enabled and no browser table grants.
- Transactional call to the normal age-priced booking RPC verified a KES 450 appointment price, recipient name/age, branch price source and immutable age-category label snapshot; the test appointment was rolled back.
- Guest outbox claim function was exercised with a temporary encrypted-payload fixture; the claimed job and all fixtures were rolled back.
- GitHub CI on commit `3e956827350a61e85c1c1b94de484f50797185b0`: dependency audit, TypeScript, lint, unit tests and production build passed.

Not yet accepted end-to-end:
- The additive QR/queue/age-pricing migrations are applied to the existing Supabase project. No second database was created.
- Authenticated browser/API tests with disposable accounts are pending. No test accounts or appointment fixtures were persisted; current connector access has no Auth Admin create/delete action.
- SMS/WhatsApp/email delivery has not been live-tested. Provider credentials, sender identities, callback URLs, `GUEST_NOTIFICATION_ENCRYPTION_KEY` and a scheduled dispatcher must be configured before real delivery. The guest outbox does not report delivery before provider callbacks.
- The QR manager opens a printable QR image through a third-party QR-image service. Physical print/scan acceptance and a branded first-party print layout remain outstanding; the QR service receives the public check-in URL.
- Existing customer sign-up/sign-in, email confirmation, sign-out and password reset remain the authentication path. Phone OTP login remains outstanding and requires Auth SMS-provider configuration plus a verified account-linking flow. Customer family-member management is implemented through the guardian-owned family API and customer portal.
- Full staff/customer UI walkthrough, physical queue operation and payment/receipt reconciliation remain outstanding.

## Acceptance checklist

- [ ] Admin configures non-overlapping Child and Adult age bands.
- [ ] Admin configures prices for each active service and relevant branch.
- [ ] QR token is generated, printed as a QR code, scanned and revoked successfully (physical scan not yet tested).
- [ ] Guest check-in validates branch, service, phone, age, consent and rate limits.
- [ ] Duplicate submissions return the same queue entry.
- [ ] Customer sees only their queue number/status.
- [ ] Reception and manager can only view and operate assigned branch queues.
- [ ] Stylist eligibility and slot availability are enforced server-side.
- [ ] Slot hold prevents competing bookings and expires cleanly.
- [ ] Customer can sign up/sign in and claim the invitation exactly once.
- [ ] Child and adult prices are correct in normal, QR and receptionist-created walk-in booking flows.
- [ ] Appointment retains the selected price snapshot after admin changes pricing.
- [ ] Deposit failure/expiry does not confirm the appointment.
- [ ] Consented guest notifications are sent through the selected channel and provider callbacks update status.
- [ ] All disposable accounts and fixtures are removed after testing.
- [ ] No production deployment or merge to `main` occurs before explicit approval.


## Verification addendum — 7 December 2026

The active implementation branch was re-audited at commit `e72f3c029867e23f53147f1a1d089f8c39c2cb69`.

- GitHub Actions CI for that commit completed successfully: dependency audit, TypeScript, lint, unit tests and production build all passed.
- The existing Supabase project `tqcrorcnawcdlvscztfr` was confirmed active. The nine QR/queue/age-pricing/family/guest-notification tables have RLS enabled and explicit grants limited to `postgres` and `service_role`.
- The branch's invitation-recovery migration `20261207133000_reissue_walkin_booking_invite.sql` was missing from the live migration history. It was applied additively to the existing project as migration `20261207122952_reissue_walkin_booking_invite`.
- Post-migration verification confirmed `reissue_walkin_booking_invite` exists, uses `SECURITY DEFINER` with `search_path=public`, and is executable by `service_role` only (not `anon` or `authenticated`).
- A negative authorization-path SQL test passed: an actor without salon membership was rejected with `forbidden`. The test created no records.
- No application source deployment, production promotion, merge to `main`, or M-Pesa integration was performed.

Remaining acceptance work:
- Phone OTP sign-in and verified phone/email identity linking, after Supabase Auth SMS delivery is configured.
- Authenticated browser/API walkthrough with disposable customer and staff accounts.
- Physical QR print/scan acceptance.
- Live SMS/WhatsApp/email delivery and callback verification after provider configuration.
- Final deposit/payment and receipt acceptance; M-Pesa remains the last payment integration stage.
- Vercel preview build currently reports a build-rate-limit status failure; this is separate from the successful GitHub Actions CI run and has not been bypassed with a deployment.
