# Subscription Billing, Invoices and Provider Lifecycle Reconciliation

**Date:** 2026-12-27  
**Target branch:** `integration/full-reconciliation`  
**Implementation source reviewed:** `security/platform-capability-remediation` (`d679b5e8ffeae2414e46d9f37cdcce64c3fc9563`)  
**Additional donor reviewed:** `feature/independent-marketplace-booking`  
**Live database:** `lilland-salon` (`tqcrorcnawcdlvscztfr`), read-only inspection  
**Scope:** owner-controlled subscription catalogue, provider billing, trials, Free fallback, invoices/payments, usage metering, quota enforcement, schedules and source/ledger reconciliation.

## Executive result

The security branch contains the subscription owner console, provider billing workspace, owner-only price version controls, one-time provider trial activation, no-charge trial-to-Free conversion and monthly Free-period rollover. The integration branch does not contain this implementation; it currently has only subscription reconciliation documents and no subscription application paths or source migrations.

The live database is further advanced than the older reconciliation notes and architecture documents indicate. Its migration ledger contains the 2026-12-23 owner/capability migrations and the 2026-12-24 owner pricing and trial/Free-fallback migrations. The live database has the trial claim/lifecycle tables, both subscription cron jobs, the associated privileged RPCs and write guards. All inspected subscription tables are empty: no plans, features, price versions, subscriptions, invoices, payments, entitlements, trial claims or lifecycle operations have been seeded.

This is an important source-control divergence: live schema objects have been applied, but their migration source files and the application implementation are not yet reconciled into `integration/full-reconciliation`. Do not replay these migrations. Recover and reconcile the exact source before any further schema work.

## Branch comparison

### Integration branch

The reviewed integration tree contains:
- `docs/reconciliation/SUBSCRIPTION_MIGRATION_SOURCE_RECOVERY.md`
- `docs/reconciliation/SUBSCRIPTION_TRIAL_INTEGRATION_BOUNDARY.md`

It does not contain the owner subscription console, provider billing page/actions, subscription entitlement/usage libraries, trial lifecycle migrations or subscription acceptance tests found on the security branch.

### Security implementation branch

The security branch contains:
- `app/platform-owner/subscriptions/page.tsx`
- `app/platform-owner/owner-subscription-management-controls.tsx`
- `app/platform-owner/actions.ts`
- `app/provider/billing/page.tsx` and `app/provider/billing/actions.ts`
- `lib/subscriptions/entitlements.ts`
- `lib/subscriptions/feature-policy.ts`
- `lib/subscriptions/usage-metering.ts`
- `lib/subscriptions/enforcement-readiness.ts`
- owner authority, price immutability, provider account, trial/Free fallback migrations and structural/unit/SQL acceptance files.

The owner console creates inactive drafts, manages Salon and Independent audiences, plan metadata, feature definitions, versioned prices, trial terms, feature mappings and publication. Actions require `requirePlatformOwner()`; database owner RPCs enforce platform-owner and MFA authority. Commercial price changes create new versions rather than rewriting an existing agreement.

The provider billing action uses a request-bound Supabase client, validates the authenticated user and calls `provider_start_subscription_trial`. It does not use the admin client or initiate M-Pesa/payment. Trial terms are separately accepted and are explicitly not recurring-payment authorization.

## Live database verification

### Migration ledger

Live migration ledger contains the following relevant source versions:
- Provider account and subscription foundation: `20261216220223`, `20261216220302`, `20261216220538`, `20261216220603`.
- Later provider subscription support and integrity migrations through `20261220125725`.
- Platform capability and owner catalogue work: `20261223100000` through `20261223109000`.
- Owner price authority: `20261224101500`.
- Owner catalogue authority: `20261224110000`.
- Provider trial and Free fallback: `20261224120000`.

These versions are present in the live ledger. Do not apply/replay them because the integration branch lacks their source files.

### Live tables and row counts

The live database has the following subscription structures:
- Catalogue: `subscription_plans`, `subscription_plan_versions`, `subscription_features`, `subscription_plan_version_features`.
- Provider lifecycle: `provider_accounts`, `provider_account_memberships`, `provider_subscriptions`, `provider_subscription_entitlements`, `provider_subscription_trial_claims`, `provider_subscription_lifecycle_operations`, `subscription_events`.
- Financial: `subscription_invoices`, `subscription_invoice_lines`, `subscription_payments`, `subscription_payment_events`.
- Usage accumulator: `subscription_usage`; immutable usage-event rows are in private schema `private.subscription_usage_events`, not a public table named `provider_subscription_usage_events`.

Read-only counts returned zero for plans, price versions, features, feature mappings, provider subscriptions, entitlement snapshots, invoices, payments, subscription events, trial claims and lifecycle operations. This confirms that the catalogue and lifecycle are not seeded/active with provider subscriptions.

RLS is enabled on the inspected provider subscription, entitlement, trial claim, lifecycle operation, invoice and payment tables. RLS is not forced on these tables; privileged SECURITY DEFINER functions and trusted service/database paths therefore remain important boundaries.

