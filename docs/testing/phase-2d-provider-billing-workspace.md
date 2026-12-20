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


## Sequence 3: platform-owner control centre and lifecycle readiness — audit/design

### Owner authority finding

The current platform authorization helper, `private.is_platform_admin()`, returns true for any authenticated profile whose global `profiles.role='admin'` and whose account is not suspended or deleted. It does not identify one singular platform owner. The existing `/app/admin/subscriptions` page is guarded by `requireRole(['admin'])`, and its catalogue RPCs use the same platform-admin check.

This is adequate for the current admin catalogue foundation, but it is **not sufficient to represent the user's requested exclusive platform-owner authority**. We must not silently equate every platform administrator with the system owner or grant every admin the future authority to change platform-wide enforcement.

No existing `platform_owner` table, owner principal column or platform-owner assignment was found in the live schema. The existing salon/provider `owner` roles are tenant-level roles and must remain separate from Lilland platform ownership.

### Target control-plane architecture

The platform-owner control centre should be a separate, protected control plane, with these layers:

1. **Platform owner principal** — one explicitly assigned owner identity, independent of salon/provider memberships and ordinary platform-admin role.
2. **Platform administrators** — operational administrators with explicitly scoped catalogue and support permissions; no implicit authority to override global enforcement.
3. **Commercial policy catalogue** — plan versions, feature definitions, audience, pricing, billing interval and publication windows. Draft configuration remains inert until explicitly published.
4. **Enforcement policy** — global enforcement mode plus per-feature rollout state, with a safe compatibility mode until the owner activates enforcement.
5. **Provider entitlement resolver** — derives effective entitlements from server-verified subscription state and immutable/persisted plan-version snapshots. Never trusts client-provided entitlement flags.
6. **Audited override service** — owner-only, reason-required, time-bounded provider exemptions and emergency access restoration; every change records actor, previous/new values, reason, timestamp and correlation ID.
7. **Lifecycle/payment service** — handles subscription activation, renewal, grace, cancellation, expiry, refunds and reconciliation through idempotent transitions. Provider-facing billing remains read-only until a payment method and commercial policy are approved.

### Authority and safety rules

- The platform owner may later define which capabilities are baseline, paid, metered or unavailable by plan.
- The owner can enable enforcement globally or roll it out by feature/provider cohort, with a reversible compatibility switch.
- Ordinary platform admins cannot change owner identity, global enforcement mode, price publication, provider overrides or commission policy unless separately and explicitly delegated.
- Salon owners and independent-provider owners can manage only their own provider account billing and cannot change platform-wide plan definitions or entitlements.
- The owner account must use strong authentication and recovery controls. Owner assignment/replacement must not be self-service through ordinary profile metadata or a client-side role field.
- All privileged RPCs must verify authority server-side; hiding UI controls is not authorization.
- Emergency overrides must be narrow, expiring, auditable and unable to modify historical invoices or payment evidence.

### Lifecycle audit findings

- The current database has the subscription, entitlement, invoice, payment, usage and append-only event structures.
- Existing catalogue RPCs create plans/features/price versions, attach typed features and enable/disable sales; these are catalogue operations, not a complete provider subscription lifecycle.
- Provider subscription creation has plan/provider/audience/sales-window validation and a one-current-subscription-per-account index.
- Invoice/payment guards validate subscription/provider and invoice/provider relationships and require an open invoice for payment creation.
- There is no existing app API route under `app/api` for subscription lifecycle management, and no existing provider self-service action to start, change, cancel or pay for a subscription.
- No subscription lifecycle RPCs were found for atomic activation, renewal, grace transitions, cancellation, refund/reversal or provider entitlement snapshot refresh.
- No active provider subscription or payment rows exist in the live database.

### Sequence 3 implementation boundary

Do not wire lifecycle buttons to direct table writes or create provider checkout before the owner principal and commercial policy are defined. The current admin catalogue UI remains a draft catalogue tool; it must not be treated as the future exclusive owner control centre.

A secure owner control centre can be implemented in the existing admin portal after a single owner identity is explicitly bound to a database-side authority record. That identity is not currently represented in the live schema, so no identity assignment or privilege broadening was attempted in this sequence.

### Required follow-on implementation

1. Establish the platform-owner principal and bootstrap/recovery procedure, without relying on editable profile metadata.
2. Split platform-owner-only capabilities from ordinary platform-admin catalogue permissions.
3. Add an owner-only control-centre surface for policy configuration and enforcement mode, initially defaulting to compatibility/no enforcement.
4. Add central entitlement resolution and an auditable feature-policy registry; preserve current provider operations while enforcement is off.
5. Implement atomic subscription lifecycle RPCs and payment reconciliation only after the provider and payment policies are approved.
6. Add tests for owner/admin/provider-owner separation, forged client claims, revoked/suspended owner sessions, audit completeness, rollback and enforcement-off compatibility.

### Sequence 3 outcome

The architecture and authorization boundary are now specified. No owner identity was assigned, no privileges were broadened, no billing lifecycle was activated, and no live schema or subscription records were changed. The owner control centre is a planned implementation target, not yet delivered.


## Sequence 4: exclusive platform-owner principal foundation — implemented

### Database foundation

Three forward-only migrations were applied to the existing Lilland Salon Supabase project:

- `20261220072311_20261220102200_platform_owner_principal_foundation_v1.sql`
- `20261220072344_20261220103000_platform_owner_rpc_privilege_hardening_v1.sql`
- `20261220072520_platform_owner_server_rpc_hardening_v1.sql`

They add a singleton `private.platform_owner_principal` record referencing `auth.users(id)`. The table has RLS enabled and no table privileges for `public`, `anon`, `authenticated` or `service_role`. There is no application-facing insert, update, delete or bootstrap RPC.

The final predicate `public.is_platform_owner(p_user_id uuid)` is a stable `SECURITY DEFINER` function with an empty search path. It returns true only when the supplied user ID matches the explicitly assigned principal and that user's profile is neither suspended nor deleted. The predicate is executable by `service_role` only; public, anonymous and authenticated execution is revoked. The server-only caller supplies the subject from verified request claims, never a browser-provided ID. It does not use `profiles.role`, email, user metadata or provider memberships.

### Application route guard

Added `lib/platform-owner.ts` with `requirePlatformOwner()`. It uses the request-bound authenticated Supabase client to verify the session claims and require MFA assurance level `aal2`. It then calls the service-role-only database predicate from a server-only module, passing only the verified Auth subject. Missing claims, insufficient assurance, predicate errors and non-owner identities fail closed. It does not rely on `requireRole(['admin'])`, which is tied to a salon membership.

### Deliberately not done

- The principal table was initially empty when Sequence 4 was implemented. The owner subsequently supplied the exact Auth UUID; it was verified as an existing, active Auth user/profile and explicitly assigned as the singleton platform-owner principal. A live predicate check returned true and confirmed exactly one assignment.
- The first owner control-centre page is delivered in Sequence 5 as a read-only view behind the owner + AAL2 server guard.
- No existing platform-admin or provider-owner permissions were expanded or changed.
- No subscription prices, feature restrictions, provider overrides, commission rules or payment flows were activated.
- Enforcement remains in compatibility mode; M-Pesa remains reserved and inactive.

### Verification

Live schema checks confirmed the principal table and predicate exist, RLS is enabled, the table has no application-role grants, and the singleton owner assignment is present. A separate privilege-hardening migration was applied after inspecting the routine grants. The initial authenticated RPC was then replaced with a service-role-only predicate after the Supabase security advisor flagged the authenticated `SECURITY DEFINER` exposure; the advisor no longer lists this owner predicate. Source-contract tests were added in `tests/platform-owner-principal.test.ts`; a fresh CI run is still required.

