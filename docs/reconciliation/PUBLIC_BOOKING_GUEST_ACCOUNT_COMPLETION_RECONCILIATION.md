# Public Salon Booking and Guest Account Completion — Backend Reconciliation

**Target:** `integration/full-reconciliation` (stacked after Marketplace discovery acceptance PR #30)  
**Existing Supabase project:** `lilland-salon` (`tqcrorcnawcdlvscztfr`)  
**Scope:** public booking API, tenant resolution, guest claim/signup/verification/recovery APIs  
**UI:** deliberately excluded; the separate UI workstream owns public booking screens and account-completion pages  
**Database mode:** read-only inspection; forward migration staged but not applied  
**Deployment:** none

## Findings from the live database

The existing project already contains the booking foundation required by the recovered public flow:

- `book_guest_appointment_with_policy_consent_for_salon(...)` creates a pending guest appointment, checks branch/service/stylist/slot, enforces age-based pricing and records booking/cancellation/optional marketing consent.
- `get_slots_for_salon(...)` provides server-side availability.
- `expire_guest_booking_holds(...)` expires unpaid guest holds.
- `claim_guest_booking_for_customer(text,uuid)` links the guest appointment after the caller is authenticated; the function checks customer role/state, matching verified email, pending/unexpired booking and existing salon-customer relationship.
- Read-only privilege inspection confirmed these four functions are SECURITY DEFINER and executable by `service_role` only; `anon` and `authenticated` cannot execute them.
- The required `guest_booking_claims` and `appointments` columns exist, including the bytea token digest, claim expiry, guest email, pending status and payment-hold expiry.
- A read-only catalog query confirmed that `get_guest_booking_claim_for_signup(text)` is absent from the live project.

The historical donor migration `20261214120000_guest_booking_compulsory_account_completion.sql` is not being replayed. A new forward-only migration is staged:

`supabase/migrations/20261229160000_guest_booking_claim_signup_lookup_v1.sql`

It returns only the guest email, expiry and appointment identifier for a matching unclaimed pending appointment whose guest-claim and payment-hold windows remain valid. It accepts a SHA-256 token digest, never the raw token, and grants EXECUTE only to `service_role`.

## Backend implementation staged

### Public Salon booking APIs

- `GET /api/v1/public/booking/catalog?salon={slug}`
- `GET /api/v1/public/booking/policies?salon={slug}`
- `GET /api/v1/public/booking/quote?salon={slug}&branch=...&service=...&age=...`
- `GET /api/v1/public/booking/slots?salon={slug}&branch=...&service=...&staff=...&date=...`
- `POST /api/v1/public/booking`

Tenant resolution is server-side. An explicit slug resolves only an active salon. An unqualified request resolves only when exactly one active salon exists; there is no hard-coded tenant fallback. Global customer signup can remain unassociated when several salons exist; a signup carrying an explicit salon slug is linked only to that salon.

Catalog, policy, quote and availability reads are scoped to the resolved `salon_id`. Price quotes use the salon's configured currency. Availability checks active branch, service, stylist profile, active staff membership and service assignment before calling the slot RPC.

Public reads and booking submission require a trusted ingress IP and rate limit before database access. Booking submission bounds the request body, validates input, requires an idempotency key and records exact published booking/cancellation policy versions through the existing atomic RPC. The raw guest claim token is random, stored only as a SHA-256 digest in the database, and returned only in an HTTP-only SameSite cookie.

The UI workstream should pass the salon slug in the `salon` query parameter for all public GET requests and as `salonSlug` in the booking POST body.

### Guest account-completion APIs

- `POST /api/v1/auth/signup` detects the HTTP-only guest claim cookie and sends a verification/invitation link without accepting a password for that guest flow.
- `GET /api/v1/public/guest-booking/status` checks the token-bound claim and returns only the guest email and expiry.
- `POST /api/v1/public/guest-booking/restore` validates a cross-device token from the verification link and restores the HTTP-only cookie.
- `POST /api/v1/auth/guest-booking/resend` sends a fresh magic link, rate-limited by ingress IP and email.
- `POST /api/v1/public/guest-booking/claim` derives the actor from request-bound Supabase claims, checks an active customer profile and verified Auth email, then calls the service-role-only atomic claim RPC.

The frontend hand-off contract is documented in the API shape above and in the route schemas. The UI workstream must:
1. Submit guest signup with `full_name`, `phone`, `email` and optional `salonSlug`, without a password.
2. Handle the verification link at `/auth/complete`, call the restore endpoint with the opaque `claim` query value, and remove it from the browser URL.
3. After email verification, let the customer choose a password, then call the claim endpoint.
4. On sign-in with a saved guest claim cookie, call the claim endpoint after authentication.
5. Provide resend and expired-claim recovery messaging.

No M-Pesa/Daraja initiation or payment callback is invoked. Guest appointments remain pending and unpaid until a separately accepted payment workflow is completed.

## Acceptance artifacts

- `tests/public-booking-contract.test.ts`
- `tests/guest-account-completion-contract.test.ts`
- `tests/guest-booking-claim-lookup-contract.test.ts`
- `supabase/tests/fixtures/guest_booking_claim_lookup_fixture.sql`
- `supabase/tests/guest_booking_claim_lookup_acceptance.sql`
- `.github/workflows/guest-booking-claim-lookup-isolated-postgres.yml`

The isolated PostgreSQL workflow applies only the staged helper migration to a disposable database and checks valid, claimed, expired and malformed token cases plus the service-role-only ACL.

## Release gates still outstanding

1. PR CI must pass on the final backend-only diff.
2. PR #30 (Marketplace discovery acceptance) must be merged before this stacked PR is merged.
3. The staged guest lookup migration must be separately approved before applying it to the existing live project. It is listed in `docs/reconciliation/forward-migrations.txt`, not in the applied migration ledger.
4. After migration approval/application, re-run read-only live catalog/ACL acceptance.
5. The separate UI workstream must integrate the API contract and complete authenticated browser acceptance for public booking, same-device claim, cross-device verification, resend, expired claim and duplicate idempotency.
6. Complete integrated booking, notification, workforce and financial regression testing.

No live database write, production deployment, UI change, M-Pesa enablement or inventory mutation-flag change is included in this backend reconciliation.
