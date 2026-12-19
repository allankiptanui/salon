# Phase 2B — Marketplace discovery

## Sequence 1 — delivery mode and server-side ordering

- Added `public.search_independent_marketplace_discovery`, an invoker-security RPC that reuses the existing public nearby search and published-service eligibility rules.
- Added delivery-mode filtering for studio/meeting point and mobile service.
- Added server-side sort modes: recommended, price ascending, price descending and professional experience.
- Kept currency-aware price ordering so unlike currencies are not compared as a single minor-unit scale.
- Updated initial search and pagination; result cards show the delivery modes offered.
- The existing nearby search is capped at 50 candidate rows, so global ordering is bounded to those candidates.

## Sequence 2 — date-specific availability

- Added a date selector to marketplace discovery. When set, initial search and load-more pages are filtered to services with at least one actual bookable slot on that date.
- Added `public.filter_independent_marketplace_available_services(date,uuid[])`. It returns only matching service IDs; it does not expose schedules, appointment records, customer details, hold IDs or time-off details.
- Refactored the existing slot computation into `private.compute_independent_booking_slots_core`. The existing authenticated booking-slot function delegates to this core with public discovery disabled; the public filter invokes the same core in read-only discovery mode.
- The shared slot engine applies professional-local timezone, active weekly rules, date-specific custom-hour/closed-day exceptions, approved time off, pending/confirmed/in-service appointments, active unexpired slot holds, service duration, and before/after buffers.
- Public discovery is read-only. It does not create holds, reserve slots, or alter booking state.
- The batch filter accepts at most 50 service IDs and rejects missing dates or dates more than 366 days ahead.

## Migration and live database

- Migration file: `20261219191900_marketplace_date_specific_availability_v1.sql`.
- Supabase recorded the migration as `20261219191900`.
- The public filter is SECURITY DEFINER because it exposes only the boolean-equivalent service-ID result from the private slot engine. It has explicit anon/authenticated EXECUTE grants and no PUBLIC EXECUTE.
- The private core is not directly executable by anon or authenticated roles. The existing private three-argument slot wrapper remains executable by authenticated users only and continues to enforce the active-customer check.

## Verification

- Live Supabase migration applied successfully.
- Live privilege check: anon/authenticated can execute the public filter; PUBLIC cannot; anon/authenticated cannot directly execute the private core; authenticated can still execute the legacy private slot wrapper; anon cannot.
- Empty-input smoke call returned zero rows.
- SQL acceptance: `supabase/tests/marketplace_date_specific_availability_acceptance.sql`.
- Contract tests: `tests/marketplace-discovery-contract.test.ts` and `tests/marketplace-availability-contract.test.ts`.
- Authenticated end-to-end booking acceptance still requires isolated test identities; none are currently available.
- No merge or deployment was performed. Work remains on `feature/independent-marketplace-booking`.