### Remaining prerequisite

The principal bootstrap prerequisite is complete. MFA enrollment/recovery UX and the broader separation of owner-only catalogue, enforcement and override permissions remain follow-on work; the owner portal currently requires an already MFA-assured session.


## Sequence 5: read-only platform owner control centre — implemented

### Delivered

Added `app/platform-owner/page.tsx` at `/platform-owner`. The page calls `requirePlatformOwner()` before creating or using the service-role client. The existing guard verifies request-bound Supabase Auth claims, requires AAL2, and checks the explicit singleton owner principal through the service-role-only database predicate.

The first release provides read-only visibility into:

- Salon and independent provider-account totals, plus active provider accounts.
- Active subscription plans, currently sales-enabled price versions and active feature definitions.
- Recorded provider subscriptions, current subscription states, invoices and subscription payments.
- Existing plan audiences, version numbers, billing intervals, currency/amount, trial duration and sales windows.
- Recent subscription-catalogue event types and timestamps.

### Safety boundary

- The page contains no insert, update, upsert or RPC mutation path.
- It does not expose plan creation/editing/publication, feature entitlement changes, global enforcement, provider overrides, commission changes, checkout, refunds or payment initiation.
- It explicitly reports that compatibility safeguards remain in place and no paid-only feature gates have been activated.
- It does not link ordinary platform admins into the owner control plane.
- M-Pesa remains reserved and inactive. No scheduler, external payment provider, merge or deployment was activated.

### Tests and acceptance

Added `tests/platform-owner-control-centre.test.ts` to assert that the owner guard executes before service-role reads, the required platform datasets are visible, no mutation methods are exposed and compatibility mode remains explicit.

The page is a read-only control-plane shell, not completion of owner operations. Authenticated browser acceptance using the owner's actual AAL2 session is still outstanding; CI source-contract and mocked browser tests do not prove that live MFA login or real browser access works. MFA enrollment and recovery, owner/admin permission separation for catalogue changes, central entitlement resolution, audited overrides and atomic billing lifecycle operations remain subsequent sequences.



## Sequence 6: catalogue authority separation — audit complete, remediation required

### Live authorization result

A fresh read-only inspection of the existing Lilland Salon database and current branch found that the platform-owner principal is assigned and active, but the six subscription-catalogue RPCs still authorize through `private.is_platform_admin()`:

- `admin_create_subscription_plan`
- `admin_create_subscription_plan_version`
- `admin_set_subscription_plan_active`
- `admin_set_subscription_plan_version_sales`
- `admin_create_subscription_feature`
- `admin_set_subscription_plan_version_feature`

The live function definitions are all `SECURITY DEFINER` with an empty search path. Anonymous execution is revoked and authenticated execution is granted. Each function checks `private.is_platform_admin()`, which returns true for any active, unsuspended, undeleted profile with `profiles.role='admin'`.

The assigned platform-owner profile currently also has the ordinary `admin` role. Therefore, the owner can pass this predicate, but so can every other active platform admin. In particular, ordinary admins can currently activate/deactivate plans and publish/withdraw price versions. This is a real database authorization gap relative to the approved owner-authority design; hiding those controls in the browser would not fix it.

The existing admin catalogue page reads using the service-role client after its admin route guard, while the client component invokes the six authenticated RPCs directly. The current owner dashboard remains read-only and does not expose those mutation functions.

### Required authority split

The intended split for the remediation is:

1. Ordinary platform admins may prepare draft catalogue entries and typed feature assignments within the existing admin scope.
2. Only the explicit platform-owner principal may activate/deactivate plans and publish/withdraw price versions.
3. Any future global enforcement mode, provider override, commission policy or owner-principal change remains owner-only and must use separate audited server-side operations.
4. The database function must independently enforce the authority boundary using the singleton owner record and `auth.uid()`; client flags and UI visibility are not authorization.
5. The owner portal must eventually expose owner-only publication controls, while ordinary admin screens clearly distinguish draft preparation from owner publication.
6. Tests must prove that a non-owner admin cannot publish or activate even when directly invoking the RPC, that the assigned owner can, and that unauthenticated/provider-owner/suspended/deleted identities fail closed.

### Sequence 6 outcome and implementation gate

This sequence is an audit only. No SQL, migration, application code, catalogue data, role assignment, price, provider subscription or permission was changed. The live database remains in its prior state, including the identified authorization gap.

The next implementation must be a forward-only migration that introduces a narrowly scoped database-side owner predicate and replaces the activation/publication RPC authorization checks. The migration must preserve draft preparation for ordinary admins, keep existing plan/version records intact, retain append-only audit events, and add regression tests before the owner UI is enabled. Do not activate subscription enforcement or payment lifecycle features as part of this remediation.

The branch's latest verified CI run for the preceding Sequence 5 work is GitHub Actions run #3345: dependency audit, type check, lint, unit tests, production build and anonymous/mock browser acceptance all passed. This does not constitute authenticated owner AAL2 browser acceptance.


## Sequence 7: separate draft catalogue preparation from owner publication

### Delivered

The ordinary platform-admin catalogue interface at `/app/admin/subscriptions` is now limited to draft preparation:

- Platform admins can prepare plan catalogue entries, price-version drafts, feature definitions and typed feature assignments.
- Plan activation/deactivation controls have been removed from this interface.
- Price-version publish/withdraw controls have been removed from this interface.
- Existing activation and sales status is displayed read-only so administrators can understand catalogue state.
- The component no longer invokes either owner-only publication RPC.

The database remains the authorization boundary. Removing controls from the ordinary admin UI is a usability and least-privilege measure, not a substitute for the owner/MFA checks now enforced inside the two database functions.

### Verification boundary

The direct database authorization checks were verified after the live Supabase change. This application update has been committed to `feature/independent-marketplace-booking`; it has not been deployed. CI and authenticated browser acceptance remain to be run.

The owner-only publication controls in `/platform-owner` are the next implementation sequence. They must use server-side owner authorization and must not call the privileged RPCs from an ordinary client component. No plan activation, price publication, subscription charge or payment operation was performed in this sequence.


## Sequence 8: owner-only catalogue publication controls

### Delivered

The `/platform-owner` control centre now includes plan activation/deactivation and price-version publication/withdrawal controls.

- Controls render only inside the existing platform-owner route, which requires the explicit owner principal and an AAL2 session.
- Mutations are implemented as server actions. Each action independently calls `requirePlatformOwner()`, validates UUID and boolean inputs, and revalidates the owner page after success.
- Actions use the request-bound authenticated Supabase server client—not the service-role client—so the database receives the owner's JWT context. This is required because the protected database functions verify `auth.uid()` and the JWT `aal` claim themselves.
- The database remains authoritative: both RPCs independently check the singleton owner principal, active profile and AAL2 claim.
- Browser confirmation is required before activating/deactivating a plan or publishing/withdrawing a price version.
- Ordinary admin catalogue UI remains draft-preparation-only.

### Scope and acceptance boundary

This sequence does not create plans, set prices, publish a price version, activate a plan, start a provider subscription, charge a customer/provider, enable M-Pesa, or activate enforcement. The owner controls are available for deliberate future use once commercial terms have been approved.

Source-contract tests cover the owner gate, authenticated JWT-preserving client, input validation and owner-page wiring. CI must still pass, and authenticated browser acceptance using the owner's AAL2 session remains outstanding. No deployment or merge was performed.


## Sequence 9: inert catalogue draft defaults — implemented directly in live Supabase

### Issue found during owner-control acceptance review

A read-only inspection of the live catalogue schema and creation RPCs found that ordinary-admin plan creation explicitly inserted `active = true`, and the table defaults for both `subscription_plans.active` and `subscription_plan_versions.sales_enabled` were also `true`. The price-version creation RPC explicitly overrode its table default to `false`, but the schema defaults were not safe for other future insert paths.

