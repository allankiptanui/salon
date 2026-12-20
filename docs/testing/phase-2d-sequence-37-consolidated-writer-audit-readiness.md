# Phase 2D Sequence 37 — consolidated writer-boundary audit and readiness decision

**Repository:** `allankiptanui/salon`  
**Branch:** `feature/independent-marketplace-booking`  
**Supabase:** existing Lilland Salon project `tqcrorcnawcdlvscztfr`  
**Mode:** read-only live database and repository inspection; documentation/manifest updates only.

## Consolidated coverage

- Canonical API route tree remains **102 route handlers**, all represented once in the manifest.
- Sequences 31–36 added targeted function-body reviews across salon/independent booking, QR check-in, onboarding, cash settlement, M-Pesa callback, workforce attendance, cash drawer/refund/reconciliation, commissions, salon administration, notifications and queue lifecycle.
- Targeted reviews document **60 RPC signatures across 59 routine names**. This is not a claim that all 90 signatures found in the earlier route-to-RPC metadata inventory have had complete line-by-line body review; approximately 30 signatures remain for a later pass.
- SECURITY DEFINER writers in the reviewed groups are not callable by anon or authenticated roles under the observed EXECUTE grants. Current route callers use verified session identity before service-role operations; worker dispatch uses a dedicated bearer secret. The actor parameter is therefore a trusted-callsite boundary and must remain so.
- Existing uniqueness, row-lock, advisory-lock and audit patterns were checked where relevant. No test rows or payment/notification actions were generated.

## Confirmed findings still requiring remediation

| Priority | Finding | Required action |
|---|---|---|
| Medium | Age-aware salon booking idempotency does not compare the complete booking payload | Compare branch, service, stylist, start, recipient age and recipient name on replay |
| Medium | Walk-in booking idempotency omits branch identity | Include branch in replay payload equivalence |
| Low | Concurrent public QR check-ins can race into a unique violation rather than deterministic replay | Advisory key lock or conflict recovery with request-fingerprint comparison |
| Medium | Commission adjustment replay returns an existing row without comparing ledger, amount, type or reason | Validate complete replay payload and raise conflict on mismatch |
| Low | Commission payout replay does not compare method/reference; existing-target lookup is not salon-scoped | Validate method/reference, scope lookup, and return an explicit already-paid conflict |
| P1 | Independent notification retry route lets any salon admin reach independent jobs by ID without verifying provider-account authority or platform-admin authority | Restrict to explicit platform admin or verified provider-account owner/admin; audit the verified scope |

The P1 notification finding is a route authorization defect, not a demonstrated successful exploit against a live account. No test identity was available to execute a cross-provider denial/allowance test. Nevertheless, the missing provider-scope predicate is visible in the current handler and should be treated as a blocker before external delivery retry is enabled.

## Protected obligations — explicit exclusions from subscription enforcement

The following must remain available even when a provider subscription is unpaid, expired, or in a pilot cohort:

- Existing booking confirmation, cancellation, rescheduling, queue transition and expiry cleanup.
- Payment callbacks, payment reconciliation, refunds, reversals, settlement and ledger repair.
- Staff clocking, break completion, readiness, attendance corrections, time-off, overtime, transfer and payroll evidence.
- Earned commission attribution, adjustment, payout and recovery.
- Transactional notification delivery/retry and callback recovery; legally or operationally required policy notices.
- Onboarding and compliance submission/verification.

Only optional capabilities can be considered for baseline/paid/metered classification after owner approval and boundary tests.

## Readiness decision

**Not ready for subscription enforcement.** The existing enforcement resolver remains disabled and compatibility mode remains effective. The owner rollout draft remains non-authorizing. The readiness gate remains blocked.

Before any enforcement rollout:
1. Remediate the six findings above with narrow migrations/code changes and regression tests.
2. Complete remaining function-body, overload, trigger, helper, worker and Storage writer linkage.
3. Run authenticated AAL2 owner acceptance and non-owner direct-RPC denial tests using dedicated identities.
4. Run provider-owner cross-tenant isolation and salon branch-scope acceptance.
5. Run booking, workforce, payment, refund, cash, commission, notification and marketplace regressions in an isolated test environment.
6. Approve a feature classification map, cohort semantics, monitoring thresholds and rollback runbook.
7. Obtain explicit platform-owner approval before enabling any feature gate, provider restriction, cron or external provider.

