# Phase 2D Sequence 59 — public marketplace profile helper ACL boundary

**Branch:** `feature/independent-marketplace-booking`  
**Supabase project:** Lilland Salon (`tqcrorcnawcdlvscztfr`)

## Scope

Completed the remaining three public marketplace read SECURITY DEFINER function review:

- `public.get_independent_professional_public_profile(uuid)`
- `public.filter_independent_marketplace_available_services(date,uuid[])`
- `public.preview_independent_marketplace_service_slots(date,uuid[])`

Reviewed their function bodies, exact EXECUTE grants, search paths and the private profile helper called by the public profile wrapper.

## Findings

- All three public wrapper functions are intentional anonymous/authenticated marketplace read surfaces.
- All three have empty search paths and retain explicit discoverability/publication/active-provider filters.
- Availability filtering and slot previews are bounded by date horizon and input array size, and return only service IDs or a maximum of three slot previews per service.
- The public profile wrapper returns a curated JSON projection. It includes only public qualifications, approved/consented public portfolio items, public studio/meeting-point locations and active mobile service areas. Exact address values are returned only when the location is public and exact-address visibility is explicitly public; mobile base addresses are excluded.
- The private helper `private.get_independent_professional_public_profile(uuid)` unexpectedly had explicit EXECUTE grants for `anon` and `authenticated`. Because the private schema has USAGE for these roles, the helper could be directly invoked if the schema is exposed by PostgREST. Its result is public-profile data, but the direct helper bypassed the intended public-wrapper boundary and was unnecessary.

## Remediation applied

Applied migration `marketplace_public_profile_private_helper_acl_v1` (version `20261220124244`).

- Revoked all privileges on the private helper from `PUBLIC`, `anon`, `authenticated` and `service_role`.
- Retained the helper owner (`postgres`) execution privilege.
- Did not change the public wrapper, public availability functions, their bodies, grants, signatures or data.
- The public wrapper remains the supported anonymous/authenticated entry point and invokes its private helper under its SECURITY DEFINER owner context.

## Live verification

- Migration history records version `20261220124244`.
- Private helper ACL is now `{postgres=X/postgres}`.
- `anon`, `authenticated` and `service_role` EXECUTE are all false for the private helper.
- The three public wrapper functions retain anonymous and authenticated EXECUTE and empty search paths.
- A rollback-safe SQL probe under the `anon` role confirmed the private helper is not directly executable. The public wrapper call completed for an unknown UUID and returned its null result.
- No provider, profile, service, location, portfolio, qualification or booking rows were changed.

## Boundaries

No broad private-schema privilege changes were made because PostgREST exposed-schema configuration is still not verifiable from available project metadata. No provider data, customer data, pricing, subscriptions, notifications, M-Pesa, cron, enforcement, deployment or merge changes occurred.

**Result:** The three remaining public marketplace read functions have been reviewed; the unnecessary direct access to their private profile helper has been removed. CI run #3610 passed dependency audit, type check, lint, unit tests, production build and anonymous/mock browser acceptance. Authenticated/public fixture acceptance remains outstanding.
