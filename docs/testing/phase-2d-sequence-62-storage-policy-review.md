# Phase 2D Sequence 62 — Storage policy and object-write boundary review

**Branch:** `feature/independent-marketplace-booking`  
**Supabase project:** Lilland Salon (`tqcrorcnawcdlvscztfr`)

## Live Storage inventory

- `storage.objects` and `storage.buckets` both have RLS enabled.
- Three buckets exist:
  - `professional-portfolio`: private, 50 MiB limit, JPEG/PNG/WebP/MP4.
  - `professional-verification`: private, 15 MiB limit, JPEG/PNG/WebP/PDF.
  - `salon-media`: public, 5 MiB limit, JPEG/PNG/WebP.
- Two existing objects are present in `salon-media`; no object names or contents were read or changed.
- Five `storage.objects` policies exist: four for professional portfolio read/write/delete/update and one for verification upload. No direct client write policy exists for `salon-media`.

## Policy review

1. Portfolio upload is restricted to an authenticated active professional or a provider-account manager, with bucket and provider/profile path matching.
2. Portfolio update/delete use the same provider/profile path scope and active-profile/manager predicates.
3. Portfolio reads are private and limited to provider-account members; public portfolio presentation is served through the reviewed public-profile/media application path and only approved, consented public items.
4. Verification uploads require an active profile, own professional profile, matching provider/profile/verification path, and a verification state of `not_submitted` or `rejected`.
5. Verification bucket is private and has no client SELECT policy. No public verification-document read surface was found in the Storage policy set.
6. `salon-media` has no authenticated or anonymous Storage write policy. Public retrieval is expected because the bucket is explicitly public; mutations remain on the API/service-role path and are constrained by the Sequence 60 branch-scoped writer RPC and owner/admin gallery authorization.

## Direct grants and RLS

PostgreSQL grants to `anon` and `authenticated` exist on Storage system tables, but `storage.objects` and `storage.buckets` have RLS enabled. Effective object access is policy-bound; broad table grants alone do not bypass RLS. Service-role access remains expected for trusted server operations.

## Findings and disposition

No new Storage policy bypass was confirmed in this pass. The private portfolio and verification boundaries are retained, and salon-media writes remain routed through the branch-authorized application writer. No policy or grant changes were made.

## Verification limits

- This is a live catalog/policy review, not authenticated upload/download acceptance.
- Cross-provider path isolation, manager branch A versus target branch B, private verification read denial and cleanup after failed upload need isolated identities and Storage fixtures.
- PostgREST exposed-schema settings remain unavailable through current SQL/project metadata; no assumption is made about private-schema exposure.
- No Storage object was uploaded, overwritten, downloaded or deleted. Existing object count remained two in salon-media.

**Result:** Storage policies and direct-write surfaces are mapped for all three current buckets; no further change was justified without isolated role fixtures.
