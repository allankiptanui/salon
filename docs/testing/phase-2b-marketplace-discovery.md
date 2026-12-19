# Phase 2B — Marketplace discovery, sequence 1

## Implemented
- Added `public.search_independent_marketplace_discovery`, an invoker-security RPC that reuses the existing public nearby search and published-service eligibility rules.
- Added delivery-mode filtering for the only supported modes: studio/meeting point and mobile service.
- Added server-side sort modes: recommended, price ascending, price descending and professional experience.
- Kept currency-aware price ordering: currencies are grouped before comparing minor-unit prices, avoiding a false cross-currency comparison.
- Updated both initial search and pagination to use the discovery RPC.
- Search results display the delivery modes offered by each service.

## Limits and remaining Phase 2B work
- The existing nearby search is capped at 50 candidate rows; this sequence preserves that cap. It does not yet provide a complete global sort across an unbounded result set.
- Date-specific availability filtering is not included in this sequence. It must use the real slot/conflict engine (availability rules, exceptions, approved time off, appointments and active holds), not infer availability from weekly schedules.
- Authenticated customer booking acceptance remains separate and still requires dedicated test identities.
- No deployment, merge or branch creation was performed.

## Migration

The migration is tracked in the repository as `20261219190742_marketplace_discovery_delivery_sort_v1.sql` and is recorded by Supabase under the same version.

## Verification
- Live Supabase migration applied as `marketplace_discovery_delivery_sort_v1`.
- Confirmed RPC is `SECURITY INVOKER`, with explicit anon/authenticated EXECUTE grants and no PUBLIC EXECUTE.
- Anonymous SQL smoke call returned successfully (no currently matching published listings returned).
- Invalid delivery-mode rejection was verified.
- Run `supabase/tests/marketplace_discovery_delivery_sort_acceptance.sql` for the full SQL acceptance assertions.
- Vitest contract test: `tests/marketplace-discovery-contract.test.ts`.
