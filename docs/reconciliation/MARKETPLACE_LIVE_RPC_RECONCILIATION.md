# Marketplace Live RPC Reconciliation — 2026-12-27

**Target:** live Supabase project `lilland-salon` (`tqcrorcnawcdlvscztfr`)
**Review branch:** `integration/full-reconciliation`
**Review type:** read-only catalog/function-definition inspection. No live writes.

## Executive result

The live database has forward corrections that were not reflected in the earlier source-only marketplace gap report. The current live definitions of public-profile discovery, booking-options discovery, and both independent-booking confirmation overloads now check the provider owner's global suspension/deletion state. The public-profile and booking-options functions also check independent-provider type, active provider-account status, published/discoverable profile state, and the existence of an active published service.

This closes the previously reported provider-owner suspension gap for those inspected live functions. Do not continue describing that gap as open for these exact live definitions.

One residual public reputation RPC gap remains.

## Function-by-function findings

### 1. `private.get_independent_professional_public_profile(uuid)`

Live definition checks:
- profile owner exists and has `suspended_at IS NULL` and `deleted_at IS NULL`;
- provider account type is `independent` and status is `active`;
- professional profile is published and discoverable;
- at least one active, published service exists.

It returns public profile fields, published services, approved/public/consented portfolio metadata, public studio/meeting-point locations, and active mobile service areas.

Live ACL: EXECUTE is granted to `postgres` only; neither `anon` nor `authenticated` appears in the function ACL. Confirm the intended API call path before assuming this function is directly callable by browser roles.

### 2. `private.get_independent_professional_booking_options(uuid)`

Live definition checks the same owner suspension/deletion, independent account type, active account status, published/discoverable profile and active published service conditions before returning booking options.

Live ACL: EXECUTE is granted to `postgres`, `anon`, and `authenticated`. This is a public read SECURITY DEFINER function with an empty search_path and explicit schema-qualified object references in the inspected body.

### 3. `private.confirm_independent_booking(uuid,text,uuid)`

Live definition derives the customer from `auth.uid()`, checks the customer is active, and verifies the provider profile's owner has no suspension/deletion timestamp. It also checks provider-account status is active, profile publication is published, service is active/published, hold ownership/status/expiry, service availability, and overlapping appointments.

Live ACL: EXECUTE is granted to `postgres` and `authenticated`.

### 4. `private.confirm_independent_booking_v2(...)`

Live definition performs the same customer and provider-owner suspension/deletion checks, active provider-account check, published profile/service checks, and additionally validates delivery mode, studio/mobile destination requirements, service area and travel-fee currency before creating the appointment and event.

Live ACL: EXECUTE is granted to `postgres` and `authenticated`.

### 5. `private.get_independent_professional_reputation(uuid)` — residual gap

The live definition checks:
- review status is `published`;
- appointment status is `completed`;
- profile owner is not suspended or deleted;
- professional profile is published and discoverable.

However, it does **not** join `public.provider_accounts` to require `provider_type = 'independent'` and `status = 'active'`, and it does not require an active published service. Its ACL grants EXECUTE to `anon` and `authenticated` as well as `postgres`.

As a result, reputation data can remain publicly retrievable for a provider account that is suspended/inactive or no longer an independent provider, provided the profile and owner predicates remain satisfied. This is inconsistent with the discovery and booking-options eligibility predicates.

**Recommended forward-only correction:** preserve the function return signature and review aggregation semantics, but join `professional_profiles` to `provider_accounts` and require active independent provider account; require at least one active published service; retain owner suspension/deletion, published/discoverable profile, published review and completed appointment predicates. Add direct RPC tests for suspended/deleted owner, inactive provider account, non-independent account, unpublished profile, no active published service, and eligible provider. Do not modify the live function without separate approval.

## Reconciliation impact

