# Phase 2A — Public professional profile acceptance

## Scope implemented

- Public professional-profile RPC now returns profile/cover media endpoint paths without exposing Storage object paths.
- Public qualifications are returned only when `is_public = true`; the response omits verification IDs and document paths and includes the separate verification status and expiry state.
- Public booking-options RPC includes customer-facing advance-booking, minimum-notice, cancellation and rescheduling policy values, plus the optional public policy note.
- Professional avatar and cover uploads require a signed-in, email-confirmed independent-provider owner; only JPEG, PNG and WebP files up to 8 MB are accepted.
- Uploaded images are stored in the existing private `professional-portfolio` bucket under the provider/profile folder. The verification bucket is not used.
- Public media delivery rechecks profile publication/discoverability, active independent provider status and the existence of a published active service before issuing a five-minute signed URL.
- Profile UI presents image, qualification, verified reputation and booking-policy information.

## Database acceptance

Run `supabase/tests/independent_professional_public_profile_phase_2a_acceptance.sql`.

The script passed against the Lilland Salon Supabase project on 2026-12-19. It verifies:
- public RPC security-definer posture and anon/authenticated execute grants;
- qualification-table RLS remains enabled and direct anon/authenticated reads remain denied;
- portfolio and verification buckets remain private;
- unknown/ineligible profile IDs return no public profile or booking options.

The migration is recorded as:
`20261219210000_independent_professional_public_profile_media_qualifications_policies_v1`.

## Automated tests

- `tests/professional-public-profile-media-route.test.ts`
- `tests/professional-profile-media-upload-route.test.ts`

The branch CI workflow is the acceptance gate for typecheck, lint, unit tests, production build and anonymous browser acceptance. Do not mark Phase 2A fully accepted until CI for the latest implementation commit is green.

## Manual/authenticated acceptance still outstanding

No dedicated isolated professional/customer identity or isolated test database is available. Do not use real customer accounts to test upload, publication or signed media delivery. Once isolated identities are available, verify:
1. Owner can upload avatar and cover images to their own profile.
2. Another provider cannot upload or overwrite those images.
3. Draft, pending-review, suspended and archived profiles cannot serve media publicly.
4. Published profiles serve only their own image objects through short-lived URLs.
5. Verification documents never resolve through the public media endpoint.
6. Public qualifications show only explicitly public records and accurately distinguish verification/expiry state.
7. Booking policies shown on the profile match the saved professional policy values.

No production or preview deployment is authorized by this work.
