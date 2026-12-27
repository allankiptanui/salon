# Reconciliation review — Marketplace route and media boundaries

Date: 2026-12-27
Source: security/platform-capability-remediation @ d679b5e8ffeae2414e46d9f37cdcce64c3fc9563

## Files read

- `app/api/marketplace/professionals/[id]/media/[kind]/route.ts` — 56 lines
- `app/api/marketplace/portfolio/[id]/route.ts` — 56 lines
- `app/api/admin/marketplace/applications/[applicationId]/route.ts` — 41 lines
- `app/api/admin/marketplace/verification/[verificationId]/route.ts` — 32 lines
- `lib/salon/booking-search.ts` — 27 lines
- `app/marketplace/professionals/[id]/page.tsx` — 97 lines

Complete file contents were retrieved. No runtime or database tests were run.

## Positive controls observed

- Public avatar/cover media route requires a valid profile UUID and kind, published + discoverable professional profile, active independent provider account, active published service, and non-suspended/non-deleted owner.
- Avatar/cover paths are constrained to the exact provider/profile prefix and image extensions; signed URLs are short-lived and response caching is disabled.
- Public portfolio route requires approved moderation, public visibility, consent confirmation, published/discoverable profile, active independent provider account, active published service, and active owner profile before issuing a short-lived signed URL.
- Marketplace application review route uses the request-bound Supabase client and `requirePlatformCapability('marketplace_moderator')`, validates input, then invokes a transactional review RPC.
- Verification-document access is capability-gated and returns short-lived signed URLs with no-store caching.
- Marketplace professional page calls database RPCs for public profile, booking options, and reputation rather than assembling all public data from unrestricted client-side table queries.

## Risks / follow-up checks

1. The portfolio route signs `item.media_path` without an explicit path-prefix/extension check in the route. Its safety depends on the database constraints/RPC/storage policies that write and expose portfolio paths. Review those controls before accepting this endpoint.
2. The verification route uses the service-role admin client after the capability gate. This can be safe only if the gate derives the authenticated actor from verified claims and every query is scoped to the authorized review queue. Inspect `requirePlatformCapability` and the underlying capability helper, then test cross-account access.
3. The professional page calls legacy RPCs `get_independent_professional_public_profile`, `get_independent_professional_booking_options`, and `get_independent_professional_reputation`. Audit each function's publication, suspension, deleted-owner, provider-account, private-location, and execution-grant checks. The page itself is not an authorization boundary.
4. Inspect the booking hold and confirmation RPCs and their idempotency/locking behavior. The global suspension guard migration reviewed for confirmation is a positive forward correction, but all legacy/v2 wrappers and alternate booking paths must be covered.
5. Confirm that public discovery, search, slot preview, profile detail, reputation, portfolio and media endpoints all apply consistent owner/provider suspension and publication gates.
6. The `booking-search.ts` helper normalizes filter input and validates UUIDs before constructing PostgREST filter expressions. It is a helper only; caller authorization and result scoping still require review.

## Disposition

Preserve these route patterns as candidates, subject to database/RPC review. Do not accept route-level checks as proof that the full Marketplace privacy boundary is secure. The RPCs, grants, storage policies, and all alternate public entry points must be audited together.