- The previous report's claim that the public profile and booking-options functions lacked provider-owner suspension checks is superseded by the live definitions inspected on 2026-12-27.
- The previous claim that both booking-confirmation overloads lacked provider-owner suspension checks is also superseded by the live definitions inspected on 2026-12-27.
- The reputation RPC remains a live public eligibility inconsistency and should be treated as an unresolved marketplace authorization/policy defect.
- Source recovery for the exact forward migrations that introduced the live corrections remains a separate task. A live function definition is not a substitute for the original migration file.

## Verification status

- Live definitions and ACLs for five RPCs: inspected read-only.
- Live database changes: none.
- Tests, browser acceptance, and end-to-end booking flow: not run.
- Exact source migration responsible for these live corrections: not recovered in this review.
- Production deployment: none.


## API and moderation revalidation addendum — 2026-12-27

### M1 — P1: verification-document signed-URL route omits the marketplace moderator capability check

Reviewed source: `feature/independent-marketplace-booking`, file `app/api/admin/marketplace/verification/[verificationId]/route.ts`, blob `9283c56861ef855b1a72fc35a828fea5238fbbf2`.

The GET handler:
1. calls `getSession()` and requires `session.role === 'admin'`;
2. uses the service-role client to confirm the actor's profile has role `admin` and is not suspended/deleted;
3. reads the verification and document metadata with service_role;
4. creates signed URLs from the private verification bucket using service_role.

It does not call `private.has_platform_capability('marketplace_moderator')` or an equivalent request-bound capability check. The live `private.has_platform_capability` implementation requires AAL2, an active/non-deleted profile, and either platform-owner status or an active `marketplace_moderator` grant. Live RLS on `professional_verifications` also grants document metadata reads to the provider-account manager, profile owner, or marketplace moderator. But the route's service-role reads and signed URL generation bypass those RLS predicates.

Impact: any active application admin who can reach this route may obtain signed URLs for private identity/qualification documents even if they do not hold the dedicated marketplace-moderator capability. This violates the platform capability boundary and exposes highly sensitive verification documents.

Required correction: require a request-bound AAL2 marketplace-moderator capability before any service-role document lookup or signed URL creation. Prefer a shared authorization helper that verifies `auth.getClaims()` and `aal2`, then checks `private.has_platform_capability` using the same request-bound client. Add negative tests for ordinary admin without capability, moderator without AAL2, suspended/deleted moderator, wrong verification ID, and positive test for active AAL2 moderator. Keep response `Cache-Control: private, no-store` and short URL expiry.

### M2 — P2: portfolio media endpoint does not independently validate the stored object path before signing

Reviewed source: `app/api/marketplace/portfolio/[id]/route.ts`, blob `e5154e812be7108781917c0c300901d919e087f5`.

The route checks public visibility, approved moderation, consent, matching profile/provider, active independent account, published/discoverable profile and active published service. It then signs `item.media_path` without checking that the path is under `{provider_account_id}/{professional_profile_id}/` or that the file extension matches the expected media kind.

Live database positive control: `private.guard_independent_professional_record()` enforces the provider/profile prefix for portfolio rows on insert/update, and a trigger invokes it. The storage bucket is private and upload policy also scopes the object path to the provider/profile. This reduces exploitability for normal authenticated writes. However, the service-role signer bypasses Storage RLS and depends on those persisted metadata invariants remaining intact (including historical/imported/service-role-created rows).

Recommended defence in depth: validate the exact provider/profile prefix and media kind/extension before signing, as the separate avatar/cover endpoint already does. Add tests for cross-provider path, wrong profile path, unsupported extension and image/video kind mismatch. Treat as hardening rather than a confirmed live data exposure.

### M3 — Positive moderation controls confirmed

