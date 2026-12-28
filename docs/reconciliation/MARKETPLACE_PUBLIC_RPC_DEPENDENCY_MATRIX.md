# Marketplace public RPC dependency matrix

**Scope:** the nine public Marketplace RPCs previously executable by anon and authenticated callers.  
**Reviewed branch:** integration/full-reconciliation  
**Boundary design:** browser requests go through the rate-limited Next.js read service; PostgREST RPC execution is reserved for service_role.

## Dependency matrix

| Public RPC | Current application entry point | Database call chain | Classification / ACL decision |
|---|---|---|---|
| search_independent_marketplace_discovery | POST /api/marketplace/public/discovery → readMarketplacePublic('discovery') | SECURITY INVOKER wrapper → public.search_independent_marketplace_nearby → private.search_independent_marketplace_nearby; also reads public.independent_services | Active discovery entry point. Grant only to service_role; preserve nested nearby-search permissions. |
| search_independent_marketplace_nearby | No direct browser/API call. Internal dependency of discovery RPC. | SECURITY INVOKER wrapper → private.search_independent_marketplace_nearby (SECURITY DEFINER) | Internal dependency. Grant only to service_role on public wrapper and private implementation. |
| search_independent_marketplace | No current application source callsite found in audited application/components/lib paths. | Legacy SECURITY INVOKER wrapper → private.search_independent_marketplace (SECURITY DEFINER) | Legacy compatibility entry point with no current application callsite. Revoke all execution, including service_role; do not retain a dormant privileged path. |
| filter_independent_marketplace_available_services | No current application source callsite found. Active UI uses slot-preview endpoint instead. | SECURITY DEFINER function; invokes private slot computation under its definer context. | Legacy availability filter with no current application callsite. Revoke all execution, including service_role. |
| preview_independent_marketplace_service_slots | POST /api/marketplace/public/availability → readMarketplacePublic('availability'); called by Marketplace listing filters and independent booking component. | SECURITY DEFINER public RPC; computes bounded public slot previews. | Active availability entry point. Grant only to service_role. |
| get_independent_professional_public_profile | Professional profile page and generateMetadata → readMarketplacePublic('professional-profile' / 'professional-metadata'). | SECURITY INVOKER wrapper → private.get_independent_professional_public_profile (SECURITY DEFINER). | Active profile entry point. Grant only to service_role on public wrapper and private implementation. |
| get_independent_professional_booking_options | Professional profile page → shared professional-profile service operation. | SECURITY INVOKER wrapper → private.get_independent_professional_booking_options (SECURITY DEFINER). | Active profile dependency. Grant only to service_role on public wrapper and private implementation. |
| get_independent_professional_reputation | Professional profile page → shared professional-profile service operation. | SECURITY INVOKER wrapper → private.get_independent_professional_reputation (SECURITY DEFINER). | Active profile dependency. Grant only to service_role on public wrapper and private implementation. |
| get_independent_professional_reputations | POST /api/marketplace/public/reputations → readMarketplacePublic('reputations'); used by Marketplace listing cards. | SECURITY INVOKER wrapper → private.get_independent_professional_reputations (SECURITY DEFINER). | Active batch-reputation entry point. Grant only to service_role on public wrapper and private implementation. |

## Application callsite audit

The active browser components now call only the three rate-limited endpoints:

- components/independent-marketplace.tsx: discovery, availability previews, and batch reputation.
- components/independent-booking.tsx: availability previews. Authenticated hold and confirmation RPCs remain direct because they are authenticated booking mutations, not anonymous public reads.
- app/marketplace/professionals/[id]/page.tsx: profile, metadata, booking options, and single reputation use the shared server-side service.

The active RPC names are confined to lib/marketplace/public-reads.ts fixed allowlist and SQL migration/test sources in the audited callsites. No direct browser calls to the nine public read RPCs remain in those paths. The two unused legacy public RPCs and their private search implementation are retired from all runtime roles.

## ACL migration review

Staged migration: supabase/migrations/20261228100000_marketplace_public_rpc_server_only_acl_v1.sql.

It:
1. Revokes PUBLIC, anon, and authenticated execution on all nine public RPCs.
2. Grants service_role execution on the seven active public wrappers and fully revokes the two unused legacy public RPCs.
3. Revokes PUBLIC, anon, and authenticated execution on the five private SECURITY DEFINER implementations required by the active SECURITY INVOKER call chains.
4. Grants service_role execution on those five private implementations and USAGE on the private schema.
5. Fully revokes the unused private legacy search implementation, including service_role.
6. Does not expose the private schema, change function bodies, or modify table RLS.

Acceptance source: supabase/tests/marketplace_public_rpc_server_only_acceptance.sql.  
CI source-contract test: tests/marketplace-public-rpc-acl-contract.test.ts.

## Review caveats / release gates

- This matrix is based on the integration branch source and migration definitions. The SQL acceptance script must be run against the intended database after separately approved migration application.
- Confirm the deployed hosting ingress provides a trustworthy client IP header before relying on IP-based rate limiting in production. The code rejects missing or malformed addresses; it does not independently prove header provenance.
- The private schema remains unchecked in Supabase Data API exposed schemas.
- The migration is staged as a forward migration only. It has not been applied to live Supabase. No production deployment or branch merge is included in this work.
