# Phase 2D Sequence 56 — marketplace private-location search privacy

**Branch:** `feature/independent-marketplace-booking`  
**Supabase project:** existing Lilland Salon (`tqcrorcnawcdlvscztfr`)  
**Migration applied:** `20261220123335_marketplace_public_location_only_search_v1`

## Scope

Reviewed the remaining anon-executable private marketplace search functions, their public discovery wrapper, and the prior proximity-ranking privacy migrations.

## Finding

Two public search paths used location data without consistently honoring the provider's public-location setting:

1. `private.search_independent_marketplace(...)` and `private.search_independent_marketplace_nearby(...)` allowed an active `provider_locations` row to satisfy a regional search even when `is_public=false`. This could make a listing appear in a region based only on a private studio/meeting-point location.
2. The nearby search ranking subquery calculated `nearest_public_or_service_origin_meters` from active studio/meeting-point coordinates without requiring `is_public=true` and `exact_address_visibility='public'`. Although no distance or address was returned, private coordinates could influence listing order and reveal approximate proximity through ranking.

The mobile-radius service-area eligibility path uses an active provider-defined service area and its origin to decide whether a customer is within the published coverage radius. That behavior is intentionally preserved: no origin coordinate or exact distance is returned, and the service-area radius is itself a provider-configured public offering.

## Remediation applied

Migration `marketplace_public_location_only_search_v1` (version `20261220123335`) replaces both search functions in place:

- Regional location matching now requires `pl.is_public=true` and a public `independent_studio` or `meeting_point` location.
- Nearby proximity ranking now uses only active, public studio/meeting-point locations whose exact address visibility is explicitly public.
- Private mobile-base origins and non-public studio coordinates no longer affect the ranking signal.
- Public service-area region and radius eligibility remain intact.
- Public output continues to include only public location labels and visibility-approved addresses.
- Function signatures, SECURITY DEFINER status, empty search paths, existing anon/authenticated grants, pagination caps and shared discovery wrapper are preserved.

## Live verification

- Both functions remain SECURITY DEFINER with empty search paths.
- anon/authenticated EXECUTE grants remain unchanged for public discovery.
- Live function definitions contain the public-location region predicate.
- Nearby ranking subquery contains both `pl.is_public` and `pl.exact_address_visibility='public'`.
- No location, provider, service, availability or customer data was changed.
- The rollback-safe SQL acceptance script passed against live Supabase. Final branch CI run #3582 passed dependency audit, type check, lint, unit tests, production build and anonymous/mock browser acceptance.
- No isolated private-location provider fixture exists for an end-to-end ordering test.

## Boundaries

No exact coordinates or addresses were returned during verification. No provider settings, publication flags, booking, payment, subscription, Storage or notification records were changed. No M-Pesa, cron, deployment, merge or branch creation occurred.

**Result:** Regional discovery and proximity ranking now use only location signals the provider has explicitly made public; configured mobile service-area coverage remains functional.
