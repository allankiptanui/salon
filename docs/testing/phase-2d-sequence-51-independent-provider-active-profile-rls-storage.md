# Phase 2D Sequence 51 — independent-provider active-profile RLS and Storage hardening

**Branch:** `feature/independent-marketplace-booking`  
**Supabase project:** existing Lilland Salon (`tqcrorcnawcdlvscztfr`)  
**Migration applied:** `20261220122059_independent_provider_active_profile_rls_storage_v1`

## Audit finding

The independent-provider RLS and Storage policies correctly scoped many writes to a professional profile or its provider account, but several actor predicates did not independently require the authenticated profile to remain active.

Two gaps were confirmed:

1. `private.provider_account_can_manage_professionals(uuid)` checked active provider-account membership and role but did not join `public.profiles` to reject suspended/deleted actors. That helper was reused by independent service, availability, portfolio, time-off, verification, and Storage policies.
2. Self-professional branches in the same RLS policies and private Storage upload/update/delete policies checked `professional_profiles.user_id = auth.uid()` but did not independently reject suspended/deleted profiles. A still-valid JWT could therefore retain direct-write access after profile suspension/deletion.

The manager-helper gap affected manager paths; the self-ownership gap affected direct professional paths. These were policy-level access gaps, not a demonstrated successful live exploit. No test identity was available to execute a suspended-account request.

## Remediation applied to live Supabase

Applied forward-only migration `independent_provider_active_profile_rls_storage_v1` (version `20261220122059`).

### New helper

- Added `private.is_active_profile()`, a stable SECURITY DEFINER predicate with an empty search path.
- It returns true only when `auth.uid()` resolves to a profile with both `suspended_at` and `deleted_at` null.
- EXECUTE is revoked from PUBLIC, anon and service_role; granted to authenticated only.

### Existing manager helper

- Updated `private.provider_account_can_manage_professionals(uuid)` to join the actor's profile and require it to be active.
- Preserved provider-account membership, active membership, owner/admin/manager role and independent-provider type checks.
- Preserved its authenticated/service-role EXECUTE grants and moved to an empty search path with fully qualified references.

### RLS policy coverage

Added active-profile checks to all 20 relevant metadata policies across:
- independent service catalogue
- professional availability rules and exceptions
- professional portfolio metadata
- professional profile self-insert/update
- professional time-off requests
- professional verification and verification-document metadata

Existing tenant/profile linkage, role checks, platform-admin path, consent requirement, verification status rules and pending-time-off deletion restriction remain.

### Storage policy coverage

Added active-profile checks to all four private Storage write policies:
- portfolio upload
- portfolio update (USING and WITH CHECK)
- portfolio delete
- verification evidence upload

Provider/profile/object path checks, private bucket settings, MIME allowlists and size limits were not changed.

## Live verification

- Migration history records version `20261220122059`.
- Catalog verification: 20/20 targeted metadata policies include the active-profile predicate.
- Storage verification: 4/4 targeted Storage write policies include the active-profile predicate.
- Both helpers are SECURITY DEFINER with empty search paths.
- `private.is_active_profile()` denies anon and service_role EXECUTE and grants authenticated EXECUTE.
- A transaction-scoped probe under the authenticated database role with a non-existent subject returned false for both active-profile and provider-manager checks; transaction rolled back.
- Portfolio and verification Storage buckets remain private; no objects were uploaded, modified or deleted.

## Advisor review

The security advisor continues to report the previously known categories: RLS-enabled tables without policies, three intentionally public marketplace read SECURITY DEFINER RPCs, selected authenticated SECURITY DEFINER RPCs with internal authorization checks, and leaked-password protection disabled. No blanket grant, policy or Auth-setting change was made. The public marketplace RPCs require their own body/privacy review; they were not revoked in this sequence.

## Acceptance limits and next work

- No isolated suspended professional/provider-manager identity is available, so authenticated Storage/RLS deny tests remain outstanding.
- Source-contract tests passed CI run #3538: dependency audit, type check, lint, unit tests, production build and anonymous/mock browser acceptance. Authenticated suspended-actor acceptance remains outstanding.
- The broader residual SECURITY DEFINER body review and trigger/helper/Storage writer reconciliation is not complete. Sequence 51 closes this specific provider actor gap, not the remaining estimated RPC inventory.
- No provider, booking, appointment, verification, Storage object, payment, subscription, notification, or M-Pesa records were changed.
- No external messages, cron jobs, enforcement, deployment, merge or branch creation occurred.

**Result:** Suspended/deleted independent-provider actors are now blocked at both the manager helper and direct self-owner metadata/Storage policy boundaries. Authenticated acceptance remains outstanding.
