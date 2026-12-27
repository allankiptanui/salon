# Marketplace API and Moderation Reconciliation — Progress

Date: 2026-12-27  
Target branch: `integration/full-reconciliation`  
Database: existing `lilland-salon` project, ref `tqcrorcnawcdlvscztfr`  
Scope: source comparison, route hardening, read-only inspection and one explicitly approved forward migration.

## Executive result

Two high-risk Marketplace moderation routes have been restored to the integration branch with capability-based authorization. The application-review endpoint now uses the request-bound `requirePlatformCapability('marketplace_moderator')` gate rather than a legacy platform-admin role check. Verification-document signing now requires the same MFA-backed moderator gate before service-role signing and validates each document's provider/profile/verification storage prefix.

The public reputation eligibility correction has now been applied to the existing `lilland-salon` database after explicit user approval. The function requires an active independent provider account and at least one active published service associated with the profile, in addition to the existing published/discoverable profile, active owner, completed appointment and published review predicates.

## Existing database state

Before migration, read-only inspection found:

- 11 Auth users and 11 profiles.
- 7 provider accounts.
- Zero professional profiles, independent services, independent appointments and independent appointment reviews.
- The existing database was not reset. Existing Auth users and their data were preserved.

After migration, the counts remain unchanged: 11 Auth users, 11 profiles, 7 provider accounts, and zero professional profiles, independent services, independent appointments and independent reviews.

## Source changes on integration

### Moderation application review route

`app/api/admin/marketplace/applications/[applicationId]/route.ts`

- Requires active `marketplace_moderator` capability through the request-bound server helper (which requires AAL2).
- Uses the request-bound Supabase client for `review_professional_application`.
- Preserves input validation and maps authorization/state errors to non-sensitive responses.
- Removes the legacy `profiles.role = 'admin'` gate.

### Verification document route

`app/api/admin/marketplace/verification/[verificationId]/route.ts`

- Requires AAL2 and `marketplace_moderator` before accessing private verification documents.
- Uses service-role signing only after the authorization gate because the private bucket has no authenticated SELECT policy.
- Restricts records to submitted/under-review verifications.
- Validates the exact provider/profile/verification storage prefix before signing.
- Uses a 180-second signed URL and private/no-store, no-referrer response headers.

## Live database findings

### Positive controls

- `public.review_professional_application` is SECURITY DEFINER with an empty search path, derives the actor from `auth.uid()`, checks `private.has_platform_capability('marketplace_moderator')`, locks the application and profile, applies valid decision transitions, and inserts the application event in the same transaction.
- Private review queue and moderation RPCs enforce the moderator capability helper. The helper checks AAL2, active profile state, and owner or active-grant authority.
- Verification storage policies restrict uploads to matching provider/profile/verification folders.
- Portfolio storage policies scope reads and writes to matching provider/profile paths and provider membership.

### Applied reputation migration

Source file on integration:
`supabase/migrations/20261227140000_independent_reputation_provider_eligibility_v1.sql`

Source SHA: `ab1e7a4e16aa7fba3bdf2a2651a60e45ceea9b9b`

The migration was applied through the Supabase migration tool. The live migration ledger records it as:

- Version: `20261227182228`
- Name: `independent_reputation_provider_eligibility_v1`

The live function definition was re-read after application and contains the provider-account and service eligibility joins/predicates. The structural verification DO block completed without raising an exception, including checks for the required eligibility predicates and anon/authenticated EXECUTE privileges. A direct call for a non-existent profile returned zero reviews, empty distribution and an empty review array.

No fixture rows were created. The live Marketplace review/service/profile tables were empty, and a positive-path fixture would require passing the database's publication/moderator workflow and related location requirements. I did not bypass those controls or create partially representative test data in the shared database. Therefore, the structural checks and empty-result smoke test are verified; full positive/negative behavior with authenticated fixtures remains pending in an isolated test environment.

## Remaining findings

| Priority | Finding | Status |
|---|---|---|
| P1 | Application-review route must be tested for moderator/non-moderator and AAL1/AAL2 behavior. | Source hardened; authenticated runtime acceptance pending |
| P1 | Verification-document signing must be tested for moderator/non-moderator and AAL1/AAL2 behavior. | Source hardened; authenticated runtime acceptance pending |
| P2 | Integration lacks donor public portfolio media, professional avatar/cover media, profile-media upload, professional setup and signup routes. | Open — bounded source reconciliation required |
| P2 | Donor portfolio media route lacks route-level `media_path` prefix validation. | Open — validate before porting |
| P2 | Actual authenticated API tests are still needed for revoked moderator, suspended/deleted actor and invalid state transitions. | Open — isolated test fixtures required |

## Execution boundary

- One forward migration applied after explicit approval; no historical migrations replayed.
- No existing Auth user/profile/provider records changed or deleted.
- No disposable fixture rows were inserted; no cleanup was needed.
- No database reset, deployment or merge to `main`.
- No Vitest, typecheck, build or browser acceptance was run.