That behaviour conflicted with the approved commercial-control model: ordinary admins may prepare drafts, while only the platform owner may activate plans and publish prices.

### Live database correction

Applied forward-only migration `platform_owner_catalogue_draft_defaults_v1` directly to the existing Lilland Salon Supabase project:

- Changed `subscription_plans.active` default to `false`.
- Changed `subscription_plan_versions.sales_enabled` default to `false`.
- Replaced `admin_create_subscription_plan` so newly created plans are explicitly inserted as inactive drafts and the creation event records `active: false`.
- Preserved the RPC's existing platform-admin authorization, `SECURITY DEFINER` property and empty search path.
- Did not alter the owner-only activation/publication RPCs or their MFA/owner checks.

### Verification

Live SQL verification confirmed both column defaults are now `false`, the plan-creation function explicitly inserts `false`, and the plan/version tables still contain zero rows. No existing catalogue, provider, subscription, invoice, payment or entitlement data was changed.

The Supabase security advisor continues to report broader existing findings across the project, including RLS-without-policy informational findings and generic SECURITY DEFINER warnings. The two owner publication RPCs are intentionally callable by authenticated sessions because their function bodies enforce the explicit owner principal and AAL2 checks; the advisor's generic warning is not proof that those checks are bypassed. Unrelated advisor findings were not changed in this sequence.

### CI and remaining acceptance

GitHub Actions CI run #3357 for commit `64b896ec305716c37246d5dd593d14b352586bf3` passed both jobs:

- `verify`: high-severity dependency audit, type check, lint, unit tests and production build.
- `Browser acceptance (anonymous + mocked lifecycle)`: passed.

This does not prove authenticated owner AAL2 browser acceptance or non-owner direct-RPC denial with separate live identities. Those checks remain blocked on safe dedicated test identities and an authorized preview/test environment. No subscription enforcement, checkout, provider charge, refund, commission policy or M-Pesa flow was activated. No merge or deployment was performed.


## Sequence 10: entitlement enforcement coverage — audit

### Live catalogue and entitlement state

A fresh read-only query against the existing Lilland Salon Supabase project returned:

- Subscription feature definitions: 0
- Plan-version feature assignments: 0
- Provider subscriptions: 0
- Provider entitlement snapshots: 0
- Subscription usage rows: 0

There are no configured commercial feature definitions or provider entitlement records to resolve today. The existing schema structures remain available; no substitute feature catalogue or fallback plan was invented.

### Application architecture inspection

The current branch contains the provider billing read-only page, subscription catalogue preparation UI, owner-only publication controls, and the platform-owner guard. The `lib/` tree contains no central subscription entitlement resolver or shared feature-policy enforcement module. No subscription enforcement middleware or shared gate was identified in the inspected application/API route structure.

The application has numerous existing salon and independent-provider booking, workforce, reporting, messaging, rewards, and payment routes. They must not be individually restricted by scattered UI checks or a client-side feature flag. A future entitlement rollout must inventory each protected server action/API route and any database write boundary, then route all applicable checks through one server-side resolver.

### Security and compatibility decision

Do not add a global enforcement toggle or mark any current feature paid in this sequence. With no feature catalogue, subscription snapshots or approved baseline/paid classification, an enforcement control would either be ineffective or could block existing providers. The control centre continues to state that compatibility safeguards are retained and that no paid-only gates are active.

The next implementation must establish a typed feature-policy registry and a central resolver with these properties:

1. The provider account is derived from authenticated server context and verified membership, never accepted as an arbitrary client account ID.
2. The resolver reads the current valid subscription and persisted immutable entitlement snapshot for that provider.
3. It distinguishes baseline, paid, metered and not-yet-classified features; missing policy must not silently grant paid access.
4. Compatibility mode preserves existing provider workflows until a deliberate rollout is approved.
5. Usage limits are checked and incremented atomically at the write boundary to prevent concurrent over-consumption.
6. Any owner override is separately authorized, reason-required, time-bounded and audited.
7. Booking, payment, cash, workforce, inventory, notification and marketplace regression suites remain mandatory before enforcement can be enabled.

### Sequence 10 outcome

Audit only. No application code, SQL, schema, policies, subscription data, feature definitions, provider access, payment configuration or enforcement state was changed. This sequence does not claim that paid-feature enforcement is implemented. M-Pesa remains reserved and inactive; no merge or deployment was performed.


## Sequence 11: central provider entitlement context — implemented, compatibility-only

### Application foundation

Added `lib/subscriptions/feature-policy.ts`:

- Defines typed classifications: `baseline`, `paid`, `metered`, and `unclassified`.
- Keeps the registry empty until the platform owner approves the commercial feature matrix.
- Classifies unknown feature keys as `unclassified`.
- Exposes a hard-coded false enforcement state; no owner or provider can enable enforcement through this module.

Added `lib/subscriptions/entitlements.ts`:

- Exposes `getProviderEntitlementContext(providerAccountId)` as a server-only resolver.
- Validates UUID input and obtains the signed-in user from request-bound Supabase Auth.
- Verifies an active independent-provider membership or an active salon membership linked to the requested provider account before constructing the service-role client.
- Checks that the user profile is not suspended or deleted and that the provider account is active and matches the membership type.
- Reads the current subscription context, effective entitlement snapshots and current-period usage from the existing subscription tables.
- Returns feature classifications and usage as informational context only. Every returned feature has `enforced: false`; the result is explicitly `enforcementMode: 'compatibility'` and `enforcementEnabled: false`.
- Fails closed when identity, membership, profile, provider account or data reads cannot be verified.
- Does not use browser-supplied role values, user metadata or client-side feature flags.

Added `tests/subscription-entitlement-foundation.test.ts` for the empty/unclassified registry, membership-before-service-role ordering, suspension/deletion checks and compatibility-only return contract.

### Explicit non-goals

This sequence does not decide which features are baseline, paid or metered. It does not implement access denial, usage reservation/increment, global enforcement settings, owner overrides, lifecycle transitions, checkout, payments or billing automation. It is not yet wired into existing booking, workforce, reporting or payment routes. The resolver is a common, server-only read foundation; future enforcement must be separately approved, mapped to all relevant write boundaries and verified with authenticated tenant tests.

### Verification status

Source-level tests were added. CI is required before this sequence is accepted. No live database schema, policies, data, subscriptions, entitlement snapshots, usage records, provider access or payment settings were changed. Compatibility remains the only enforcement mode. No merge or deployment.


## Sequence 12: subscription enforcement boundary map — completed (audit only)

Created `docs/testing/phase-2d-subscription-enforcement-boundary-map.md`. The map covers provider onboarding, public marketplace discovery, booking/availability, services/team, workforce, payments/refunds, cash operations, reporting/exports, notifications, loyalty/rewards/discounts, optional integrations and the platform-owner control plane.

The audit identifies the correct future enforcement boundary for each family: authenticated provider membership and tenant scope at the server layer, plus database-side authorization/atomicity for protected writes. It explicitly protects customer booking continuity, historic financial records, refunds/reconciliation, essential transactional notifications, earned rewards and marketplace/customer access from simplistic subscription-expiry gates.

Potential metering dimensions (staff seats, branches, booking volume, advanced reporting, marketing broadcasts and optional integrations) are recorded only as candidates. No commercial classification, quota, price, trial, grace or grandfathering rule has been approved or encoded.

The map also records current gaps: the resolver is not wired into routes; the feature registry is empty; no central enforcement switch or atomic usage reservation RPC exists; and inventory routes are not present in this branch's current API inventory and will need a separate mapping when integrated.

