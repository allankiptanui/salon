# Marketplace API, Moderation and Onboarding Reconciliation — Progress

Date: 2026-12-27  
Target branch: `integration/full-reconciliation`  
Database: existing `lilland-salon` project, ref `tqcrorcnawcdlvscztfr`

## Executive result

The moderation routes have been hardened and the public reputation eligibility correction has been applied to the existing database after explicit approval. This sequence has now restored the missing Marketplace public media and independent-professional onboarding API source to the integration branch.

The public media endpoints now verify publication/discoverability, active independent provider status, active owner profile, active published services, consent/moderation state where relevant, and exact storage-object path boundaries before signing. Profile image uploads are request-bound, require a confirmed-email active owner, use non-overwriting random object keys, compare-and-swap profile path updates and clean up losing uploads.

The onboarding routes are restored with an additional active actor-profile check before any service-role progress synchronization. The signup route has an 8 KiB request-body limit.

## Live database verification

Read-only inspection confirmed:

- 11 Auth users, 11 profiles and 7 provider accounts.
- Zero professional profiles, independent services, independent appointments and independent appointment reviews.
- The six onboarding foundation migrations with versions `20261219181043`, `20261219181048`, `20261219181052`, `20261219181057` and `20261219181102` are present in the live migration ledger. (The listed five version rows cover the five onboarding migrations restored here.)
- Live `create_independent_provider_account` is SECURITY DEFINER, derives actor from `auth.uid()`, requires an active profile and creates the independent provider account/membership/application link transactionally.
- Live `submit_professional_application` is SECURITY DEFINER, derives actor from `auth.uid()`, requires confirmed email, matching application/profile links, active independent owner membership and active provider account, and validates services, delivery modes, locations, availability and verification before submission.
- Live `review_professional_application` is SECURITY DEFINER with empty search path and requires `private.has_platform_capability('marketplace_moderator')`; the old admin-only body in the historical 20261219181057 source is superseded by later capability migrations.
- Signup consent records are service-role-only; no direct anon/authenticated table grants.

No test fixtures or new Auth users were created. Existing data remains unchanged.

## Source restored to integration

### Applied migration source restored (not replayed)

The following applied source migrations were restored from the donor branch and their integration blob SHAs recorded:

- `20261219181043_professional_signup_legal_consent_v1.sql`
- `20261219181048_professional_application_workflow_v1.sql`
- `20261219181052_professional_application_progress_linking_v1.sql`
- `20261219181057_professional_application_submission_review_v1.sql`
- `20261219181102_professional_application_submission_authorization_hardening_v1.sql`

Also restored:

- `lib/salon/professional-signup.ts`
- `tests/professional-setup-route.test.ts`
- `tests/professional-signup-route.test.ts`
- `tests/professional-profile-media-upload-route.test.ts`
- `tests/professional-public-profile-media-route.test.ts`

These migration files are source-history recovery only. They must not be replayed against the live database.

### API routes added/hardened

- `app/api/marketplace/portfolio/[id]/route.ts`
  - Requires public visibility, approved moderation and recorded consent.
  - Requires published/discoverable profile, active independent account, active owner profile and active published service.
  - Validates exact provider/profile prefix, one filename only, and media-kind-specific extensions before creating a 5-minute signed URL.
- `app/api/marketplace/professionals/[id]/media/[kind]/route.ts`
  - Restricts kind to avatar/cover.
  - Requires published/discoverable profile, active independent provider, active owner profile and active published service.
  - Validates exact provider/profile prefix and image extension before signing.
- `app/api/v1/professionals/profile-media/route.ts`
  - Requires authenticated, email-confirmed, non-suspended/non-deleted actor; active owner membership; active independent account; and exact profile ownership.
  - Restricts upload to JPEG/PNG/WebP up to 8 MiB, uses random non-overwriting paths, compare-and-swap update, and cleanup of losing/replaced objects.
- `app/api/v1/professionals/setup/route.ts`
  - Restored setup/profile/service/application workflow.
  - Hardened `requireOwner` to check the actor's active profile before the service-role progress synchronizer can read or write.
- `app/api/v1/professionals/signup/route.ts`
  - Restored signup with email/IP rate limiting, email-unconfirmed Auth creation, server-written consent and application initialization.
  - Added an 8 KiB request-body limit.
  - Compensating Auth deletion remains the rollback mechanism if consent or application initialization fails.

### Tests added/restored

- `tests/professional-portfolio-media-route.test.ts` covers eligibility, moderation, consent, provider/profile prefix, traversal and media-kind extension checks.
- Donor route tests for avatar/cover, profile upload, setup and signup were restored for integration.

## Provenance and release blockers

1. The live ledger contains migration version `20261219182853` named `independent_professional_public_profile_media_qualifications_policies_v1`, but the donor branch only contains a differently timestamped file `20261219210000_...` with that name. The donor file is not the exact ledger source and was not added or applied. Exact historical migration-source recovery remains open.
2. The signup schema still references draft terms/privacy version `2026-12-19-draft-1`. Professional signup must remain unavailable to public users until final approved legal text/versioning is supplied.
3. Setup progress synchronization performs multiple service-role writes and the donor implementation logs (rather than fails the request) when a progress-event insert fails. This is not an atomic progress/audit transaction; it needs a transactional RPC or an explicit failure/repair strategy before production release.
4. The signup rate limiter is in-memory per server instance. It is not a horizontally shared abuse-control mechanism; replace it with a shared limiter before production scale.
5. Auth-user cleanup on partial signup failure is compensating, not a single transaction across Auth and Postgres. Cleanup failures must be observable and reconciled.
6. Authenticated behavioral tests for moderator AAL2, ordinary users, suspended/deleted actors, owner membership revocation, and storage upload policies remain outstanding.

## Execution boundary

- One earlier reputation forward migration was applied with explicit approval and structurally verified.
- No onboarding/media migration was applied in this sequence.
- No historical migration was replayed.
- No Auth users, profiles, provider accounts or test fixtures were created/deleted.
- No Vitest, typecheck, build or browser acceptance was run.
- No deployment or merge to `main` was performed.