### Scheduled workers

Live `cron.job` confirms both subscription workers are active every minute:
- `lilland-provider-trial-expiry-free-downgrade-v1` → `expire_due_provider_subscription_trials(100)`.
- `lilland-provider-free-period-rollover-v1` → `advance_due_provider_free_subscription_periods(100)`.

These jobs are already present live. The earlier workforce/cash audit also found other cron jobs; no schedule was created or changed during this audit.

### Live trial RPC

The live `provider_start_subscription_trial(uuid,uuid,boolean,text)` is SECURITY DEFINER with an empty search path. It derives the actor from `auth.uid()`, requires accepted trial terms and provider billing-management authority, locks the provider account, enforces one trial claim per provider account, validates the active provider and published immutable paid price, pins a matching published Free fallback, materializes entitlements and writes the claim/event transactionally. Its ACL grants authenticated execution, not anon or service_role.

The live trial expiry and Free-period rollover workers are service-role-only. The conversion path is idempotent and creates no invoice or payment. The live trial schema has immutable lifecycle triggers and fallback plan/price/feature-mapping guards.

## Findings

### P1 — Subscription source and application implementation are missing from integration

The live database contains the applied migrations and RPCs, and the security branch contains the source migrations and UI. The integration branch contains neither the source migration sequence nor the application implementation. This is a release-critical source-of-truth gap: an integration checkout cannot reliably reproduce the current live subscription schema or support its owner/provider workflows.

**Required correction:** reconcile exact migration source and app/library/test files from the security branch into integration after dependency and conflict review. Preserve migration version identity; do not rename/replay or regenerate already-applied migration versions.

### P1 — Trial activation is currently impossible because the live catalogue is intentionally empty

The trial-start RPC requires a matching published paid price with an eligible trial and a published matching Free plan/version with active feature mappings. Live counts show zero plans, features, price versions and mappings. Therefore no provider can currently start a trial through this path.

This is consistent with the no-seeding decision. It is not a defect to fix by seeding sample catalogue data without authorization.

**Required correction:** keep trial activation unavailable until the owner UI and enforcement foundations are integrated and accepted, then conduct a separate, explicitly authorized catalogue configuration/seed operation. All plan values must be entered by the Lilland platform owner.

### P1 — Approved Free quotas are not enforced by the usage accumulator

Approved v1 Free limits are:
- Salon: 10 confirmed bookings per monthly cycle, 1 branch, 3 seats including owner, 5 active services.
- Independent: 5 confirmed bookings per monthly cycle, 1 location, 1 seat, 10 active services, 5 public portfolio items.

The security branch's `recordProviderSubscriptionUsage` checks the request user and provider membership, validates subscription period, then calls a service-role RPC to record an idempotent usage event. The live database RPC validates actor profile, provider membership, subscription period and idempotency, then increments `subscription_usage`. It does **not** verify the feature against the current entitlement snapshot or atomically reject an operation when the limit is reached. The accumulator is not a quota gate.

The feature-policy registry intentionally remains empty and `isSubscriptionEnforcementEnabled()` is permanently false. The readiness function always includes a blocker requiring a separately approved rollout.

**Required correction:** implement atomic, entitlement-aware consumption/limit checks at the database write boundary. Booking quota must cover every confirmation path (Salon, Marketplace, manual/receptionist, walk-in, API and RPC). Branch/location, team-seat, service and portfolio limits require separate transactional resource gates. Do not enable enforcement until authenticated cross-app and concurrency acceptance passes and rollout is separately approved.

### P1 — Paid billing and payment authorization are not implemented

The subscription schema has invoice, invoice-line, payment and payment-event tables, but the reviewed source design explicitly states there is no recurring-payment authorization/mandate table, gateway adapter, invoice issuance writer, renewal writer, charge path, successful paid conversion or payment recovery path. The provider trial action is deliberately no-charge.

There is no basis to infer that the presence of invoice/payment tables means billing is operational.

**Required correction:** keep paid charging disabled. Design and separately approve explicit payment consent/mandate evidence bound to provider, immutable price version, amount, currency, billing interval, first charge date and terms version; then implement a provider-neutral settlement writer with idempotent callback/replay handling. Daraja/M-Pesa remains disabled.

### P1 — The subscription usage RPC trusts a caller-supplied actor ID at the service-role boundary

Live `record_provider_subscription_usage_event` is SECURITY DEFINER and service_role-only, and accepts `p_actor_id`. It verifies that this profile is active and is a member of the specified provider account, but does not compare the supplied actor to `auth.uid()`. This can be acceptable only when the service-role caller is a trusted server action that has independently authenticated the request and derived the actor from the session.

The security branch's current `usage-metering.ts` does obtain the user with `requestDb.auth.getUser()`, checks provider entitlement context, and supplies `user.id` to the admin RPC. However, this is a trust boundary: every caller of the service-role RPC must be inventoried and constrained; no client-controlled actor ID may reach it.

