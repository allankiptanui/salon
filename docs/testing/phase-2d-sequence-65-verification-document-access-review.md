# Phase 2D Sequence 65 — professional verification document access boundary

**Branch:** `feature/independent-marketplace-booking`  
**Supabase project:** Lilland Salon (`tqcrorcnawcdlvscztfr`)

## Scope

Reviewed `GET /api/admin/marketplace/verification/[verificationId]`, the professional-verification bucket, verification/document table RLS, direct grants and the document-parent trigger.

## Findings

- The admin endpoint requires an active session with `role === 'admin'`, then independently loads the actor's profile and requires `profiles.role = 'admin'`, `suspended_at IS NULL` and `deleted_at IS NULL`.
- It accepts only UUID verification IDs and only signs documents while the verification is `submitted` or `under_review`.
- Signed URLs are generated only from document rows linked to that verification, expire after five minutes, and the API response is `Cache-Control: private, no-store`.
- The `professional-verification` bucket is private.
- Both `professional_verifications` and `professional_verification_documents` have RLS enabled.
- The document table has only an authenticated INSERT policy; it has no SELECT/UPDATE/DELETE policy. Authenticated table grants therefore do not yield document reads under RLS.
- Verification-row SELECT is limited to provider managers, platform admins and the owning active professional. Updates are limited to platform admins or the active owning professional.
- The document-parent trigger validates that the storage object exists in the private verification bucket, and that provider/profile/verification IDs in the object path match the row and uploader.

## Disposition

No direct document-read bypass or cross-provider path bypass was confirmed. No schema, policy, grant, trigger, document or Storage object changes were made.

## Acceptance limits

- No isolated platform-admin/provider identity was available to test document signing and denial end-to-end.
- No verification document exists in the current live project; no signed URL was generated during this audit.
- Consider requiring AAL2 for platform-admin verification-document access as a separate explicit security policy decision; current route checks active platform-admin role but does not enforce AAL2.

**Result:** Verification documents remain private and the reviewed signed-URL route is restricted to active platform administrators and in-review verification records.
