# Phase 2D — Provider billing workspace

## Sequence 1: read-only provider billing overview

Branch: `feature/independent-marketplace-booking`

### Scope delivered

The provider billing route at `/provider/billing` now supports both provider account types:

- Salon provider accounts, for active salon owners and administrators.
- Independent provider accounts, for active independent-account owners and administrators.

The route uses the authenticated Supabase client and existing row-level security policies. It does not accept a provider account ID from the browser, and it does not use the service-role client for provider billing reads.

### Information displayed

- Current or most recent subscription status, plan, price, interval and billing period.
- Trial, grace-period and cancellation-at-period-end information when present.
- Persisted subscription entitlements.
- Published plan catalogue entries eligible for the account's provider type.
- Published monthly/annual price versions and typed plan features.
- Recent invoices and recorded subscription payments.

The provider workspace navigation is account-aware: salon-only billing users see billing navigation rather than independent-professional booking/setup links. Salon administration settings also link to the provider billing overview.

### Safety boundaries

- Read-only; no subscription insert/update/upsert or lifecycle RPC is exposed.
- No checkout, charge, renewal, plan change or cancellation action.
- No plan prices or entitlements are invented.
- M-Pesa remains reserved and inactive.
- Optional marketplace commission is not activated or made compulsory.
- No schema migration or live database write was made in this sequence.

### Verification

Source-contract coverage is in `tests/provider-billing-workspace.test.ts`. CI run #3317 showed type-check, lint and anonymous browser acceptance passing, but the unit suite exposed an existing provider-layout source-contract mismatch. The navigation label was restored in a follow-up commit; a fresh full CI run is required to confirm the correction.

Authenticated salon/provider account acceptance still requires dedicated test identities and an isolated test environment. This sequence does not claim that authenticated E2E acceptance has passed.