**Required correction:** inventory every callsite and expose the usage write only through a narrow server-only module that derives actor identity from a verified request. Consider replacing the actor parameter with a trusted request-context design or an explicit signed/short-lived server authorization contract. Add tests for forged actor IDs, cross-provider membership, suspended users and service-role misuse.

### P2 — The current Free-plan specification is stale about live trial objects

`docs/architecture/SUBSCRIPTION_FREE_PLAN_ENTITLEMENTS_PROPOSAL.md` on the security branch says the trial/Free lifecycle migration and cron jobs are branch-only and that the live database does not have those objects. That statement is no longer accurate: live migration ledger, tables, RPC definitions and both cron jobs confirm the 2026-12-24 trial/Free migration is applied.

The same document correctly records that the catalogue is empty and quota enforcement is not ready.

**Required correction:** update the document during source reconciliation to distinguish applied lifecycle infrastructure from unseeded catalogue data and unimplemented quota enforcement. Preserve the no-seeding rule.

### P2 — Initial Free assignment remains undefined/unimplemented

The trial migration supports trial-to-Free conversion, not automatic assignment of every newly created provider account to Free. The architecture specification explicitly leaves initial Free assignment as a separate onboarding decision.

**Required correction:** decide whether new Salon and Independent accounts are provisioned onto their corresponding Free plan immediately or select Free through an explicit plan action. Whichever path is chosen must create a complete subscription and entitlement snapshot atomically and must not consume the one-time paid trial.

### P2 — Paid renewal, cancellation, refund and recovery policies remain open

The source specification identifies unresolved decisions: recurring mandate versus fresh approval each period; retries, maximum attempts and grace duration; pending/failed initial conversion state; cancellation timing; refunds/proration; tax and gateway fee treatment; multi-account trial eligibility. These should remain disabled until decided. Do not infer policy from available status enum values or invoice/payment tables.

### P2 — Free fallback pinning and rollover are positive controls, but not yet behaviorally accepted

The trial migration pins the exact matching Free price version on trial claim, protects the fallback plan/version/mappings/features while used by an active trial/Free subscriber, and includes anchored monthly rollover using Africa/Nairobi boundaries. Structural SQL and rollback-only behavioral acceptance files exist on the security branch.

Those SQL acceptance files have not been executed against a disposable PostgreSQL database in this audit. Live cron catalog presence confirms scheduling only, not successful job execution or correct behavior under real provider data.

## Positive controls observed

- Owner catalogue and price authority are enforced by SECURITY DEFINER RPCs, platform-owner checks and MFA/AAL2 policy in the source design; price versions are immutable and changes create new versions.
- Provider trial start derives actor from `auth.uid()`, requires active billing authority and accepted trial terms, pins immutable price/fallback snapshots and is transactionally idempotent.
- Trial eligibility is one claim per provider account; repeated matching idempotency key returns the original subscription.
- Trial-to-Free conversion is no-charge, does not create invoice/payment, and is guarded by a unique lifecycle operation.
- Both scheduled subscription workers exist live and are active.
- Subscription and lifecycle tables have RLS enabled, trusted write guards, immutable event records and service-role-only batch workers.
- Catalogue remains empty; no trial or subscription records exist. This avoids unapproved commercial terms or test data being activated.

## Reconciliation actions — ordered

1. Recover the exact live-applied migration sources from `security/platform-capability-remediation` into integration, compare each version against the live ledger, and verify source hashes. No replay.
2. Port owner subscription console and provider billing workspace plus all required actions, libraries, types and tests. Review capability/AAL2 checks and request-bound identity before merging each functional slice.
3. Update stale subscription lifecycle and Free-plan documentation to reflect the live migration/cron state and distinguish infrastructure from unseeded catalogue.
4. Implement entitlement-aware atomic quota gates for confirmed bookings, branches/locations, seats, services and portfolio items. Map every writer in both applications.
5. Close the service-role usage-RPC actor trust boundary by inventorying and testing all callsites.
6. Decide and implement initial Free assignment for newly created provider accounts, with one atomic subscription + entitlement snapshot.
7. Keep invoice/payment/renewal/mandate/recovery writers disabled until explicit payment policy and separate implementation approval.
8. Run the SQL structural and rollback-only behavioral acceptance against a disposable PostgreSQL environment, then real authenticated-session tests, concurrency tests, cross-provider RLS tests, unit/typecheck/build and browser acceptance.
9. Only after all gates pass, request separate approval for catalogue seeding, entitlement enforcement rollout, paid billing, merge and deployment.

## Verification limits

This was a source review plus read-only live schema/catalog/ledger/row-count inspection. No customer/provider personal records were read. No live rows were modified. No SQL migration was applied, no catalogue rows were seeded, no trial was started, no invoice/payment was created, no cron job was changed or manually run, no quota enforcement was enabled, no M-Pesa operation was initiated, no deployment was performed, and no merge to `main` occurred. No tests, typecheck, build or browser acceptance were run.
