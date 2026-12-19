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

## Sequence 3 — bookable-time previews

- Added `public.preview_independent_marketplace_service_slots(date,uuid[])`, which returns only a service ID and up to three actual slot start instants for the selected date.
- The preview uses the same private slot-computation core as the authenticated booking flow. It does not expose weekly schedules, appointments, customer details, hold IDs, time-off records, or full availability grids.
- Marketplace cards show up to three times in the professional's timezone when the customer has selected an availability date.
- The service and date are carried into the professional booking page. The booking component can preview times without requiring sign-in; sign-in remains required to create the five-minute hold and confirm the booking.
- The hold and confirmation RPCs remain unchanged and authoritative. They recheck the selected slot and reject stale or newly occupied times.
- The public preview is bounded to 30 service IDs per call and three slot starts per service. The query computes each service's slot set once.
- Migration files: `20261219192311_marketplace_public_slot_preview_v1.sql` and `20261219192356_marketplace_slot_preview_query_efficiency_v1.sql`.
- SQL acceptance: `supabase/tests/marketplace_public_slot_preview_acceptance.sql`.
- Contract tests: `tests/marketplace-slot-preview-contract.test.ts`.
- Live privilege check: anon/authenticated can execute the preview RPC; neither can directly execute the private slot core. The preview result shape is `service_id uuid, slots timestamptz[]`; empty-input smoke test returned zero rows.
- There are currently no eligible published independent services in the live project, so a positive live slot preview cannot yet be demonstrated. Authenticated booking acceptance still requires isolated test identities.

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


## Sequence 4 — customer booking completion

- Reworked the customer booking CTA into two explicit server-backed stages: reserve the selected time, then confirm the booking request.
- Sign-in is required before creating a hold. Unauthenticated customers are redirected to the existing login page with the selected service, date and slot preserved in the safe `next` URL.
- Reservation uses the existing `hold_independent_booking_slot` RPC with a fresh idempotency key. The database remains authoritative and enforces the five-minute expiry and slot exclusion.
- The customer sees a five-minute countdown before confirmation. Service, date, delivery mode and available-time selection are locked while the hold is active. If the hold expires, the customer must refresh availability and reserve again.
- Confirmation uses the existing `confirm_independent_booking_v2` RPC, preserving studio and mobile destination validation, server-side travel-area checks, and atomic appointment/event creation.
- Duplicate confirmation clicks are blocked in the client. The server confirmation RPC remains idempotent for a claimed hold; ambiguous network outcomes instruct customers to check My independent bookings before retrying.
- The UI accurately labels the created appointment as a pending booking request. It does not claim that the professional has accepted or confirmed it. Existing appointment events and notification outbox remain responsible for customer/provider notifications.
- The existing My independent bookings page remains the customer source of truth for request status, detail, activity history, private mobile destination and cancellation. No duplicate booking page, RPC, table, notification system or migration was added.
- Contract coverage: `tests/independent-booking-hold-lifecycle.test.ts`.
- Authenticated end-to-end acceptance remains outstanding because isolated customer/provider test identities are not available. Live Supabase currently has no eligible published independent listings, so a positive live booking cannot be exercised safely.