## Operational boundaries retained

No SQL, DDL, DML, grants, RLS policies, functions, triggers, Storage policies, cron schedules, provider records, plans, prices, subscriptions, invoices, payments, feature classifications or enforcement state were changed. No messages were sent, M-Pesa remains reserved/inactive, and no deployment, merge or branch creation was performed. No CI was run because these changes are audit documentation and manifest updates only.

## Next work

The next implementation sequence should first remediate the P1 independent notification retry authorization gap and the idempotency defects, one bounded change at a time, with dedicated test identities before any production behavior is changed.


## Post-Sequence 37 remediation update — Sequences 38–42

The six findings listed in this historical Sequence 37 snapshot have been addressed:

- Sequence 38: independent notification retry now requires verified active owner/admin membership on the job's provider account; the database requeue and audit are atomic.
- Sequence 39: commission adjustment and payout replay compare the full material payload, with salon-scoped target checks and explicit already-paid conflicts.
- Sequence 40: standard, age-aware and walk-in booking writers serialize same-customer/key requests and compare branch, service, stylist, time, notes and recipient details.
- Sequence 41: public QR check-in replay is serialized by branch/key; balance-payment RPC independently enforces manager/receptionist branch assignment.
- Sequence 42: guest booking replay now compares notes; the reserved M-Pesa payment RPC compares phone and computed amount on replay.

Sequences 38–41 passed the configured CI checks, including dependency audit, type check, lint, unit tests, production build and anonymous/mock browser acceptance. Sequence 42 CI run #3469 passed dependency audit, type check, lint, unit tests, production build and anonymous/mock browser acceptance. Authenticated concurrency, owner AAL2 and cross-tenant acceptance remain outstanding.

The targeted body-review inventory has expanded from 60 signatures to 68 signatures across approximately 67 routine names. One additional service-role-only RPC was introduced for notification retry; approximately 23 signatures remain for the broader full-body pass. This is still a targeted review, not complete coverage of every SECURITY DEFINER function.

Subscription enforcement remains disabled, compatibility mode remains active, all feature classifications remain unclassified, and the readiness gate remains blocked. M-Pesa remains disabled (`MPESA_ENABLED = false`). No deployment, merge, production cron activation or external messaging occurred.


### Sequence 43 update

Sequence 43 reviewed ten appointment lifecycle, policy consent, discount, waiver, replacement and walk-in invite/conversion routines. It corrected appointment-discount idempotency by serializing salon/key requests and comparing appointment, rule and normalized reason. CI run #3472 passed dependency audit, type check, lint, unit tests, production build and anonymous/mock browser acceptance. Authenticated role/branch and concurrency acceptance remains outstanding.


### Sequence 44 update

Sequence 44 reviewed salon member activation/role changes, receptionist provisioning, primary-branch changes, QR rotation, non-cash refunds, pending M-Pesa callback replay, salon broadcasts and both manager-request overloads. It fixed a last-active-branch race by routing both admin branch-assignment interfaces through a single database RPC that locks the target membership and assignment rows before counting and updating. CI run #3479 passed dependency audit, type check, lint, unit tests, production build and anonymous/mock browser acceptance. Authenticated concurrent branch-deactivation acceptance remains outstanding.


### Sequence 45 update

Sequence 45 reviewed appointment status transitions, reason-aware cancellation, rescheduling, unpaid hold expiry and slot availability. No additional defect was confirmed. The database writers retain appointment row locks, actor/customer/branch authorization, payment guards, legal state transitions, hold-expiry protection for pending payment attempts and final slot revalidation. This was a read-only audit; no CI run or database change was required.

### Sequence 47 update

Sequence 47 reviewed platform-admin/platform-owner catalogue authority, provider membership helpers, independent-provider bootstrap, public marketplace read surfaces and notification preferences. It found that the appointments SELECT RLS policy did not globally reject suspended/deleted profiles, and its manager/receptionist branch helper omitted the same active-profile check. Migration `20261220120618_appointments_read_rls_active_profile_guard_v1` now requires a non-suspended, non-deleted actor for every appointment SELECT path and adds the check inside the branch helper. Live catalog/policy verification passed; source-contract tests were added. CI run #3484 passed dependency audit, type check, lint, unit tests, production build and anonymous/mock browser acceptance. Authenticated suspended-session RLS testing remains open because no isolated identity is available.

