# Phase 2D Sequence 53 — public marketplace SECURITY DEFINER read-surface review

**Branch:** `feature/independent-marketplace-booking`  
**Supabase project:** existing Lilland Salon (`tqcrorcnawcdlvscztfr`)  
**Migration applied:** `20261220122519_marketplace_availability_filter_discoverability_guard_v1`

## Scope

Reviewed the three public marketplace read RPCs reported by the Supabase security advisor as anon-executable SECURITY DEFINER functions, plus the shared private slot engine and the public discovery caller.

## Function-by-function findings

### 1. `public.get_independent_professional_public_profile(uuid)`

- SECURITY DEFINER, empty search path; anon/authenticated EXECUTE is intentional for public profile discovery.
- Delegates to `private.get_independent_professional_public_profile(uuid)`, which returns only profiles that are discoverable, published, linked to an active independent provider account and have at least one active published service.
- Output fields are deliberately constructed: display identity, headline/bio, experience, languages, specialties, timezone, published services, consent-confirmed public/approved portfolio, public studio/meeting-point labels, visibility-controlled public addresses, and active public mobile service areas.
- Does not return private contact fields, verification documents, internal review notes, private portfolio entries or mobile-base exact address.
- Qualification output is separately filtered by `professional_qualifications.is_public = true`.
- No defect confirmed in the reviewed body.

### 2. `public.preview_independent_marketplace_service_slots(date,uuid[])`

- SECURITY DEFINER, empty search path; anon/authenticated EXECUTE is intentional for public date-specific availability preview.
- Caps input to 30 service IDs and dates to 366 days ahead.
- Requires published, discoverable professional profile, active independent provider account, active published service and uses the shared private slot engine.
- Returns only service IDs and at most three candidate timestamps per service; no customer, appointment or provider private details.
- No defect confirmed in the reviewed body.

### 3. `public.filter_independent_marketplace_available_services(date,uuid[])`

- SECURITY DEFINER, empty search path; anon/authenticated EXECUTE is intentional because it returns only service IDs to filter the marketplace's public search results.
- Caps input to 50 service IDs and dates to 366 days ahead; requires active provider account and active published service; uses the same private slot engine.
- **Confirmed privacy inconsistency:** unlike the profile and slot-preview functions, this filter required a published profile but did not require `professional_profiles.discoverable = true`. A caller who already knew a service UUID could use the public RPC to test availability for a profile that had opted out of marketplace discovery.

## Remediation applied

Migration `marketplace_availability_filter_discoverability_guard_v1` (version `20261220122519`) replaces the filter function and adds `p.discoverable = true` to its profile join.

- Preserves the same function signature and return shape.
- Preserves SECURITY DEFINER and empty search path.
- Preserves anon/authenticated public-read grants and bounded request validation.
- Preserves the shared private slot engine and active provider/service checks.
- No data rows, service publication settings or discoverability settings were changed.

## Live verification

- Catalog confirms the function remains SECURITY DEFINER with empty search path and anon/authenticated EXECUTE retained.
- Function definition contains the new discoverability predicate.
- Empty service-list request returns zero rows.
- No provider, service, appointment, availability, booking, payment or notification rows were created or changed.

## Acceptance limits

- No isolated undiscoverable professional/service test fixture exists, so positive/negative end-to-end API tests against real provider profiles were not run.
- Source-contract regression tests passed CI run #3544: dependency audit, type check, lint, unit tests, production build and anonymous/mock browser acceptance. End-to-end testing with an undiscoverable provider fixture remains outstanding.
- The three advisor findings remain expected because these are intentional public read RPCs with bounded, explicitly filtered outputs. They should not be blanket-revoked.
- Broader trigger/helper/Storage linkage and authenticated owner/provider acceptance remain outstanding.

**Result:** Public profile and slot preview surfaces passed targeted body review. The availability-filter inconsistency is fixed without disabling public marketplace discovery.