No application routes, database objects, RLS policies, provider access or subscription/payment data changed. Enforcement remains disabled. No merge or deployment.


## Sequence 13: atomic subscription usage metering — implemented, not enforced

### Live Supabase change

Applied migration `atomic_subscription_usage_metering_v1` directly to the existing Lilland Salon Supabase project. No local migration file or local database was required.

The migration adds one private ledger table, `private.subscription_usage_events`, because the existing `public.subscription_usage` table already has a unique key for one aggregate row per subscription, feature and period but no per-event idempotency key.

The private event ledger records provider, subscription, usage row, feature, period, idempotency key, positive delta, optional limit snapshot, actor and timestamp. It has a unique constraint on `(provider_account_id, idempotency_key)`, foreign keys back to the existing provider/subscription/usage records, RLS enabled, and no grants to API roles or service_role.

Added `public.record_provider_subscription_usage_event(...)` as a SECURITY DEFINER function with an empty search path and fully qualified references. EXECUTE is revoked from public, anon and authenticated, and granted only to service_role. The function independently validates:

- active, non-suspended and non-deleted actor profile;
- active provider account and matching provider type;
- active membership in the requested independent provider or salon;
- subscription ownership, eligible subscription status and exact current billing-period boundaries;
- bounded feature/idempotency key lengths, positive finite delta, valid period and non-negative finite optional limit snapshot.

The function first claims the idempotency key. A retry with identical payload returns the existing usage row without incrementing it again; reuse of the same key with a different payload raises an idempotency conflict. New events atomically upsert the existing `public.subscription_usage` aggregate and increment `used_value` in the database transaction. The limit snapshot is recorded but never enforced.

### Server-side application wrapper

Added `lib/subscriptions/usage-metering.ts`. It obtains the actor from request-bound Supabase Auth, resolves active provider membership using the shared entitlement resolver, validates the subscription and billing period, then invokes the service-role-only RPC. The database repeats actor, membership, provider and subscription checks. The wrapper is server-only and does not accept an actor ID from the caller.

Added `tests/subscription-usage-metering.test.ts` for request identity and membership-before-service-role ordering, period/input validation, idempotency-result handling and the absence of client-side limit enforcement.

### Live verification

Post-migration checks confirmed:

- The private ledger exists and RLS is enabled.
- No grants exist for public, anon, authenticated or service_role on the ledger.
- The RPC is SECURITY DEFINER with `search_path=''`.
- anon EXECUTE: false; authenticated EXECUTE: false; service_role EXECUTE: true.
- The private ledger contains 0 rows; no existing usage aggregates were modified.

There are currently no provider subscriptions in the live project, so a successful authenticated usage event and concurrent/replay test cannot be run without manufacturing subscription test data. No synthetic provider, subscription, or usage data was inserted. CI and authenticated integration acceptance remain required.

### Enforcement boundary

This is atomic usage accounting only. It does not compare usage against a limit, deny an operation, set a plan quota, classify a feature, reserve usage before a business write, or connect metering to booking/staff/branch/reporting operations. The feature registry remains empty and enforcement remains disabled. Future metered business writes must call the usage operation in the same database transaction as the protected write (or use an equivalent transactional trigger/RPC); calling it afterward would not provide atomic business-operation enforcement.

No existing provider access, booking, workforce, payment, cash, inventory, notification or marketplace workflow changed. No plan or subscription was created, no payment was made, M-Pesa remains inactive, and no merge or deployment was performed.

## Sequence 14: owner-controlled feature policy classification — implemented, enforcement disabled

### Live Supabase policy metadata

Applied forward-only migrations directly to the existing Lilland Salon Supabase project:

- `platform_owner_feature_classification_drafts_v1`
- `platform_owner_feature_classification_null_guard_v1`

Extended the existing `public.subscription_features` catalogue with `commercial_classification`, defaulting to `unclassified`, constrained to:

- `unclassified`
- `baseline`
- `paid`
- `metered`

No replacement feature catalogue or duplicate policy table was created.

Added `public.platform_owner_set_subscription_feature_classification(...)`. The RPC is SECURITY DEFINER with an empty search path, requires the explicit singleton platform-owner principal, active profile and AAL2 JWT assurance, and requires a reason for each change. It locks the feature row, updates only its classification and appends an immutable `subscription_catalog_events` record with the previous/new classification and reason. Anonymous and service-role EXECUTE are revoked; authenticated EXECUTE is granted so the owner session can call it. The function body is the authorization boundary.

### Owner portal and resolver

- Added an MFA-gated server action that validates the feature ID, classification and reason before calling the owner RPC with the request-bound authenticated client.
- Added owner portal controls for `baseline`, `paid`, `metered` and `unclassified`.
- The portal explains that classification does not set prices, quotas, entitlements or restrictions.
- The server-side entitlement resolver now loads the persisted feature classification after membership verification and includes it in the read-only entitlement context.
- The hard-disabled enforcement function remains `false`; no route or database business-write path applies a paid/metered gate.

### Live verification

- `subscription_features.commercial_classification` exists, is NOT NULL and defaults to `unclassified`.
- Owner classification RPC: SECURITY DEFINER, `search_path=''`, anon EXECUTE false, authenticated EXECUTE true, service_role EXECUTE false.
- A null-actor call under the authenticated database role was denied with SQLSTATE `42501`.
- Live feature definitions: 0; baseline: 0; paid: 0; metered: 0; unclassified: 0. No feature was classified.
- The existing canonical usage RPC `record_provider_subscription_usage_event(...)` remains service-role-only. An overlapping exploratory RPC was removed with cleanup migration `subscription_usage_duplicate_rpc_cleanup_v1`; the canonical usage ledger and RPC were preserved.
- The Supabase advisor continues to report pre-existing RLS-without-policy informational findings and generic SECURITY DEFINER warnings. It now also reports the owner classification RPC under the generic authenticated SECURITY DEFINER warning category; its function body independently enforces owner principal, active profile and AAL2. No unrelated advisor finding was changed.

### Acceptance boundary