Subscription enforcement remains disabled, the owner rollout draft remains non-authorizing, all feature classifications remain unclassified, and M-Pesa remains reserved/inactive. No production deployment, merge, external messaging or cron activation occurred.


### Sequence 46 update

Sequence 46 reviewed the six residual route-linked RPCs and fixed the M-Pesa callback inbox overwrite defect. The callback inbox now preserves the first payload, marks a mismatched duplicate and prevents automatic replay of that conflicting payload. The legacy RPC delegates to the safe implementation. A rolled-back live SQL probe verified first-payload preservation. CI run #3490 passed all configured checks. M-Pesa initiation remains disabled.


### Sequence 48 update

Sequence 48 reviewed loyalty/referral accrual, reward redemption/review, commission attribution, cash drawer/expense decisions, refund approval, manager-request updates, dashboards, queue-position lookup and rate limiting. It found three service-role administrative decision RPCs that trusted an active salon membership role without independently checking profile suspension/deletion. Migration `20261220120905_cash_reward_writer_active_actor_guard_v1` now adds active-profile checks to cash drawer-open approval, cash-expense approval and reward-redemption review; all three remain service-role-only with empty search paths. Live grants were verified. CI run #3496 passed dependency audit, type check, lint, unit tests, production build and anonymous/mock browser acceptance.

### Sequence 49 update

Sequence 49 audited subscription invoice/payment/plan trigger boundaries and active cron jobs. It closed four concurrency windows: invoice-line draft validation now locks the invoice, payment validation locks the invoice, provider-subscription creation share-locks provider/plan/version rows, and draft feature assignment locks its version against owner publication. Migration `20261220121116_subscription_financial_writer_parent_lock_v1` is applied and catalog-verified. The project still has zero plans, versions, provider subscriptions, invoices and subscription payments. CI run #3501 passed dependency audit, type check, lint, unit tests, production build and anonymous/mock browser acceptance. No billing records or schedules were activated.

The active cron inventory remains only the two workforce jobs (scheduled shift auto-clockout and approved early-start transition). Subscription enforcement is disabled, feature classifications remain unclassified, and M-Pesa remains reserved/inactive. Authenticated RLS and concurrency acceptance with isolated test identities remains outstanding. No production deployment, merge, external messaging or branch creation occurred.


### Sequence 50 — remediation closeout

Sequences 38–49 remediation work is implemented; the final code/test revision through Sequence 49 passed CI run #3501. Sequence 45 was a read-only review and did not require CI. The canonical manifest now records the 102/102 API route mapping, 22 unclassified feature records, compatibility-only rollout draft and blocked readiness gate. CI run #3501 passed dependency audit, type check, lint, unit tests, production build and anonymous/mock browser acceptance. The phase remains not production/enforcement-ready: approximately 13 exact RPC signatures remain estimated for full body review, trigger/helper/Storage mapping is not exhaustive, and authenticated owner AAL2, non-owner denial, provider cross-tenant, suspended-session RLS and isolated concurrency acceptance remain outstanding. No billing records, provider messages, M-Pesa operations, enforcement gates or subscription cron jobs were activated.


### Sequence 51 — independent-provider RLS and Storage actor boundary

Sequence 51 found that `private.provider_account_can_manage_professionals(uuid)` did not independently reject suspended/deleted profiles, and self-professional branches in direct-write RLS/Storage policies relied on `professional_profiles.user_id = auth.uid()` alone. Applied migration `20261220122059_independent_provider_active_profile_rls_storage_v1`: introduced `private.is_active_profile()` (authenticated-only EXECUTE, empty search path), hardened the manager helper, and updated 20 metadata policies plus four private Storage write policies. Live catalog verification confirmed 20/20 and 4/4 policy coverage; a transaction-scoped authenticated probe with a nonexistent subject returned false. No Storage objects or business records were changed. Source-contract tests passed CI run #3538 (dependency audit, type check, lint, unit tests, production build and anonymous/mock browser acceptance). Isolated suspended-actor acceptance remains outstanding. Broader trigger/helper/Storage linkage is still open.


