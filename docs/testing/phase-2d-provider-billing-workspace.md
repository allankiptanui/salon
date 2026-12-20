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


## Sequence 2: entitlement enforcement and lifecycle safeguards — audit

### Audit result

The existing schema contains the catalogue, provider subscription, entitlement snapshot and usage tables. No second entitlement system or replacement tables are needed.

The live Lilland Salon database was checked again during this sequence. The following tables each contained zero rows:

- `subscription_plans`
- `subscription_plan_versions`
- `subscription_plan_version_features`
- `provider_subscriptions`
- `provider_subscription_entitlements`
- `subscription_usage`

Consequently, there is currently no published commercial catalogue, assigned subscription, entitlement snapshot or usage baseline from which a safe restrictive feature policy could be derived.

### Existing database safeguards verified

- Plan versions have immutable price/identity fields and cannot be deleted.
- Plan-version features become immutable after the first subscription references the version.
- Feature keys and value types become immutable after use.
- Provider subscription creation validates an active provider, an active plan, a currently sales-enabled price version and provider audience compatibility.
- Invoice/payment triggers validate provider-account linkage and invoice state.
- Billing reads are restricted by RLS to active owner/admin memberships for the relevant provider account.
- The six public subscription-catalogue administration functions are `SECURITY DEFINER`, use an empty search path, and check `private.is_platform_admin()` before writing. That helper derives authority from the active, unsuspended, undeleted platform-admin profile, not user-editable metadata. Authenticated EXECUTE permission is therefore not, by itself, the authorization decision.

### Enforcement decision

**Do not turn on restrictive subscription gates in this sequence.** A fail-closed implementation would risk blocking all existing salon and independent-provider operations because no provider currently has an assigned subscription or entitlement snapshot. A hardcoded fallback plan, price, quota or feature list would invent commercial policy.

Until a published plan and provider subscription are deliberately configured, existing providers remain operational under the current product access rules. This is a compatibility/grandfathering safeguard, not a claim that a free plan has been commercially defined.

When commercial configuration is ready, enforcement must be introduced centrally and consistently across server actions, API routes and database write paths. It must resolve entitlements from the provider account's current valid subscription and persisted snapshot, never from client-supplied feature values. Missing or ambiguous entitlement data must not silently grant a paid-only feature; baseline existing operations must remain available until an explicit migration/rollout policy is approved. Usage limits must be enforced atomically at the write boundary, not only in UI.

### Required inputs before restrictive enforcement

1. Approved feature catalogue separating baseline operations from paid-only capabilities.
2. Approved plan audience, prices, billing intervals, trial/grace/cancellation treatment and grandfathering rules.
3. Explicit mapping from each paid feature to the affected server and database enforcement points.
4. Defined usage measurement/reset semantics and concurrency-safe limit behaviour.
5. Rollback and support policy for failed, expired or disputed subscription payments.

### Sequence 2 outcome

This is an audit-and-safety decision, not a claim that paid-feature enforcement is complete. No application code, schema, subscription records, plan prices, payment records or live provider access were changed. No M-Pesa flow, billing scheduler or external payment provider was activated. Restrictive enforcement remains blocked on the commercial policy inputs above.

### CI verification for Sequence 1

GitHub Actions CI run #3320 for commit `f15bf4d1500598cbfd821ad2fa6bbaacb8d575ee` completed successfully. Both the `verify` job (dependency high-severity gate, type check, lint, unit tests and production build) and the `Browser acceptance (anonymous + mocked lifecycle)` job passed. This is not authenticated live-provider E2E acceptance.
