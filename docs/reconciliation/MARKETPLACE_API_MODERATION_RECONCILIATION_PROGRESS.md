# Marketplace API and Moderation Reconciliation — Progress

Date: 2026-12-27  
Target branch: `integration/full-reconciliation`  
Database: existing `lilland-salon` project, ref `tqcrorcnawcdlvscztfr`  
Scope: source comparison, route hardening and read-only live database inspection.

## Executive result

Two high-risk Marketplace moderation routes have been restored to the integration branch with capability-based authorization. The application-review endpoint now uses the request-bound `requirePlatformCapability('marketplace_moderator')` gate rather than a legacy platform-admin role check. Verification-document signing now requires the same MFA-backed moderator gate before service-role signing and validates each document's provider/profile/verification storage prefix.

The live reputation RPC still has a public eligibility gap: it filters for published reviews on completed appointments and a published/discoverable profile whose owner profile is active, but it does not verify that the provider account is active and of the independent type, or that the profile has an active published service. This remains open.

## Existing database state

Read-only inspection only:

- 199 visible tables: 138 public and 8 private.
- 249 migration-ledger rows.
- 11 Auth users and 11 profiles.
- Zero rows in platform capability grants, platform security audit events, professional applications and independent appointment reviews.
- Verification-document storage has no authenticated SELECT policy. Signing therefore uses the service-role client only after the request-bound MFA/capability gate.

The database was not reset. Existing Auth users and all existing data were preserved.

## Source gaps and changes

The donor branch `feature/independent-marketplace-booking` contained the two moderation routes, while these paths were absent from the integration tree. Rather than copying the donor's weaker authorization, both were recreated with the current platform-capability gate.

### Added to integration

1. `app/api/admin/marketplace/applications/[applicationId]/route.ts`
   - Requires active `marketplace_moderator` capability through the request-bound server helper (which requires AAL2).
   - Uses the request-bound Supabase client for `review_professional_application`.
   - Preserves input validation and maps authorization/state errors to non-sensitive responses.
   - Removes the donor's legacy `profiles.role = 'admin'` gate, so authorization follows platform capability rather than Salon/admin role.

2. `app/api/admin/marketplace/verification/[verificationId]/route.ts`
   - Requires AAL2 and `marketplace_moderator` before accessing private verification documents.
   - Uses service-role signing only after the authorization gate because the private bucket has no authenticated SELECT policy.
   - Restricts records to submitted/under-review verifications.
   - Validates that every storage object path is under the exact provider/profile/verification prefix before signing.
   - Uses a 180-second signed URL and private/no-store, no-referrer response headers.

Both files were fetched again from the integration branch after creation and their blob SHAs verified.

## Live database findings

### Positive controls

- `public.review_professional_application` is SECURITY DEFINER with an empty search path, derives the actor from `auth.uid()`, checks `private.has_platform_capability('marketplace_moderator')`, locks the application and profile, applies valid decision transitions, and inserts the application event in the same transaction.
- The private review queue and moderation RPCs enforce the moderator capability helper. The helper checks AAL2, active profile state, and owner or active-grant authority.
- Storage policies restrict professional verification uploads to the matching provider/profile/verification folders and allow only the owner to upload while the verification is in an eligible state.
- Portfolio storage policies scope reads and writes to the matching provider/profile path and provider membership.

### Open findings

| Priority | Finding | Status |
|---|---|---|
| P1 | The donor verification-document endpoint used a legacy admin-role check and service-role signing without AAL2 or moderator capability. | Hardened in integration by the new route; runtime acceptance pending |
| P1 | The donor application-review route used an admin-role gate, inconsistent with capability-based moderation. An admin without the capability could pass the route but fail the RPC; a moderator without the admin role could not reach it. | Hardened in integration by the new route; runtime acceptance pending |
| P1 | `get_independent_professional_reputation(uuid)` does not join/check `provider_accounts` for `provider_type = 'independent'` and `status = 'active'`, and does not require an active published service. The wrapper is executable by anon and authenticated. | Open — live public RPC eligibility gap |
| P2 | Integration still lacks the donor public portfolio media, professional avatar/cover media, profile-media upload, professional setup and signup routes. | Open — bounded source reconciliation required |
| P2 | Donor portfolio media signing checks published/discoverable profile, active independent provider, active published service, public/approved/consented item, but does not validate the stored `media_path` prefix in the API route itself. | Review DB trigger/constraints and add route-level path validation before porting |
| P2 | Existing source tests do not prove moderator/non-moderator/AAL1/AAL2 behavior against actual authenticated sessions. | Open — requires behavioral test fixtures |

## Required next work

1. Correct the public reputation RPC eligibility predicate through a reviewed forward migration: require an active independent provider account and at least one active published service associated with the profile; preserve completed appointment and published review filters.
2. Add authenticated integration tests for application review and verification-document signing: owner/moderator AAL2 allow; ordinary user, admin-only, revoked moderator, AAL1, suspended and deleted actor deny.
3. Review and port public portfolio/profile media endpoints with path validation, publication/consent checks, active provider checks and short-lived signed URLs.
4. Review professional setup/signup routes for service-role writes, idempotency, actor binding and rollback behavior before porting.
5. Run Vitest, typecheck, build and isolated authenticated API acceptance. Do not use live production-like rows as test fixtures.

## Execution boundary

- Existing database used for read-only inspection only.
- No test users, grants, applications, reviews, documents or storage objects were created.
- No SQL migration or live database write was performed.
- No behavioral test, Vitest, typecheck, build or browser acceptance was run.
- No deployment or merge to `main` was performed.


## Follow-on implementation — reputation eligibility correction (source only)

A forward migration source and structural verification script have now been added:

- `supabase/migrations/20261227140000_independent_reputation_provider_eligibility_v1.sql`
- `supabase/verification/independent_reputation_provider_eligibility_v1.sql`

The migration updates `private.get_independent_professional_reputation(uuid)` so public aggregates are returned only when the profile is published/discoverable, its owner profile is active, its provider account is an active independent account, at least one service for that profile/account is active and published, and the underlying appointment/review remains completed/published. Existing anon/authenticated EXECUTE access is preserved because reputation is a public read surface.

The structural script checks those predicates and confirms the expected public EXECUTE grants. It is an acceptance script, not evidence of a passing test.

**Important:** the migration has been committed to the integration branch only. It has not been applied to the existing Supabase database. The existing live function remains unchanged until an explicitly approved migration execution.