### Sequence 52 — residual helper/RPC review and salon staff actor guard

Sequence 52 reviewed the remaining 13 exact signatures from the targeted RPC inventory: legacy admin role/suspension routines, staff management, settings helpers, salon membership/cash-branch helpers and provider-account access/billing helpers. Twelve had no direct anon/authenticated execution or already derived the actor and checked active membership/profile. `manage_staff_for_salon` was service-role-only and retained salon role/branch checks but did not independently reject a suspended/deleted actor. Migration `20261220122238_salon_staff_management_active_actor_guard_v1` now locks and validates the actor profile before membership checks, preserving staff/service/hour validation and audit writes. Live catalog confirms empty search path, service-role-only execution and anon/authenticated denial. A rolled-back service-role probe with a nonexistent actor reached the expected forbidden branch. Source-contract tests passed CI run #3539 (dependency audit, type check, lint, unit tests, production build and anonymous/mock browser acceptance).

The original targeted body inventory is now 91 signatures reviewed (78 previously documented plus 13 in Sequence 52). This is not exhaustive coverage of every SECURITY DEFINER routine. Three public marketplace read SECURITY DEFINER RPCs and broader trigger/helper/Storage linkage remain for separate review. Authenticated suspended-session acceptance remains outstanding.


### Sequence 53 — public marketplace read privacy review

Sequence 53 reviewed the three anon-executable marketplace SECURITY DEFINER read RPCs. The public professional-profile selector returns only discoverable/published profiles, active providers and explicit public fields; qualification records require `is_public`, portfolio requires public visibility/approval/consent, and exact addresses follow the visibility setting. Public slot preview also requires discoverability and caps output. The public availability filter was missing the `discoverable=true` predicate, allowing a caller who already knew a service UUID to test its availability despite the profile's discovery opt-out. Migration `20261220122519_marketplace_availability_filter_discoverability_guard_v1` adds that predicate while preserving public read grants, bounded input and the shared private slot engine. Live catalog and empty-list probe passed. Source-contract tests passed CI run #3544 (dependency audit, type check, lint, unit tests, production build and anonymous/mock browser acceptance). End-to-end testing with an undiscoverable provider fixture remains outstanding. The three advisor warnings are intentional public read functions, not blanket-revocation candidates.


### Sequence 54 — approved portfolio moderation integrity

Sequence 54 inspected the public portfolio/media routes, upload flow, portfolio RLS, path guard and moderation triggers. It found that an owner could change `media_path`, `title`, `description` or `media_kind` on an already-approved/public portfolio row while retaining its approved state, allowing unreviewed media/content to be served by the public route. Migrations `20261220122729_approved_portfolio_content_immutable_v1` and `20261220122742_approved_portfolio_content_guard_service_role_execution_v1` add an invoker trigger that freezes those four fields on approved rows for non-admin actors while retaining trusted service-role/platform-admin operations. The live portfolio table currently has zero rows; no public content or Storage object was changed. Catalog verification passed; source-contract tests passed CI run #3549 (dependency audit, type check, lint, unit tests, production build and anonymous/mock browser acceptance). Authenticated moderation acceptance remains outstanding.


### Sequence 55 — private trigger ACL hardening

The residual private SECURITY DEFINER ACL scan found one function with null proacl/default PUBLIC EXECUTE: `private.release_pending_independent_reschedules()`. It is a trigger-returning function attached only to `public.independent_appointments`, not a directly callable RPC; authenticated has SELECT-only on that table and no UPDATE. Migration `20261220123144_independent_reschedule_trigger_acl_hardening_v1` retained the cleanup logic, changed to an empty search path, revoked PUBLIC/anon/authenticated EXECUTE and granted service_role only. Catalog verification confirms the trigger remains attached and grants are exact. A temporary-table trigger probe fired under service_role and rolled back successfully. No business rows changed. Source-contract tests passed CI run #3564 (dependency audit, type check, lint, unit tests, production build and anonymous/mock browser acceptance). The PostgREST exposed-schema setting is not readable through the available SQL/project metadata, so the private schema exposure status remains unknown; no broad private-schema grants were changed.


