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