CI for the Sequence 13 baseline (run #3371) passed dependency audit, type-check, lint, unit tests, production build and anonymous/mock browser acceptance. Sequence 14 code changes still require a fresh CI run. Authenticated owner AAL2 acceptance and real non-owner denial using dedicated test identities remain outstanding.

No feature classification, price, quota, plan, subscription, entitlement snapshot, provider access, charge, refund or payment was changed. No enforcement switch was added or enabled. M-Pesa remains reserved and inactive. No merge or deployment was performed.

## Sequence 15: non-authorizing enforcement-readiness gate — implemented

### Application changes

Added `lib/subscriptions/enforcement-readiness.ts`, a pure assessment function that checks for:

- active feature definitions and zero unclassified active features;
- active subscription plans and published price versions;
- provider subscription lifecycle records and entitlement snapshots;
- authenticated owner MFA acceptance;
- non-owner direct-RPC denial acceptance;
- complete server/database business-write boundary coverage;
- booking, workforce, finance, notifications and marketplace regression acceptance.

The function is deliberately non-authorizing: its return type is permanently `ready: false` / `status: 'blocked'`, even if all supplied prerequisites are true. It always retains a separate rollout/rollback design blocker. It has no database mutation or enforcement activation path.

The platform-owner control centre now displays the live catalogue/lifecycle counts and outstanding acceptance blockers. Authentication, boundary coverage and regression acceptance remain explicitly false until their evidence is actually produced. The panel does not imply that a green checklist could activate enforcement.

Added unit tests for missing prerequisites, the permanent blocked result, and absence of an activation result.

### Verification and safety

Sequence 14 CI run #3379 passed all configured jobs, including dependency audit, type-check, lint, unit tests, production build and anonymous/mock browser acceptance.

Sequence 15 changes are committed on the existing `feature/independent-marketplace-booking` branch and require a fresh CI run. No new branch was created. No database schema/data changes were needed for this sequence.

No feature was classified, no plan/price/subscription was created or published, no provider workflow was gated, and no enforcement/rollout switch was added. M-Pesa remains reserved and inactive. No merge or deployment was performed.


## Sequence 16: staged enforcement rollout draft foundation — implemented, hard-off

### Live Supabase foundation

Applied forward-only migrations directly to the existing Lilland Salon Supabase project:

- `platform_owner_subscription_rollout_draft_foundation_v1`
- `platform_owner_subscription_rollout_draft_alias_fix_v1`
- `platform_owner_subscription_rollout_draft_read_model_v1`

The migrations add three private tables, without replacing existing subscription or audit infrastructure:

- `private.subscription_enforcement_rollout_drafts`: singleton proposal with a proposed stage, pilot percentage, monitoring window, last editor, timestamp and required reason.
- `private.subscription_enforcement_rollout_cohorts`: selected provider-account IDs for a proposed pilot/monitoring cohort, with foreign-key protection against deleting referenced providers.
- `private.subscription_enforcement_rollout_events`: append-only draft-change evidence containing actor, previous/new snapshots, reason and timestamp.

All three tables have RLS enabled. API roles have no direct table access. The service role has SELECT only for the server-side owner dashboard; it has no direct INSERT, UPDATE or DELETE grant. The event ledger has no API-role mutation path.

Added `public.platform_owner_save_subscription_rollout_draft(...)`:
- SECURITY DEFINER with an empty search path and fully qualified object references.
- Requires the explicit platform-owner principal, active profile and AAL2 JWT.
- Requires a 12–1000 character reason.
- Validates stage, pilot percentage, monitoring window, unique cohort IDs, maximum cohort size and active provider-account membership.
- Compatibility proposals must have a zero pilot percentage and an empty cohort.
- Pilot/monitoring proposals require a non-empty cohort and a positive percentage.
- Updates the draft, cohort and append-only event in one transaction.
- Does not create an active rollout, change provider entitlements, or enforce feature restrictions.
- EXECUTE is revoked from public, anon and service_role and granted to authenticated sessions; the function body enforces owner/AAL2 authorization.

Added `public.platform_owner_get_subscription_rollout_draft()`, a read-only SECURITY DEFINER function available only to service_role. It returns the draft, cohort count and recent audit events for the already MFA-gated owner page. Authenticated and anonymous EXECUTE are revoked.

### Owner portal

The owner control centre now displays:
- Proposed stage, pilot percentage and monitoring window.
- Number of provider accounts in the proposed cohort.
- Last update and draft rationale.
- Recent draft audit history.
- Explicit effective mode: compatibility; enforcement off.

This sequence deliberately provides a read-only draft status panel. It does not yet expose draft editing, activation, traffic sampling, automated monitoring, emergency rollback or provider restriction controls. Those require separate implementation and acceptance.

### Live verification

- All three private tables exist and have RLS enabled.
- Direct table grants: service_role SELECT only; no grants to anon, authenticated or public.
- Save RPC: SECURITY DEFINER, `search_path=''`; anon EXECUTE false, authenticated EXECUTE true, service_role EXECUTE false.
- Read RPC: service_role-only EXECUTE.
- Initial draft is `compatibility`, pilot percentage 0, monitoring window 1440 minutes, no selected providers and no draft events.
- No provider accounts were added to a cohort; no provider subscription, entitlement, price, payment or feature classification changed.

### Acceptance boundary

Added source-contract tests for owner-guard ordering and the non-activating panel. CI must pass before this sequence is accepted. Authenticated owner AAL2 save success and non-owner direct-RPC denial with separate dedicated identities remain outstanding. No enforcement was activated, no deployment or merge was performed, and M-Pesa remains reserved and inactive.


## Sequence 17: owner-only rollout draft editor — implemented, non-activating

### Owner portal draft editor

Added an MFA-gated server action that:
- calls `requirePlatformOwner()` before processing the mutation;
- validates the proposed stage, integer pilot percentage, monitoring window, provider UUIDs, duplicate IDs, cohort maximum and mandatory rationale;
- requires compatibility proposals to use 0% and an empty cohort;
- requires pilot/monitoring proposals to use a 1–100% pilot and at least one provider;
- uses the request-bound authenticated Supabase client and the existing `platform_owner_save_subscription_rollout_draft` RPC, preserving the owner JWT for the database's independent AAL2 and owner-principal checks;
- revalidates the owner control centre after a successful save.

The owner page now loads active provider-account options and the currently selected cohort only after the owner gate. Selected cohort IDs are returned by the service-role-only read RPC; the application does not expose or query the private cohort table through the Data API. The editor exposes stage, percentage, monitoring window, provider cohort and a reason for the change. A browser confirmation is required before saving.

### Non-activation boundary

Saving edits only the proposed rollout draft and its audit history. Effective enforcement remains compatibility/off. No traffic sampling, provider restriction, subscription entitlement change, activation, monitoring automation or rollback operation is introduced. No provider, plan, price, subscription, payment or feature classification is changed by this sequence.

### Verification still required

CI must pass. Authenticated owner AAL2 save acceptance and a separate non-owner direct-RPC denial test remain outstanding; no live test draft was written and no real provider cohort was selected by this implementation. No merge or deployment was performed. M-Pesa remains reserved and inactive.


### Live read-model extension

Extended the existing `platform_owner_get_subscription_rollout_draft()` read model to return the selected provider-account UUIDs as `cohort_provider_account_ids`. This avoids querying the private cohort table through the Supabase Data API. The function remains SECURITY DEFINER with an empty search path and service-role-only EXECUTE. Live privilege verification returned anon=false, authenticated=false and service_role=true. The initial live snapshot remains compatibility / 0% / 1440 minutes / empty cohort; no rollout draft was saved and no provider was selected.


## Sequence 18: enforcement isolation and rollout safety audit

### Scope

Read-only audit of the live Lilland Salon Supabase project and the current owner-control-plane implementation after Sequence 17. No rollout draft was saved. No provider cohort was selected. No schema, application, subscription, price, payment, entitlement, feature-classification or scheduler mutation was performed in this sequence.

### Live data state

The live database currently reports:

- 0 subscription feature definitions
- 0 subscription plans and 0 price versions
- 0 provider subscriptions
- 0 provider entitlement snapshots
- 0 subscription usage rows and 0 canonical usage-event rows
- 1 rollout draft singleton, 0 selected provider cohort rows and 0 rollout audit events

The rollout singleton remains at the compatibility proposal defaults. There is no commercial catalogue or provider subscription population from which a real paid-feature pilot can be safely selected.

### Enforcement isolation

The current application resolver and feature-policy registry were inspected:

- `isSubscriptionEnforcementEnabled()` is statically typed and implemented as `false`.
- Provider entitlement context is read only after validating the authenticated user and active membership for the requested provider account.
- The resolver reports `enforcementMode: 'compatibility'` and `enforcementEnabled: false`; feature snapshots are marked `enforced: false`.
- The static feature-policy registry is empty. Unknown or unclassified feature keys remain unclassified rather than authorizing a restriction.
- The readiness assessment is non-authorizing by construction: its return type is permanently `ready: false` / `status: 'blocked'`, and it always includes a blocker requiring a separately approved rollout and rollback design.

No application-level feature restriction is currently enabled by this subscription system.

### Database boundary checks

- RLS is enabled on the rollout draft, cohort and event tables and on the canonical usage-event ledger.
- The rollout tables grant no SELECT/INSERT/UPDATE/DELETE privileges to `anon` or `authenticated`.
- `service_role` has SELECT-only access to rollout tables; writes occur through the owner-authorized SECURITY DEFINER save RPC, not direct table grants.
- The rollout read-model RPC remains SECURITY DEFINER with an empty search path and service-role-only EXECUTE.
- The rollout save RPC remains SECURITY DEFINER with an empty search path; EXECUTE is denied to anon and service_role and granted to authenticated, with the function body enforcing the explicit owner principal, active profile and AAL2 requirement.
- The canonical usage-event writer remains service-role-only. No duplicate usage ledger or replacement writer was introduced.

The Supabase advisor continues to report broad pre-existing RLS-without-policy informational findings and SECURITY DEFINER execution warnings. These findings must be reviewed function-by-function: the advisor flags callable SECURITY DEFINER functions, but the presence of EXECUTE permission alone does not establish a bypass when the function body enforces an authorization predicate. The three anon-callable SECURITY DEFINER findings are existing independent-marketplace public profile/availability functions and are outside this subscription rollout audit; they were not changed here.

### Scheduler isolation

The live `pg_cron` catalog contains two active workforce jobs (scheduled shift auto-clockout and approved early-start transition). No subscription enforcement, billing lifecycle, entitlement refresh or rollout sampling job is registered. No job was created, edited or disabled. The `pg_cron` and `pg_net` extensions are present, but their presence alone does not mean subscription automation is active.

### Sequence 18 decision

**Do not implement an enforcement activation switch or traffic sampler yet.** The live commercial catalogue and subscription population are empty, no feature is classified, authenticated owner AAL2 acceptance and non-owner direct-RPC denial acceptance remain outstanding, and there is no separately approved staged rollout/rollback design.

Before any enforcement implementation, the next work must define and test:
1. A concrete feature-to-server-action/API/database-write boundary matrix, including baseline operations that must remain available.
2. Provider cohort selection semantics, including whether pilot percentage is a cap, deterministic sampling rate or descriptive proposal; the current draft percentage is not executable traffic sampling.
3. Monitoring signals, thresholds, alert ownership and observation-window completion criteria.
4. Rollback triggers and an atomic owner-only return-to-compatibility operation, with immutable audit evidence.
5. Authenticated owner AAL2 acceptance, non-owner direct-RPC denial, provider-owner isolation, and booking/workforce/finance/notification/marketplace regression acceptance.
6. An explicit owner approval of the commercial catalogue, provider cohort and rollout/rollback runbook before any enforcement can be activated.

### Outcome

Sequence 18 is an audit and implementation gate, not a rollout activation. Enforcement remains OFF; the effective mode remains compatibility. No database or provider business state changed. No deployment or merge was performed. M-Pesa remains reserved and inactive.


## Sequence 19: provider feature enforcement boundary inventory

### Purpose and limitation

Mapped representative high-value salon API write paths against the current subscription resolver and usage-metering service. This is an implementation-boundary inventory only. It does not classify any capability as paid, baseline or metered; the live feature catalogue is empty, and commercial policy remains an owner decision.

### Boundary inventory

| Business capability | Current server entry point | Existing authorization / mutation boundary | Future subscription integration rule |
|---|---|---|---|
| Appointment creation | `POST /api/v1/salon/appointments` | `guard('appointment:book')`, server-resolved salon/customer context, branch/service validation, idempotency key, then `book_appointment_for_salon_with_age` RPC | Preserve booking as an available baseline path unless the owner explicitly approves a narrower policy. If a paid booking capability is ever defined, enforce before the booking RPC and repeat the entitlement decision at the authoritative database write boundary. |
| Appointment status / cancellation | `PATCH /api/v1/salon/appointments/[id]` | Authenticated session, rate limit, then actor/salon-scoped status RPC validates role and legal transitions | Do not bypass the status RPC. Any approved restriction must preserve customer cancellation rights, staff safety and valid appointment state transitions. |
| Service catalogue writes | `POST /api/v1/salon/manage/services` | `guard('service:manage')`, manager branch scope, active branch validation, service insert and audit record | Candidate commercial boundary only after policy definition. Place checks after tenant/branch authorization and before insert; ensure no direct alternate service-write path bypasses it. |
| Workforce attendance and operations | `POST /api/v1/salon/workforce` | Authenticated session, action-specific role/branch checks, numerous guarded RPCs and selected ledger updates | Do not gate clock-in/out, breaks, attendance corrections, or other safety-critical workforce operations as a side effect of plan expiry. Any paid workforce module needs a precise sub-capability map and fallback policy. |
| Refund workflow | `POST /api/v1/salon/payments/[id]/refund` | Session/role/branch validation; reception and manager approval requests; final refund recorded through `record_salon_payment_refund` | Preserve ledger integrity and approval controls. A subscription gate must not prevent recording/refunding an already accepted customer payment or corrupt historical finance records. |
| Payment reconciliation | `POST /api/v1/salon/payments/[id]/reconcile` | Manager/admin session, branch and payment-state checks, provider status query and audit | Treat payment reconciliation and dispute handling as protected financial operations, not an ordinary paid feature toggle. |
| Usage metering | `recordProviderSubscriptionUsage()` server-only service | Request-bound authentication and active provider membership; validates subscription period; invokes service-role-only idempotent database writer, which repeats critical checks | Metering must be added only at a clearly defined business event. The existing writer records usage but does not itself impose a limit or authorize a feature. Keep event creation atomic/idempotent and never rely on browser counters. |

### Findings

1. The current provider entitlement resolver is observational and hardcodes compatibility/off. It is not wired into these representative business write paths as a restriction.
2. The usage writer is a recording primitive, not an enforcement primitive. It does not decide whether a provider may perform a business operation and must not be treated as a quota gate.
3. Several existing routes use the service-role client after their own server-side session/role/branch checks. Future subscription enforcement must be placed after those existing authorization checks and before mutation, with a database-side check for critical writes; adding a client-only feature flag would be bypassable.
4. Existing appointment, workforce, refund and payment state machines have business invariants that subscription expiry must not override. Subscription state changes must not retroactively invalidate appointments, stop attendance recording or erase financial evidence.
5. This inventory is not yet exhaustive. Before enforcement, the same analysis must cover independent-provider booking and profile writes, customer-facing booking flows, service availability, reports/exports, notifications, media/storage and every database RPC or direct table writer that can reach a proposed paid capability.

### Sequence 19 decision

No runtime feature gates are added. No feature is assigned a commercial classification. The next implementation must first complete the exhaustive route/RPC writer inventory and obtain the owner's baseline/paid/metered decisions. Only then can a per-capability enforcement adapter be implemented with database-level coverage and regression tests.


## Sequence 20: provider and marketplace enforcement surface inventory

### Scope

Completed a repository/API-client inventory for the independent-provider marketplace and its main salon operations surfaces, then cross-checked the live Supabase RPC catalogue, relevant table grants, RLS policies and triggers. This is a mapping exercise only. No code, schema, plan, feature classification, provider record, payment, notification or scheduler state was changed.

### Independent-provider marketplace: write surfaces

| Capability | Client/server entry point | Mutation surface | Enforcement placement requirement |
|---|---|---|---|
| Professional application signup | `POST /api/v1/professionals/signup` | Consent insert; `create_professional_application` RPC | Do not gate legal consent, account/application submission or access to application status. A future paid plan should apply only after provider account activation and owner-approved policy. |
| Provider account and onboarding | `POST /api/v1/professionals/setup` | `create_independent_provider_account`, professional profile/service inserts, application section upserts, submission RPC and publication transition | Separate account bootstrap and required onboarding from optional commercial capabilities. No provider should be locked out of completing required trust/compliance steps because of subscription status. |
| Profile media | `POST /api/v1/professionals/profile-media` | Storage upload, profile path update, cleanup of replaced/failed objects | If media storage is ever metered, enforce quota before upload and reconcile file+row lifecycle; preserve deletion and correction rights. |
| Provider location and service areas | `components/independent-provider-settings.tsx` | `save_independent_provider_location`, `set_independent_provider_location_active`, `save_independent_provider_service_area`, `set_independent_provider_service_area_active` | Candidate policy boundary, but public address/privacy controls and location safety cannot be disabled in a way that misrepresents availability. RPCs must retain provider membership and ownership checks. |
| Availability and time off | Provider settings component | Direct inserts/deletes on `professional_availability_rules`, `professional_availability_exceptions`, `professional_time_off` | Preserve existing availability and accepted bookings. Do not block availability changes, time-off recording or cancellation of pending requests as a side effect of billing expiry. |
| Service delivery modes | Provider settings component | `set_independent_service_delivery_modes` RPC | Any future restriction must be explicit per delivery mode and checked by both provider settings and public booking validation. |
| Independent service catalogue | `POST /api/v1/professionals/setup` plus authenticated direct `independent_services` writes in setup flow | Service creation/update through onboarding flow and RLS-governed direct writes | Paid service-count limits require an atomic DB-side cap at insert/update; UI counters alone are bypassable. |
| Provider bookings and calendar | `components/independent-provider-bookings.tsx`, `/provider/bookings`, `/provider/calendar` | `respond_independent_booking`, `advance_independent_booking`, `respond_independent_booking_reschedule`, `provider_reschedule_independent_booking` | Do not restrict viewing, responding to, completing, cancelling or rescheduling already accepted bookings. Existing state-machine RPCs remain authoritative. |
| Customer marketplace booking | `components/independent-booking.tsx` | `hold_independent_booking_slot`, `confirm_independent_booking_v2`; slot preview RPCs | Do not introduce subscription gating in public discovery or customer checkout that prevents fulfilment of previously accepted obligations. If booking volume is metered, enforce atomically at the provider booking write boundary and handle concurrent holds. |
| Customer booking management | `components/independent-customer-bookings.tsx` | `cancel_independent_booking`, `request_independent_booking_reschedule` | Customer cancellation/reschedule rights and provider response workflow must remain available regardless of provider subscription changes. |
| Portfolio and verification | `components/independent-provider-trust.tsx` | Direct storage uploads and writes to `professional_portfolio_items`, `professional_verifications`, `professional_verification_documents` | Trust, verification, consent and required safety evidence are not optional paid entitlements. Optional portfolio capacity is a possible quota only after explicit owner approval. |
| Reviews and reputation | `components/independent-review-center.tsx`, moderation component | `submit_independent_appointment_review`, `moderate_independent_appointment_review` | Preserve customer review rights, moderation integrity and reputation history. Do not make reviews purchasable or erase them on plan changes. |
| Notification preferences | `components/independent-notification-preferences.tsx` | `save_my_independent_notification_preferences` | Preference management and required transactional notice controls must remain accessible. Paid channel allowances need a separate delivery-provider policy and consent model. |

### Salon provider business surfaces

The existing salon API inventory from Sequence 19 was expanded to cover the remaining operational write groups:

- Booking lifecycle: appointment creation, status transitions, cancellation, reschedule, replacement, reactivation, deposit waiver, waitlist offers, walk-ins, queue transitions and booking invites.
- Payments and finance: cash drawer, expenses, payment collection, balance collection, M-Pesa request/callback, reconciliation, refunds, commission attribution/adjustments/payouts and tips.
- Provider operations: service catalogue, staff/service assignments, media, workforce schedules, attendance, breaks, overtime, time off, missed clock-ins and attendance corrections.
- Customer operations: favorites, loyalty/referral codes, referral claims, rewards/redemptions, tips, reviews, waitlist and follow-ups.
- Platform and integration surfaces: notification preferences/dispatch/retry, Google Calendar connect/sync/disconnect, public check-in/queue tokens and reports.

The route handlers use a mixture of request-bound Supabase clients, explicit role/branch guards and service-role RPCs. A future subscription adapter must be placed after current authentication, role, tenant and branch checks; it must not replace those controls. Financial ledgers, refunds/reconciliation, safety-critical workforce records, accepted bookings and legally required customer rights are protected operations, not generic feature flags.

### Live database cross-check

- The live public RPC catalogue includes the independent booking, provider settings, review and notification-preference RPCs used by the repository. Authenticated execution is granted for member-facing functions; public discovery/profile/slot-preview functions have anon execution where intended. Notification delivery job claiming and the canonical usage-event writer are service-role-only.
- The independent-provider booking and provider settings functions inspected are predominantly SECURITY INVOKER. Several narrowly scoped application/bootstrap and public-profile functions are SECURITY DEFINER; their function bodies and execution grants must be reviewed individually before any policy adapter is introduced.
- RLS is enabled on the inspected provider/profile/service/availability/time-off/portfolio and booking tables.
- Authenticated table-level INSERT/UPDATE/DELETE grants exist on selected provider-owned tables such as `independent_services`, `professional_profiles`, availability rules/exceptions, time off and portfolio items. The live policies constrain these operations through provider-account membership/management or the professional's own profile linkage. Therefore any future DB-level quota must cover both direct table writes and RPC writes; guarding only one API route or RPC is insufficient.
- Provider locations and service areas are readable to provider members but their mutations are exposed through owner-scoped RPCs rather than direct authenticated table writes.
- Appointment and application/event tables inspected do not grant direct authenticated table writes; writes use controlled RPC/service-role paths.
- Relevant triggers enforce professional/profile ownership linkage, publication/verification workflow rules, independent-record consistency, and immutability of moderation/application event records. These guards are existing business invariants and must remain intact.

### Feature boundary classification status

No feature has been classified as baseline, paid or metered. The inventory identifies candidate boundaries but does not make commercial decisions. The platform-owner control centre remains the place where those decisions will be made after the owner reviews the matrix.

### Remaining audit gaps before any enforcement code

1. Inspect every relevant SECURITY DEFINER function body, including its actor derivation, membership checks, row locks and transaction boundaries; grants alone do not prove the function is safe.
2. Trace direct writes from every provider client component, including any routes not currently grouped under the provider workspace, and confirm the corresponding RLS policy for each table.
3. Build a machine-checkable map from each approved feature key to every route, RPC, direct table writer, storage bucket and background worker that can perform that capability.
4. Define database-side atomic quota semantics for each metered capability, including concurrency, idempotency, retries, refunds and reversals.
5. Obtain explicit owner classification decisions and a separately approved baseline/paid/metered policy. Until then, no entitlement is enforced.

### Sequence 20 outcome

The inventory now covers the primary independent-provider marketplace and salon operational write surfaces and has identified an important architectural requirement: provider-owned tables have authenticated direct-write grants protected by RLS, so any future limits must cover both direct table writes and RPC paths. No restriction has been implemented. Enforcement remains OFF and compatibility mode remains effective. No merge or deployment was performed. M-Pesa remains reserved and inactive.

## Sequence 21: SECURITY DEFINER and database writer boundary review

### Scope
Read-only review of live Supabase function definitions, execution grants, schema usage, provider-table RLS policies, provider Storage bucket policies and table triggers. Focus: independent onboarding, public discovery, booking lifecycle, provider settings, reviews, notifications, portfolio/verification and payment integrity. No code, SQL, grants, policies, functions, triggers, storage objects or data were changed.

### SECURITY DEFINER review

| Function group | Database enforcement observed | Subscription-design treatment |
|---|---|---|
| create_independent_provider_account | Derives actor from auth.uid(), requires active profile, creates provider account and owner membership together, and records provider-account event. | Account bootstrap remains baseline; do not apply paid-plan gating. |
| submit_professional_application | Derives actor from auth.uid(), verifies confirmed email, locks application/profile, checks ownership and active owner membership, validates service/delivery/location/availability/verification prerequisites, then updates state and appends event. | Onboarding and compliance readiness remain baseline. Preserve locks and atomic event. |
| review_professional_application | Requires authenticated private.is_platform_admin(), validates decision/note, locks application/profile, updates review/publication state and appends event. | Platform moderation authority is separate from subscription enforcement authority. |
| create_independent_booking_slot_hold | Requires active customer profile, validates idempotency key, takes per-professional advisory transaction lock, verifies published provider/service and computed availability, expires stale holds and creates timed hold. | Any future booking-volume quota must be checked atomically with idempotency/concurrency. |
| confirm_independent_booking_v2 | Derives customer from auth.uid(), locks hold, takes professional advisory lock, handles claimed-hold idempotency, revalidates provider/service/delivery/location/destination and creates appointment/event transactionally. | Do not strand a customer or provider after a valid hold. A future cap must distinguish new confirmation from idempotent replay. |
| cancel/advance/respond/reschedule booking RPCs | Derive actor from auth.uid(), verify customer/provider authority, lock affected rows, enforce legal transitions and append booking events. | Cancellation, fulfilment, provider response and customer rescheduling are protected lifecycle operations; subscription expiry must not disable them. |
| Provider location/service-area/delivery-mode RPCs | Derive authenticated actor, call provider settings authorization helper, validate provider account and field constraints, and scope writes to supplied provider account. | Future checks come after existing authorization and preserve privacy and delivery-mode invariants. |
| Public profile/booking-options/search/reputation functions | Filter to active independent accounts, published/discoverable profiles and active published services. Profile output uses explicit fields; qualifications require is_public, portfolio requires public visibility/approval/consent, and exact addresses follow visibility settings. Public availability previews bound input sizes. | Public discovery is a marketplace baseline surface. Preserve privacy and truthful availability. |
| save_my_independent_notification_preferences | Derives actor from auth.uid(), requires active profile, checks verified phone before enabling SMS/WhatsApp and records consent timestamps. | Preference and consent controls remain baseline. |
| Review submission/moderation RPCs | Authenticated actor-bound review submission and moderation; eligibility and moderation queue are separate from public reputation aggregation. | Preserve customer review rights and historical reputation. |
| Canonical subscription usage writer | record_provider_subscription_usage_event is SECURITY DEFINER with empty search_path and service-role-only EXECUTE; server wrapper checks provider membership/subscription period. | Metering ledger primitive only, not feature authorization or limit enforcement. |

### SECURITY DEFINER grants and schema observations

- Public marketplace wrapper functions with anon EXECUTE are intentional read surfaces: public professional profile, marketplace availability filtering/slot previews, and discovery search/reputation. Definitions filter to active/published/discoverable records and public fields. They need privacy regression tests, not automatic classification as vulnerabilities.
- Customer booking mutations and provider lifecycle RPCs reviewed require authenticated EXECUTE and derive the actor from auth.uid(). Booking functions enforce ownership/provider authority in the database.
- Worker/trigger functions and the canonical usage writer are service-role-only or trigger-only as appropriate.
- The private schema currently has USAGE for anon and authenticated; some private SECURITY DEFINER functions inherit EXECUTE through PostgreSQL's default PUBLIC grant. This does not prove a remotely callable endpoint: PostgREST only exposes configured schemas. The exposed-schema setting was not available through the SQL setting queried in this audit. Before rollout, verify in Supabase Data API settings that private is not exposed; preferably revoke default PUBLIC EXECUTE from private functions and grant only exact required roles in a separately reviewed hardening change. No grants were changed here.
- Some SECURITY DEFINER definitions use non-empty search paths, but inspected business references are schema-qualified. Continue function-by-function review rather than changing search paths indiscriminately.

### Direct-write and Storage boundaries

- Authenticated direct writes exist on selected provider tables: independent services, professional profiles, availability rules/exceptions, time off and portfolio items. RLS binds writes to provider management or the professional's own linked profile; update policies include WITH CHECK.
- Provider locations/service areas are member-readable and mutated through provider-scoped SECURITY DEFINER RPCs.
- Application/event and appointment/payment ledger tables have narrower direct grants; mutations use guarded RPCs/triggers.
- professional-portfolio and professional-verification Storage buckets are private. Portfolio policies bind object paths to provider/profile and actor/provider manager. Verification upload requires a matching verification record in an allowed status and the professional's own profile. Limits: 50 MiB portfolio, 15 MiB verification; explicit MIME allowlists.
- Portfolio upload and record creation are separate client operations with compensating object deletion if row insertion fails. Future quota enforcement must account for partial failures, retries, cleanup and the database record.
- Verification evidence is a trust/compliance workflow, not a paid feature. Portfolio capacity could be metered only after owner approval and must not block evidence submission/correction.

### Trigger and ledger invariants

Live triggers include immutable appointment/payment event records; booking busy-window calculation and release of pending reschedule holds; booking notification outbox enqueue; payment intent/transaction/refund/webhook guards and ledger audit; payment-to-intent status synchronization; settlement guard/audit; provider/profile/service/availability/time-off/portfolio/verification ownership and consistency guards; publication/moderation workflow guards; provider-account membership/location/service-area guards; and subscription plan validation.

Several trigger functions are SECURITY DEFINER. This is not inherently a defect: they execute as part of table writes and preserve integrity. Include them in the writer map. Subscription gating must not prevent payment callbacks, refunds, reversals, settlement reconciliation or ledger repair.

### Machine-checkable boundary map requirements

The implementation map must contain one row per capability and writer, not one row per screen. Each row must record: stable feature_key (currently unclassified); provider audience; capability operation and owner-approved baseline/paid/metered decision; route/server action and HTTP verb; exact RPC name/signature; direct table target/operation; Storage bucket/object operation; worker/trigger/webhook writer; existing auth/tenant/branch/provider membership and row-lock/idempotency controls; authoritative future enforcement point; protected-obligation exception; and test identifiers.

A capability is not mapped until all writer types are accounted for. Cross-check repository references against live pg_proc, pg_policies, grants, information_schema.triggers and Storage policies. A route-only entry is incomplete.

### Findings and next work

1. No immediate authorization defect was confirmed in the reviewed booking/provider RPCs. They derive actors from auth.uid() and enforce customer/provider ownership or active membership, with transactional locks where needed.
2. Private-schema exposure must be confirmed in Dashboard settings. Private-schema USAGE and inherited EXECUTE exist; the SQL setting did not reveal PostgREST's exposed schemas. Treat this as a hardening verification item, not a confirmed public endpoint.
3. Public discovery wrappers require privacy regression coverage for private addresses, unapproved portfolio media and non-public qualifications.
4. Direct-write quota coverage is mandatory. Authenticated RLS-protected writes bypass route-only adapters. Any future metered limit must be atomic at table/RPC boundary.
5. Trigger and financial paths are protected invariants. Do not add subscription checks to audit triggers, accepted-booking transitions, notification consent, payment callbacks, refunds or settlement repair.
6. The map is not yet exhaustive for salon-specific SECURITY DEFINER RPCs and every app server action. Those writers must be inventoried before the first enforcement adapter.

### Sequence 21 outcome

The review confirms subscription design must be additive to actor, tenant, membership, state-machine, consent, privacy, storage and ledger protections. No feature has been classified and no runtime gate has been introduced. Enforcement remains OFF; compatibility remains effective. No live database changes, deployment or merge occurred. M-Pesa remains reserved and inactive.