### Sequence 56 — marketplace private-location search privacy

Sequence 56 reviewed the anon-executable private marketplace search functions. It found that regional search could match non-public provider-location rows and that nearby ranking used active studio/meeting-point coordinates without requiring public visibility and explicitly public exact-address visibility. Migration `20261220123335_marketplace_public_location_only_search_v1` updates both search functions: region matching now requires public studio/meeting-point locations, and proximity ranking uses only public locations whose exact address is explicitly public. Published mobile service-area radius/region eligibility remains unchanged; no origin coordinate or exact distance is returned. Signatures, grants, bounded limits and empty search paths are preserved. Live function-definition verification and the rollback-safe SQL acceptance script passed. Final branch CI run #3582 passed dependency audit, type check, lint, unit tests, production build and anonymous/mock browser acceptance. Authenticated/fixture acceptance with a private-location provider remains outstanding.


### Sequence 57 — public reputation read search-path hardening

The two remaining anon-executable private reputation SECURITY DEFINER functions used a wider-than-needed search path (`pg_catalog, public, auth, private`) despite schema-qualified application references. Migration `20261220123803_public_marketplace_reputation_read_empty_search_path_v1` sets both functions to an empty search path without changing bodies, signatures or intentional anon/authenticated grants. Live catalog confirms the empty paths and preserved grants. An anon-role transaction probe of the batch function with an empty UUID array returned zero rows and rolled back. Source tests are added and CI is pending. Five public marketplace read functions have now received targeted body/privacy review; the PostgREST exposed-schema configuration remains unavailable from current project metadata.


### Sequence 58 — independent booking/review SECURITY DEFINER search paths

Sequence 58 reviewed the remaining 14 authenticated-executable private SECURITY DEFINER routines across independent booking lifecycle, slot holds, provider/customer rescheduling, booking response, review eligibility/submission/moderation, platform-admin predicate and verification-document lookup. All application objects and auth/private calls were schema-qualified, so the wider `public/auth/private` search paths were unnecessary. Migration `20261220124049_independent_booking_review_empty_search_path_v1` uses `ALTER FUNCTION SET search_path TO ''` for all 14 functions without changing bodies, signatures or grants. Live catalog verification confirms 14/14 empty search paths, anon EXECUTE 0/14, authenticated 14/14, service_role 0/14. Source-contract tests passed CI run #3597 (dependency audit, type check, lint, unit tests, production build and anonymous/mock browser acceptance). No booking/review/verification data changed.


### Sequence 59 — private marketplace profile helper ACL

Sequence 59 reviewed the three public marketplace profile/availability wrappers and their private profile helper. The public wrappers retain intentional anon/authenticated access and empty search paths. The private helper had unnecessary anon/authenticated EXECUTE. Migration `20261220124244_marketplace_public_profile_private_helper_acl_v1` revoked PUBLIC, anon, authenticated and service_role execution while retaining owner execution; the public wrapper remains unchanged. Live ACL verification and an anon-role denial probe passed. CI run #3610 passed dependency audit, type check, lint, unit tests, production build and anonymous/mock browser acceptance. Authenticated/public fixture acceptance remains open.

### Sequence 61 — trigger and financial writer integrity

Catalog inventory found 91 non-internal public triggers and 11 Storage triggers; all SECURITY DEFINER trigger attachments had explicit search paths and none was directly executable by anon/authenticated. The review found a refund reservation race: `private.guard_independent_payment_refund()` summed reserved refunds without locking the parent payment. Migration `20261220124448_independent_refund_parent_payment_serialization_v1` now locks the payment row `FOR UPDATE` on both refund insert and status update. Live catalog verification confirms the trigger function security context and owner-only ACL are preserved. CI is pending; concurrent refund acceptance needs an isolated payment fixture. Existing cron jobs remain only the two workforce jobs.


### Sequence 62 — Storage policy and object-write boundary review