Live catalog inspection confirms:
- `review_professional_application(uuid,text,text)` is SECURITY DEFINER with empty search_path; derives actor from `auth.uid()`; requires `marketplace_moderator`; validates decision and required reviewer note; locks the application and matching profile; performs profile publication + application state update + append-only application event in one transaction.
- `professional_application_events` is service-role write-only and has a trigger rejecting direct UPDATE/DELETE (while allowing FK cascade deletion).
- Verification workflow trigger requires moderator capability for review transitions, enforces allowed state transitions, derives reviewer identity/timestamp from `auth.uid()`, and requires documents before submission. Verification status changes are written to `professional_moderation_events` by trigger.
- Portfolio moderation trigger requires moderator capability for pending→approved/rejected and approved→rejected transitions, derives reviewer identity/timestamp, requires rejection note, and controls public/hidden visibility. Moderation transitions are recorded in `professional_moderation_events`.
- Approved portfolio content (title, description, media path, media kind) is immutable to ordinary database roles; a separate trigger enforces provider/profile identity and path prefix.
- Both Storage buckets are private. The portfolio bucket allows image/jpeg, image/png, image/webp and video/mp4 up to 50 MiB; verification bucket allows jpeg/png/webp/PDF up to 15 MiB. Storage upload policies bind paths to the provider/profile and verification IDs.

### M4 — Application review API is capability-enforced at the database boundary

Reviewed source: `app/api/admin/marketplace/applications/[applicationId]/route.ts`, blob `d67142ce20696f227efbb7449c05ffa4003ce7c3`.

The route checks the authenticated user and active platform-admin profile, then calls `review_professional_application` using the request-bound client. Although the route itself checks role=admin rather than the dedicated capability, the RPC independently checks `marketplace_moderator` and derives the actor from `auth.uid()`. The database boundary therefore prevents an ordinary admin without the capability (or without AAL2) from completing the review. The route should still use a consistent capability helper to fail early and make the contract explicit, but this is not equivalent to the verification GET leak above.

### Integration status and limits

The reviewed marketplace API source files were fetched from `feature/independent-marketplace-booking`; they are source-donor findings and are not proof those routes exist on `integration/full-reconciliation`. The live database inspection is read-only. No source files, database rows, functions, migrations or deployments were changed. No tests, typecheck, build, authenticated browser acceptance or signed-URL negative tests were run.

Priority: fix M1 before exposing verification documents to any moderator UI; add M2 path validation as defence in depth; retain the live database moderation guards and append-only event model.

## Follow-up source and live revalidation — 2026-12-27

A second read-only live function-definition check confirms that the provider-owner suspension/deletion predicates are present in the live slot core, both booking-confirmation overloads, public-profile RPC, booking-options RPC, search RPC and reputation RPC. The reputation eligibility correction in `20261227140000_independent_reputation_provider_eligibility_v1.sql` additionally requires an active independent provider account and an active published service. The earlier residual reputation gap is therefore closed in the current live definition.

The live shared slot core still does not enforce `professional_booking_policies.minimum_notice_hours` or `advance_booking_days`. A source-only forward migration `20261227200000_independent_booking_policy_window_enforcement_v1.sql` now adds those predicates with the existing 2-hour/60-day defaults. It has not been applied. The new structural acceptance script has not been executed.


## Superseding live revalidation — 2026-12-29

The earlier "residual public reputation RPC gap" section above is superseded by the later live revalidation and the exact source migration now present on the canonical branch:

- Source migration: `20261227182228_independent_reputation_provider_eligibility_v1.sql`.
- It requires an active `independent` provider account, an active published service, an unsuspended/undeleted owner, a published/discoverable profile, published reviews and completed appointments.
- A read-only catalog query against `lilland-salon` confirmed those predicates in `private.get_independent_professional_reputation(uuid)`.
- The same query confirmed `anon` and `authenticated` cannot execute the public discovery, profile, booking-options or reputation RPCs; `service_role` can execute the active wrappers and private dependencies.
- This is consistent with the applied ACL migration `20261229100310_marketplace_public_rpc_server_only_acl_v1.sql`.

The earlier claim that booking-options and reputation wrappers remain directly executable by browser roles is stale. The current intended path is the rate-limited Next.js service using the server-only Supabase admin client. The corrected read-only acceptance script is `supabase/tests/marketplace_discovery_suspension_guard_acceptance.sql`; it now asserts the server-only ACL rather than the superseded anonymous/authenticated grant model.

Verification on 2026-12-29 was catalog-only and read-only. No live database writes or deployments were performed.
