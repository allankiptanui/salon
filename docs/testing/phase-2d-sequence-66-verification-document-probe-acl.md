# Phase 2D Sequence 66 — professional verification document-probe ACL hardening

**Branch:** `feature/independent-marketplace-booking`  
**Supabase project:** Lilland Salon (`tqcrorcnawcdlvscztfr`)

## Finding

`private.professional_verification_has_documents(uuid)` was SECURITY DEFINER with an empty search path, but had an explicit authenticated EXECUTE grant. It returns whether a supplied verification ID has at least one document. The only intended caller is the professional-verification workflow trigger, so direct authenticated execution was unnecessary and could expose a document-existence oracle if the private schema is exposed.

The trigger function `public.guard_professional_verification_workflow()` was SECURITY INVOKER and had service_role EXECUTE. It invokes the private helper when an owner submits or resubmits a verification. To remove direct helper access without breaking that workflow, the trigger itself now executes as its owner.

## Remediation applied

Applied migration `professional_verification_document_probe_trigger_acl_v1` (version `20261220125357`).

- Changed `public.guard_professional_verification_workflow()` to SECURITY DEFINER with an empty search path.
- Preserved actor-aware `auth.uid()` and `private.is_platform_admin()` checks, owner submission transitions, required-document validation, administrator review transitions, reviewer metadata controls and rejection-note/expiry checks.
- Revoked PUBLIC, anon, authenticated and service_role EXECUTE from `private.professional_verification_has_documents(uuid)`.
- Revoked PUBLIC, anon, authenticated and service_role EXECUTE from the trigger function itself. Existing trigger attachment remains.
- Both functions now have owner-only ACLs.

## Live verification

- Migration history confirms version `20261220125357`.
- Both functions are SECURITY DEFINER with empty search paths.
- Both functions have `{postgres=X/postgres}` ACLs.
- anon, authenticated and service_role EXECUTE are false for both.
- `professional_verification_workflow_guard` remains attached to `professional_verifications`.
- No verification records or document objects were changed.

## Acceptance limits

- Source-contract regression tests were added; CI runs #3658 and #3659 are in progress.
- Authenticated owner submit/resubmit and platform-admin review transitions require isolated provider/admin identities and a verification document fixture.
- The live project has no verification documents, so no workflow transition was exercised.

**Result:** The document-existence helper is no longer directly callable by API roles, while the database trigger retains owner submission and platform-admin review enforcement.