Sequence 62 mapped all three Storage buckets and five `storage.objects` policies. Both `storage.objects` and `storage.buckets` have RLS enabled. Portfolio object policies are provider/profile path-scoped; verification uploads require the actor's active profile, matching verification record and eligible verification state, with no client SELECT policy. The public `salon-media` bucket has no anon/authenticated Storage write policy; its mutations remain behind the Sequence 60 branch-authorized API writer. Two existing salon-media objects were left untouched. No policy/grant changes were made. Authenticated cross-provider, branch and private verification acceptance remains outstanding. Documentation CI run #3630 is in progress.


### Sequence 63 — professional profile-media replacement concurrency

The profile-media upload endpoint previously updated avatar/cover paths without checking that the old path was still current. Concurrent uploads could both succeed and leave a losing uploaded object orphaned. The route now uses compare-and-swap on the previous path, checks that an updated row was returned, cleans up a losing upload and only removes the prior object after a successful replacement. Tests cover null-path updates, existing-path comparison and losing-upload cleanup. CI run #3641 is in progress. No live profile or Storage object was changed.


### Sequence 64 — public professional qualification privacy boundary

The `professional_qualifications` table has RLS enabled, no anon/authenticated policies and no anon/authenticated table grants; only `service_role` has table privileges. The public profile wrapper returns a curated qualification projection only for rows explicitly marked `is_public=true`. The live table has zero rows. No change was needed; provider/public fixture acceptance remains outstanding. CI run #3630 passed for Sequence 62; Sequence 63's initial CI runs exposed test mock/fixture typing issues and the corrected rerun #3649 is queued. Sequence 64 CI run #3648 is in progress.


### Sequence 65 — professional verification document access boundary

The verification-document endpoint requires an active platform-admin profile, restricts retrieval to `submitted`/`under_review` records and returns five-minute signed URLs with `Cache-Control: private, no-store`. The verification bucket is private. The document table has RLS enabled and no authenticated SELECT/UPDATE/DELETE policy; its parent trigger validates the matching bucket/provider/profile/verification path and uploader. No bypass was confirmed and no data changed. AAL2 for admin access to verification documents is a possible separate policy decision; it is not currently enforced. Authenticated fixture acceptance remains outstanding.


### Sequence 66 — verification document-existence helper ACL

The `private.professional_verification_has_documents(uuid)` SECURITY DEFINER helper had authenticated EXECUTE even though it was intended only for the verification workflow trigger. Sequence 66 changed `public.guard_professional_verification_workflow()` to SECURITY DEFINER with an empty search path, preserving actor-aware submission and platform-admin review rules, then revoked API-role execution from both the helper and trigger function. Live ACL verification confirms owner-only execution and the trigger remains attached. CI runs #3658/#3659 are in progress. No verification data changed.


### Sequence 67 — independent provider-wide settings authority

The shared settings helper allowed any professional-profile owner to manage account-wide locations, mobile service areas and service delivery, even when their provider membership role was `assistant`. Migration `20261220125725_independent_provider_settings_manager_scope_v1` now requires owner/admin/manager membership. The provider settings page loads and displays shared settings only for those roles; assistants retain their personal availability, date-exception and time-off controls. Live verification found four independent accounts, four active owner memberships and no professional profiles, so no live provider data changed. CI runs #3665–#3669 are in progress; authenticated assistant denial remains outstanding.


### Sequence 68 — private SECURITY DEFINER and booking-read scope

Catalogued 56 private SECURITY DEFINER functions: 45 have empty search paths, 11 have non-empty configured paths, five are anon-executable intentional public read projections, and 37 are authenticated-executable. Active provider membership predicates reject suspended/deleted profiles. Assistants are read-only in the UI but currently can view account-wide booking lists and accepted/in-service details, including customer contact and private mobile destination. This is not yet classified as a defect; owner confirmation is required before changing that role policy. Current live independent accounts have four owners and no professional profiles or assistant memberships. The 11 non-empty-path functions and PostgREST exposed-schema configuration remain open review items.


### Sequence 69 — non-empty-search-path private trigger review

Reviewed all 11 private SECURITY DEFINER functions with non-empty configured search paths. Every one is attached to one or more live triggers, every path starts with `pg_catalog` and uses only trusted schemas, none contains dynamic SQL, and none grants EXECUTE to anon/authenticated. Two are service_role executable but return `trigger` and are not ordinary RPCs. No changes were justified. CI runs #3679/#3680 are in progress.
