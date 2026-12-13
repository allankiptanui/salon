# QR Check-in, Live Queue, Booking Conversion and Age-Based Pricing

**Target branch:** `phase-2-payment-completion`  
**Database:** Existing Supabase project; additive migration only  
**Deployment:** No production deployment or promotion as part of implementation  
**Payment sequencing:** Existing deposit/cash workflow is reused. M-Pesa/Daraja remains the final integration stage.

## Approved product decisions

- Age pricing is configurable by the salon; child/adult boundaries are not hard-coded.
- The entrance QR supports both walk-in check-in and advance appointment booking.
- A walk-in is converted by reception into an appointment offer; the customer then continues through account sign-in/sign-up and payment.
- The QR entry point is the start of the customer's digital journey. Details entered at check-in are carried forward and should not be requested again.
- Customers without smartphones or digital payment can be assisted by reception.
- Existing authentication, customer profiles, appointment booking, payments, notifications and branch permissions are extended rather than replaced.

## 1. Customer entry

Each active branch receives a revocable QR credential. The QR opens a public, mobile-first route such as `/check-in/<branch-code>`. The URL identifies a branch but is not an authorization credential for staff or private data.

The landing page offers:
1. Join the walk-in queue.
2. Book an appointment.
3. Check an existing booking.

For walk-in check-in, collect only:
- Customer/guardian display name.
- Kenyan mobile number.
- Optional email.
- Requested service.
- Recipient age (date of birth is not required for a one-time walk-in).
- Adult/child category is derived from the salon's configured age bands, not trusted from a browser-supplied category.
- Required consent for transactional contact and optional, separate marketing consent.

Normalize phone numbers to E.164. Match an existing customer only through a verified, unambiguous phone match. Never silently merge duplicate accounts. A guest check-in is not an authenticated customer account.

## 2. Queue lifecycle

Queue states:
- `waiting`: checked in and waiting.
- `called`: reception has called the customer.
- `offered`: reception has offered an appointment/stylist/time and a temporary hold is active.
- `converted`: the customer accepted the invitation and a booking was created.
- `in_service`: service has started.
- `completed`: service completed.
- `left`: customer left before service.
- `cancelled`: receptionist/customer cancelled the queue entry.
- `expired`: the invitation/hold expired.

Queue numbers are sequential per branch and Nairobi calendar day. Customer queue views show only the customer's own number, position, status and a clearly labelled estimate. Public queue displays never reveal names, phone numbers, account IDs or service notes of other customers.

The queue is not an appointment calendar. Joining the queue does not reserve a stylist or appointment slot. Position is recalculated from active entries and staff availability. The initial estimate is advisory and must not be presented as a guarantee.

Reception and managers can see entries only in assigned branches. Admin/owner can see all branches. Stylists see only work assigned to them. Customer status access uses a high-entropy, hashed access token and exposes only that entry.

## 3. Reception conversion and booking hold

1. Reception opens an entry and verifies the requested service and recipient.
2. Reception selects a qualified, active stylist and an available start time.
3. Server revalidates branch, stylist/service eligibility, working hours, duration, existing appointments and competing holds.
4. Server creates a 10-minute default hold (configurable within safe bounds) and a single-use invitation token.
5. Customer receives a continuation link through a consented, configured channel. In-app notification is used when an account exists; SMS/WhatsApp/email are queued only when the provider is configured and consent permits.
6. Customer opens the link, signs in or creates an account, and claims the existing guest check-in. The customer details and selected service are carried forward.
7. Customer sees the complete booking summary and the age/service/branch price snapshot, then pays the configured deposit using an available payment method.
8. Only verified successful payment (or a valid authorized deposit waiver) confirms the appointment.
9. Hold expiry releases the slot and returns the queue entry to waiting unless the customer has cancelled/left or the receptionist has explicitly closed it.
10. Replayed links, repeated requests and payment callbacks must be idempotent.

Do not create an appointment merely because the QR was scanned or an invitation was sent. Do not send an unverified payment link as a booking confirmation.

## 4. Advance appointment booking

The same QR landing page links into the existing booking wizard. Branch context is preselected. Existing customer authentication, stylist eligibility, booking holds, deposit rules, payments and receipts remain authoritative. A customer can start as a guest but must authenticate before a booking is attached to their account and confirmed.

## 5. Age-based pricing and family accounts

Salon configuration contains age categories with inclusive minimum and maximum ages. Categories must be non-overlapping and cover the intended ages. Example defaults may be Child 0–12 and Adult 13+, but the actual values are configured by the salon.

Each service can have effective-dated prices per age category and optionally per branch. Resolution precedence:
1. Exact branch + service + age category.
2. Salon-wide service + age category.
3. Existing base service price for the adult category only (backward compatibility).
4. If a child price is not configured, block the quote and ask an authorized manager/admin to configure it; never silently charge the adult price.

All prices are integer minor units (KES whole shillings in this system). The server calculates price; browser-submitted amounts are ignored. The appointment stores immutable gross price, category, recipient age at booking, price variant/rule and currency snapshots. Later price or age-band changes do not rewrite existing appointments or receipts.

