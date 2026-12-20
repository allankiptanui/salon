# Phase 2D Sequence 46 — platform authority, provider access and appointment-read RLS audit

**Branch:** `feature/independent-marketplace-booking`  
**Supabase project:** Lilland Salon (`tqcrorcnawcdlvscztfr`)

## Scope reviewed

Read-only review of platform-admin and platform-owner RPCs, provider-account membership helpers, independent-provider account bootstrap, public marketplace read functions, independent notification preferences, and the appointment SELECT RLS policy.

Reviewed function families included:

- Platform catalogue draft functions and owner-only plan activation/publication/classification/rollout functions.
- Platform-owner predicate and platform-admin moderation predicate.
- Provider-account billing/access/member helpers and salon-provider membership resolution.
- Independent-provider account creation and salon-provider/location trigger writers.
- Public professional profile, availability-filter and slot-preview functions.
- Self-service independent notification preference read/write functions.
- Legacy global role/suspension RPCs and current salon-scoped member management callsites.

## Findings

### Platform authority split

- Draft catalogue functions (`admin_create_subscription_plan`, `admin_create_subscription_plan_version`, `admin_create_subscription_feature`, `admin_set_subscription_plan_version_feature`) require `private.is_platform_admin()`; they cannot activate plans or publish price versions.
- Plan activation and price publication functions require `auth.uid()`, JWT AAL2 and the singleton platform-owner principal, with an active/non-suspended profile. Their execute grants are authenticated-only; the ordinary draft functions remain separate.
- Feature classification and rollout draft writes use the explicit owner principal and AAL2. The rollout draft remains non-authorizing; active enforcement mode is compatibility.
- Professional application review remains a platform-admin moderation operation and is separate from platform-owner commercial authority.
- Legacy `admin_set_role` and `admin_set_suspended` are not executable by anon, authenticated or service_role in the live catalogue. The current user-management API uses salon-scoped member RPCs; global suspension is a separate owner-guarded route.

### Provider access and public marketplace surface

- Provider-account billing/member helpers derive the current actor from `auth.uid()` and require active memberships and active profiles.
- Independent provider account creation is authenticated and actor-bound; it creates the account, owner membership and provider event transactionally.
- Public marketplace discovery/availability wrappers are intentionally callable by anon/authenticated. They return only active, published independent services and bounded availability; slot preview additionally requires a published, discoverable profile.
- Public professional profile output delegates to the private profile read model and includes only qualifications marked `is_public`; avatar/cover URLs are emitted only when corresponding media paths exist.
- Independent notification preference RPCs derive the actor from `auth.uid()`, require an active profile, and require a verified phone before SMS/WhatsApp consent can be enabled.

### Confirmed appointment-read authorization gap

The live `appointments` SELECT policy used OR-combined customer, staff, owner/admin and manager/receptionist branches without a top-level active-profile condition. Its manager/receptionist helper `can_read_salon_branch` checked membership and branch assignment but did not check whether the current profile was suspended or soft-deleted.

A suspended account can retain a valid JWT until expiry. Therefore, an account whose salon membership and branch assignment remained active could still satisfy the direct Data API RLS predicate and read appointment rows despite application-session guards rejecting the suspended profile. The gap also affected the policy's other role branches because they were not globally wrapped by an active-profile predicate.

## Remediation applied to live Supabase

Applied migration `appointments_read_rls_active_profile_guard_v1` (version `20261220120618`).

- Replaced `public.can_read_salon_branch(uuid,uuid)` with an equivalent branch-scope check that additionally requires the JWT actor's profile to exist and be neither suspended nor deleted.
- Set the helper to `SECURITY DEFINER` with an empty `search_path` and schema-qualified references.
- Revoked execution from `PUBLIC`, `anon`, `authenticated` and `service_role`, then granted only to `authenticated` and `service_role` so the policy can call it.
- Replaced the existing appointments SELECT policy with the same customer/staff/owner-admin/assigned-branch rules, wrapped in one mandatory active-profile predicate. This applies to every OR branch.
- Preserved the existing row ownership, membership, branch assignment and active-link requirements. No appointment data or membership rows were changed.

## Verification

- Migration recorded in the live Supabase migration history at version `20261220120618`.
- Added `tests/appointments-read-rls-active-profile.test.ts` to assert the top-level profile guard, branch-helper profile guard, role branches, empty search path and grants.
- Post-migration catalog verification confirms the helper is SECURITY DEFINER with an empty search path, anon EXECUTE is false, and authenticated/service_role EXECUTE are true.
- The live appointments policy is still SELECT TO authenticated, includes the active-profile predicate outside the complete role/ownership OR expression, and preserves all four existing access paths.
- The appointments table still has RLS enabled.
- No live customer/admin identities were used to test suspended-session reads. Authenticated RLS acceptance with a dedicated suspended test identity remains outstanding.

## Boundaries retained

No platform-owner identity, catalogue, plan, price, subscription, invoice, payment, provider membership, appointment, workforce or customer records were modified. No external notification, M-Pesa operation, cron activation, deployment, merge or branch creation occurred. Subscription enforcement remains disabled and M-Pesa remains reserved/inactive.

**Result:** The appointment-read RLS gap is remediated in the live policy and helper. Post-migration privilege/policy verification is complete. CI run #3484 passed dependency audit, type check, lint, unit tests, production build and anonymous/mock browser acceptance. Authenticated suspended-session RLS acceptance remains outstanding.

## Security advisor context

The post-change Supabase security advisor still reports existing project-wide categories: 101 RLS-enabled tables with no policies (these are fail-closed unless another privileged server path is used), three anon-callable SECURITY DEFINER marketplace read wrappers (the reviewed public profile/discovery/availability surfaces), 21 authenticated-callable SECURITY DEFINER functions (including the owner AAL2, admin-draft, actor-bound provider, self-service preference and RLS helper paths), and leaked-password protection disabled. These are not all new findings from this sequence. The three anon marketplace functions intentionally expose published public data; the owner functions enforce the explicit owner/AAL2 predicate; the draft functions enforce the platform-admin predicate. No blanket grant changes or Auth project-setting changes were made. The appointment RLS helper's authenticated execution remains necessary for the RLS policy and is now empty-search-path and active-profile scoped.
