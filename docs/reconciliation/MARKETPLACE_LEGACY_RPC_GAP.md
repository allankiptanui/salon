# Reconciliation review — legacy Marketplace RPC authorization gap

Date: 2026-12-27
Source: security/platform-capability-remediation @ d679b5e8ffeae2414e46d9f37cdcce64c3fc9563

## Files reviewed

- `20261217123005_independent_professional_public_profile_detail_v1.sql` — 161 lines
- `20261217124546_independent_professional_public_booking_options_v1.sql` — 77 lines
- `20261218180420_independent_marketplace_verified_reviews_and_reputation_v1.sql` — 164 lines
- `20261223109000_marketplace_legacy_discovery_suspension_guard_v1.sql` — 280 lines

## Confirmed gap

The original public profile RPC eligibility CTE checks:
- professional profile is discoverable and published;
- provider account is independent and active;
- at least one active published service exists.

It does **not** join `public.profiles` to reject a globally suspended or deleted profile owner.

The original public booking-options RPC has the same omission. The reviewed forward migration `20261223109000_marketplace_legacy_discovery_suspension_guard_v1.sql` replaces booking-options and the search RPC with owner-profile suspension/deletion checks, but the migration does not replace the public-profile RPC.

The original reputation RPC checks:
- review status is published;
- appointment is completed;
- professional profile is published and discoverable.

It does **not** check the profile owner's `suspended_at` or `deleted_at`, and it does not check that the associated provider account remains active/independent in its eligible CTE.

The reviewed global-suspension legacy discovery migration does not replace the reputation RPC either.

## Risk

A globally suspended/deleted professional owner may remain visible through at least the legacy public profile and reputation RPCs, even though the public media endpoints and booking confirmation guard have separate owner suspension checks. This creates inconsistent public visibility and can expose profile metadata/reputation after global suspension.

The page `app/marketplace/professionals/[id]/page.tsx` calls the public profile and reputation RPCs directly, so the page's server rendering inherits these function-level gaps.

## Required correction before accepting Marketplace suspension enforcement

Prepare a narrowly scoped forward migration that replaces:
1. `private.get_independent_professional_public_profile(uuid)` with owner-profile active/deleted checks and active independent provider checks, preserving public field privacy and exact return shape.
2. `private.get_independent_professional_reputation(uuid)` with owner-profile active/deleted checks and active independent provider checks, preserving verified-review semantics and return shape.

Then verify:
- public wrapper signatures and grants remain unchanged and least-privilege;
- empty results for suspended/deleted owners;
- active published owners still return the same public data;
- no private mobile base/exact address or verification-document fields leak;
- discovery, profile, booking options, reputation, media, portfolio, slot preview and booking confirmation all agree on the same suspension/publication state.

Do not apply the correction to live Supabase. It is a proposed follow-up for the integration branch after full dependency and test review.



## Follow-up resolution (2026-12-27)

The source sequence closes the previously documented owner-state gaps:

- `20261223108000_marketplace_global_suspension_provider_guard_v1.sql` guards the public profile RPC and shared slot computation.
- `20261223109000_marketplace_legacy_discovery_suspension_guard_v1.sql` guards booking-options, legacy search and reputation against suspended/deleted owners.
- `20261227140000_independent_reputation_provider_eligibility_v1.sql` additionally requires the provider account to be active and independent and at least one active published service for reputation.

The live migration ledger includes the 2026-12-23 suspension migrations and the 2026-12-27 reputation eligibility migration. Their source files were restored to `integration/full-reconciliation` from the security remediation branch; this was a Git source reconciliation only and did not replay or apply migrations.

The prior statement that the 2026-12-23-09000 migration was not applied is stale relative to the live ledger and should not be used as current deployment guidance. Runtime authenticated and public-response privacy acceptance remains outstanding.