A signed-in parent/guardian may create child profiles containing only a display name, date of birth (if needed for age calculation), relationship and guardian consent timestamp. Child profiles are visible only to the guardian and authorized salon personnel with a legitimate operational need. A child does not need an independent login. A guardian can book for self or a dependent.

## 6. Complete authentication

Existing email/password sign-up, sign-in, email confirmation, password recovery and Supabase session handling are retained. Improve the customer flow with:
- Phone OTP as an additional sign-in/verification method, only after an SMS/WhatsApp provider is configured.
- Linking verified phone and email identities to one account; never create a second account merely because a customer chooses another sign-in method.
- Secure invitation continuation after sign-in/sign-up.
- Explicit guardian flow for dependent bookings.
- Staff accounts remain invitation/admin-provisioned; public registration can only create a customer identity.
- Server-side role and branch authorization on every staff endpoint; no role claims from user-editable metadata.

## 7. Notifications

Notification preferences are per channel and per purpose. Transactional booking/queue updates and marketing consent are separate. Recommended delivery order is customer's preferred channel, then an opted-in fallback. Do not claim a message was delivered until a provider callback confirms delivery. In-app notifications remain the fallback where an account exists. Provider failures must not change queue or booking state.

## 8. Operational staff screens

Reception queue view:
- Branch selector constrained to assigned branches.
- Live queue ordered by check-in time and priority rules.
- Queue number, requested service, wait duration, recipient category, current status and contact action.
- Call, offer appointment, reassign stylist, return offer to queue, mark left, cancel and convert actions.
- Search by queue number or customer phone with masked display by default.
- Clear indication of expired holds and failed notifications.

Admin/manager configuration:
- Generate, rotate, download and revoke branch QR codes.
- Configure age categories and effective-dated service prices by branch.
- Configure hold duration and notification fallback policy.
- Audit actor, branch, old/new values and reason for every configuration or queue override.

## 9. Security, privacy and reliability

- Store hashes of QR credentials, queue status tokens and invitation tokens; show raw tokens only once.
- QR credentials can be rotated/revoked without changing branch identity.
- Rate-limit public check-in by IP and phone, apply bot/spam controls, and prevent enumeration.
- Do not expose Supabase service-role credentials or direct table access to browsers.
- Use strict Zod validation, branch scoping, server-derived price, idempotency keys and transactional RPCs for state transitions.
- Keep guest contact details only as long as operational/legal retention requires; provide a retention/deletion policy.
- Obtain appropriate guardian consent for child records and follow Kenya's Data Protection Act and applicable children's data safeguards.
- Queue views use pseudonymous numbers. Public status tokens are high entropy and expire.
- Audit state transitions and all staff overrides.
- Realtime updates are scoped to authorized staff/customer views; polling is an acceptable fallback until realtime authorization is verified.

## 10. Proposed additive data model

- `branch_checkin_qr`: branch QR token hashes, activation/revocation.
- `salon_age_categories`: configurable age bands.
- `service_price_variants`: branch/service/category/effective-dated prices.
- `customer_family_members`: guardian-managed dependants.
- `walk_in_queue_counters`: atomic per-branch/per-day sequence.
- `walk_in_queue_entries`: guest/customer identity, requested service, price snapshot, queue state and access-token hash.
- `appointment_slot_holds`: temporary stylist/time holds linked to a queue entry.
- `walk_in_booking_invites`: single-use continuation token hashes and expiry/claim state.

All new tables use RLS and remain server-mediated until explicit, narrowly scoped policies are designed. Do not grant broad `anon` or `authenticated` table access.

## 11. Acceptance criteria

### Public check-in
- Valid branch QR creates one queue entry; invalid, revoked and cross-salon tokens fail.
- Duplicate requests with the same idempotency key return the same entry.
- Invalid phone, service, age, age category and unconfigured child price fail safely.
- Customer sees only their own queue status and position.
- Public endpoints are rate-limited and do not reveal PII or other customers' queue entries.

### Staff queue
- Reception can see and operate assigned branches only.
- Manager sees assigned branches only; admin sees all.
- New arrivals alert the correct branch staff.
- Queue transitions reject invalid state changes and are audited.
- Leaving/cancelling removes the entry from active position calculations.

### Booking conversion
- Reception can create a 10-minute offer only for a valid available slot.
- Competing offers/appointments cannot reserve the same stylist/time.
- Invitation token is single-use, hashed at rest and expires.
- Sign-in/sign-up preserves the invitation and guest details.
- Payment failure/expiry does not confirm appointment; successful verified payment confirms once.
- Expired holds are released and queue entry returns to waiting when appropriate.

### Pricing and family
- Configured age boundaries resolve exactly at inclusive/exclusive edges.
- Branch-specific price wins over salon-wide price.
- Adult fallback to base price is allowed; child fallback to adult price is forbidden.
- Historical booking/receipt price snapshots never change after configuration edits.
- Guardian can manage own dependants; another customer cannot access them.

### Regression and release
- Existing login, signup, password reset, normal booking, cash deposits, refunds, financial reports and branch authorization remain green.
- Unit tests, typecheck, lint and production build pass on the branch.
- Authenticated local browser/API tests pass using disposable accounts.
- No production deployment, merge to `main`, live provider delivery or M-Pesa work occurs before explicit acceptance.
