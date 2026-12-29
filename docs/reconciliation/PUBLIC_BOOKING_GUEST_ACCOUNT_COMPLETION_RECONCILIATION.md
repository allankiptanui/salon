# Public Salon Booking and Guest Account Completion Reconciliation

**Target:** `integration/full-reconciliation` (stacked after Marketplace discovery acceptance PR #30)  
**Existing Supabase project:** `lilland-salon` (`tqcrorcnawcdlvscztfr`)  
**Scope:** public booking API, tenant resolution, guest claim/signup/verification/recovery  
**Database mode:** read-only inspection; forward migration staged but not applied  
**Deployment:** none

## Findings from the live database

The existing project already contains the booking foundation required by the recovered public flow:

- `book_guest_appointment_with_policy_consent_for_salon(...)` creates a pending guest appointment, checks the branch/service/stylist/slot, enforces age-based pricing and records booking/cancellation/optional marketing consent.
- `get_slots_for_salon(...)` provides server-side availability.
- `expire_guest_booking_holds(...)` expires unpaid guest holds.
- `claim_guest_booking_for_customer(text,uuid)` links the guest appointment only after the caller is authenticated; the function checks customer role/state, matching verified email, pending/unexpired booking and existing salon-customer relationship.
- The booking and claim RPCs are service-role-only. The application must therefore validate the request-bound actor and call them through the server-side admin client.

A read-only catalog query confirmed that `get_guest_booking_claim_for_signup(text)` is absent from the live project. The historical donor migration `20261214120000_guest_booking_compulsory_account_completion.sql` is not being replayed. A new forward-only migration is staged instead:

`supabase/migrations/20261229160000_guest_booking_claim_signup_lookup_v1.sql`

It returns only the guest email, expiry and appointment identifier for a matching unclaimed pending appointment whose guest claim and payment-hold windows remain valid. It accepts a SHA-256 token digest, never the raw token, and grants EXECUTE only to `service_role`.

## Application implementation staged

### Public Salon booking

- `/book?salon={slug}` carries the public salon slug through the wizard and all booking API calls.
- `getPublicSalonId(slug)` resolves only an active salon. Without a slug, it fails closed unless exactly one active salon exists; there is no hard-coded tenant fallback.
- Catalog, policy, quote and availability reads are scoped to the resolved `salon_id`.
- The quote returns the salon's configured currency rather than assuming KES in the API response.
- Availability checks active branch, service, stylist profile, active staff membership and service assignment before calling the slot RPC.
- Public reads and booking submission require a trusted ingress IP and rate limit before database access.
- Booking submission bounds the request body, validates input, requires an idempotency key and records the exact published booking/cancellation policy versions through the existing atomic RPC.
- The guest claim token is random, stored only as a SHA-256 digest in the database and returned only in an HTTP-only, SameSite cookie.
- No M-Pesa/Daraja initiation or payment callback is invoked. A guest appointment remains pending and unpaid.

### Guest account completion

- Guest signup is a separate email-verification path; it does not expose password fields before email verification.
- The account invitation carries the opaque claim token for cross-device recovery. The verification completion page restores it to an HTTP-only cookie and removes it from the URL.
- The customer chooses a password only after email verification.
- The claim endpoint derives the actor from request-bound Supabase claims, checks an active customer profile and verified Auth email, then calls the service-role-only claim RPC.
- Claim is idempotent for the same customer, and a previously disabled salon-customer relationship is not silently reactivated.
- Login can claim a saved appointment in the same browser; resend is rate-limited by both ingress IP and email.
- Invalid or expired claim cookies are cleared by the status endpoint.

## Acceptance artifacts

- `tests/public-booking-contract.test.ts`
- `tests/guest-account-completion-contract.test.ts`
- `tests/e2e/guest-account-claim.spec.ts`
- `supabase/tests/fixtures/guest_booking_claim_lookup_fixture.sql`
- `supabase/tests/guest_booking_claim_lookup_acceptance.sql`
- `.github/workflows/guest-booking-claim-lookup-isolated-postgres.yml`

The isolated PostgreSQL workflow applies only the staged helper migration to a disposable database and checks valid, claimed, expired and malformed token cases plus the service-role-only ACL.

## Release gates still outstanding

1. PR CI must pass for this branch.
2. The staged guest lookup migration must be separately approved before applying it to the existing live project. It is currently listed in `docs/reconciliation/forward-migrations.txt`, not in the applied migration ledger.
3. After the migration is approved and applied, re-run the read-only live catalog/ACL acceptance.
4. Deploy only to an approved preview and perform authenticated browser acceptance for guest booking, same-device claim, cross-device verification, resend, expired claim, and duplicate idempotency.
5. Complete the integrated booking, notification, workforce and financial regression suite.

No live database write, production deployment, M-Pesa enablement or inventory mutation-flag change is included in this reconciliation.
