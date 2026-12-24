# Provider Subscription Lifecycle — Design and Acceptance Specification

**Status:** Design baseline only; no lifecycle migration or billing activation authorized  
**Reviewed branch:** `security/platform-capability-remediation`  
**Reviewed branch head:** `4d7fa99732165fb36cbfff139d7eaa59377219fc`  
**Date:** 2026-12-24  
**Scope:** Shared subscription lifecycle for Salon and Marketplace provider accounts

## 1. Decisions and authority boundaries

### 1.1 Who sets subscription prices

For this document, **Owner** means the Lilland platform owner represented by `private.platform_owner_principal` / `public.is_platform_owner(...)`. It does not mean an ordinary salon owner, freelance-provider owner, catalogue editor, or provider-account administrator.

The Lilland platform owner is the only actor permitted to set or change the amounts that can be charged for a subscription. The platform owner also controls the published currency, billing interval, trial duration, sales window, activation and publication of a price version.

A salon or independent-provider account owner (or another provider billing administrator allowed by the provider-account policy) may:
- view the published catalogue applicable to that provider type;
- choose a published plan and billing interval;
- review the exact amount, currency, trial end and renewal terms;
- start an eligible trial or subscribe;
- provide or withdraw explicit payment authorization; and
- view that provider account's own subscription, invoices, payments and events.

A provider owner or administrator must never be able to edit the subscription amount, currency, interval, trial duration, or other platform catalogue pricing fields. Those values are not provider-entered checkout fields.

A catalogue editor may prepare plan descriptions, feature definitions and draft entitlement mappings within the existing capability boundary. A catalogue editor must not create or change a payable price version. A draft price may be proposed to the platform owner outside the charging path, but it is not a price until the platform owner creates and publishes the authoritative version.

### 1.2 Seven-day trial

- Both salon provider accounts and independent/freelance provider accounts are in scope.
- The first eligible subscription for a provider account receives **one seven-day trial**.
- The trial lasts exactly seven 24-hour periods (168 hours), calculated from the server-side trial activation timestamp in UTC.
- Account registration, provider onboarding, browsing the catalogue, or creating a draft plan does not start the trial.
- The trial starts only when an authorized provider billing actor confirms the selected published plan and the server successfully creates the subscription.
- The trial receives the entitlement snapshot of the selected published plan for the trial period.
- No subscription charge is created or collected during the trial.
- A plan change, retry, cancellation/recreation, or second subscription attempt must not reset or extend the account's consumed trial.
- Eligibility must be claimed atomically per `provider_account_id`; concurrent requests must not create two trials.
- A new provider account must not silently inherit a trial. Its eligibility must be evaluated and recorded independently. Any exception or repeat-trial grant requires a separately authorized and audited platform-owner decision.
- Trial duration is a platform pricing/configuration decision, not a value supplied by a provider or catalogue editor. The provider-facing offer must display the seven-day period and exact end date before activation.

### 1.3 Payment authorization

A trial does not constitute permission to charge after it ends. There must be no automatic charge unless the provider's authorized billing actor has explicitly approved the payment method/mandate and recurring terms.

The consent record must bind together:
- provider account and authorized user;
- selected plan and immutable price-version identifier;
- amount in minor currency units and currency code;
- monthly or annual billing interval;
- trial start and end;
- amount and date of the first possible charge;
- renewal frequency and cancellation terms;
- payment method/mandate reference (where supported);
- consent timestamp, channel and terms/policy version.

The user must be shown the exact price and renewal terms before consent. Consent to start a free trial alone must not be treated as recurring payment authorization.

If no valid recurring authorization exists at trial expiry, the system must not attempt a charge. The subscription must transition to an expired/non-paid state and await a fresh explicit subscription/payment action. The exact post-expiry access policy and any grace period remain release decisions; they must not be inferred from a status column.

## 2. Existing implementation verified

The current repository/live-schema review established the following:

- The database has `subscription_plans`, `subscription_plan_versions`, `subscription_features`, `subscription_plan_version_features`, `provider_subscriptions`, `provider_subscription_entitlements`, `subscription_invoices`, `subscription_invoice_lines`, `subscription_payments`, `subscription_payment_events`, `subscription_events` and usage tables.
- `subscription_plan_versions` already stores `billing_interval`, `currency_code`, `amount_minor` and `trial_days`. The current database constraint permits trial values from 0 through 90.
- `provider_subscriptions` has `trial_ends_at` and subscription status fields including `pending`, `trialing`, `active`, `past_due`, `grace_period`, `incomplete`, `cancelled` and `expired`.
- A trigger copies the selected published price version's billing interval, currency and amount to a new provider subscription and checks provider audience compatibility.
- The price-version trigger prevents edits to the version's amount, currency, interval and trial-days fields after creation. This makes price versions immutable, but it does not by itself prove that the creator was authorized to choose the amount.
- The current `admin_create_subscription_plan_version` RPC is available to the `catalogue_editor` capability. The Subscription Catalogue Editor UI also exposes the price and trial-days inputs to that workflow. This conflicts with the new Owner-only price-setting decision and must be corrected before a price can be offered for sale.
- The platform owner with MFA can activate a plan/feature and publish a price version. Publication authority is already separate from catalogue editing.
- The billing page is currently read-only. There are no verified subscription writers that create provider subscriptions, materialize entitlement snapshots, issue subscription invoices or settle subscription payments.
- Subscription enforcement remains in compatibility mode and is disabled. No plans, features, price versions, provider subscriptions, invoices or payments are seeded in the live project.
- M-Pesa remains disabled. The current migration/schema foundation is not proof that checkout, Daraja initiation, callback validation, settlement or renewal charging is implemented.

This specification does not change any of those live states.

## 3. Required catalogue and pricing design

### 3.1 Separate editorial and pricing authority

Keep catalogue editing and platform pricing as separate capabilities:

| Operation | Catalogue editor | Lilland platform owner with MFA | Provider billing owner/admin |
|---|---:|---:|---:|
| Draft plan name, code and description | Yes | Yes | No |
| Draft feature definitions and entitlement mapping | Yes, subject to draft rules | Yes | No |
| Set amount or currency | No | Yes | No |
| Set billing interval for a price version | No | Yes | No |
| Set the seven-day trial configuration | No | Yes | No |
| Activate/deactivate plan or feature | No | Yes | No |
| Publish/withdraw a price version | No | Yes | No |
| Select a published plan for own provider account | No | No | Yes |
| Change the price at checkout | No | No | No |

The database must enforce this table. Hiding inputs in React is not an authorization control.

### 3.2 Owner-only price-version creation

Before subscription checkout is implemented:

1. Replace or harden the current catalogue-editor price-version creation path so only the authenticated Lilland platform owner with `aal2` can create a price version.
2. Revoke the catalogue-editor route's ability to set `amount_minor`, `currency_code`, `billing_interval` and `trial_days`. Do not rely on UI visibility.
3. Use an owner-only SECURITY DEFINER RPC with an empty/fixed search path, explicit actor derivation from `auth.uid()`, `aal2` validation, `public.is_platform_owner(actor)`, strict input validation, row/advisory locking for version numbering, and an atomic catalogue audit event.
4. Revoke execution from `public`, `anon` and `service_role` unless a separately justified server-only path is designed. Authenticated execution must still pass the owner/MFA check.
5. Keep direct table writes denied to browser roles. Add/retain trigger-level protections so a direct authenticated or service-role update cannot change an existing version's monetary terms or publish it around the owner RPC.
6. Make every published price version immutable. A price change creates a new version with a new effective sales window; it never edits the amount on an existing version.
7. Existing subscriptions and invoices retain their original agreed amount/currency/version. A future price change must not silently reprice existing subscribers; any migration to a new version requires explicit customer acceptance and a recorded effective date.
8. Record old and new values, actor, reason and version identifier in the append-only catalogue/security audit stream.

For the initial Kenya launch, price entry should be in KES, displayed to the owner as a decimal amount and stored as integer minor units (for example, KES 1,250.00 is stored as 125000). Do not use floating-point arithmetic for charge amounts. Multi-currency can be introduced later through platform-owner-created versions.

### 3.3 Publication gate

The platform owner may publish only when:
- plan audience is `salon`, `independent` or `both` and matches the intended provider account type;
- plan and all mapped features are active;
- amount/currency/interval are valid;
- the trial configuration is exactly seven days for this provider-trial offer;
- sales start/end dates are valid;
- all user-facing feature descriptions and commercial terms are available;
- the price version is complete and immutable; and
- the audit event is written atomically with publication.

A catalogue editor must not make a draft price live by changing a column, calling a direct RPC, using a service-role credential from the browser, or editing an already published version.

## 4. Subscription lifecycle

### 4.1 Initiation and trial

1. An authenticated provider billing owner/admin selects a published plan applicable to the provider account type.
2. The server re-reads the published price version; it does not trust client-supplied price, currency, trial-days or feature values.
3. The server validates that the provider account is active, the acting user has an active billing-management membership, and neither actor nor provider account is suspended/deleted.
4. The server checks trial eligibility and claims it atomically for the provider account.
5. In one database transaction, it creates the subscription in `trialing`, snapshots the selected plan/version, amount/currency/interval and trial dates, materializes the entitlement snapshot, and appends the lifecycle/audit event.
6. A unique constraint or durable one-time trial-claim record prevents concurrent or later trial reuse.
7. An idempotency key makes repeated client requests return the original result instead of creating another subscription, trial or invoice.
8. The response and UI show the trial start, trial end, included entitlements, and whether a future paid renewal has been explicitly authorized.

### 4.2 Trial expiry and payment conversion

At the exact trial end timestamp, a server-side worker/cron or durable scheduled job processes the subscription idempotently:

- **No valid recurring-payment authorization:** do not call a gateway and do not create a charge. Transition to the designated expired/non-paid state and notify the provider owner.
- **Valid recurring-payment authorization:** attempt only the exact owner-published amount/currency/interval bound to the accepted price version and consent record. On confirmed settlement, transition to `active` and create the invoice/payment/event records atomically with the verified settlement state.
- **Payment pending or failed:** do not mark the subscription paid. Use a separately approved retry/grace policy, with bounded attempts and explicit end times. Do not invent an unlimited grace period or retry schedule.

Notifications should be scheduled for 72 hours before trial expiry, 24 hours before expiry, and at expiry. They must be idempotent and must not imply that a charge will happen unless a valid payment authorization exists.

### 4.3 Paid renewals, cancellation and recovery

- Renewals use the immutable price/terms snapshot accepted by the provider. A different amount or plan version requires explicit acceptance before it is charged.
- Each billing period has one invoice and one logical settlement outcome. Use a unique idempotency key tied to provider account, subscription, period and payment attempt.
- Failed, pending, reversed, refunded and successful payment states must be distinct and append-only payment events must preserve their order.
- A duplicate or replayed gateway callback must not create another payment, invoice settlement or subscription transition.
- Callback amount, currency, provider account, invoice, subscription and external transaction reference must all match the expected payment before settlement.
- Cancellation must distinguish immediate cancellation from end-of-period cancellation and preserve the financial/audit history. The exact cancellation UX and refund/proration policy remain open decisions.
- A successful retry may recover `past_due` only for the matching subscription and period. An older callback must not regress a newer state.

### 4.4 Entitlement materialization and enforcement

- Build a subscription entitlement snapshot from the exact published plan version selected by the provider.
- Snapshot creation must be atomic with subscription initiation; partial subscriptions without entitlement snapshots are invalid.
- Usage metering must verify the feature exists in the subscription's effective entitlement snapshot and that its value/limit is well-typed before recording or enforcing usage.
- Trialing and active subscriptions receive the selected plan entitlements; expired/cancelled/past-due behavior must follow a separately reviewed policy matrix.
- Compatibility-mode observation must remain non-blocking until all release gates pass and a separate enforcement rollout is approved.
- Subscription expiry must not delete provider data, customer records, appointment history, invoices or financial evidence.

## 5. Target state transition matrix

This is the intended business model, not a claim that all transitions currently exist.

| Current state | Event/condition | Next state | Required guard |
|---|---|---|---|
| none | First eligible subscription accepted | `trialing` | Active provider, billing authority, published version, atomic one-time trial claim |
| `trialing` | Trial ends; no recurring authorization | `expired` | No payment attempt; expiry job idempotent |
| `trialing` | Trial ends; authorized payment settles | `active` | Exact consent and price snapshot; verified settlement |
| `trialing` | Authorized payment is pending/failed | `incomplete` or `past_due` | Explicit payment-state policy; never mark paid |
| `active` | Period renewal settles | `active` | One invoice/settlement per period; same accepted price |
| `active` | Renewal payment fails | `past_due` | Failed attempt recorded; bounded recovery policy |
| `past_due` | Matching payment settles within allowed recovery | `active` | Idempotent settlement and current period match |
| `active` | Cancellation effective immediately | `cancelled` | Authorized actor, cancellation event, financial history retained |
| `active` | End-of-period cancellation requested | `active` until period end, then `cancelled` | Recorded `cancel_at_period_end` intent and scheduled transition |
| any non-terminal | Provider account/user globally suspended | Restricted per suspension policy | Suspension guard takes precedence; no new checkout or charge initiation |

The exact use of `incomplete`, `grace_period`, retry timing, cancellation effective dates and post-expiry feature access must be fixed in the implementation migration and acceptance tests before enforcement is enabled.

## 6. Data and transaction invariants

1. **One active subscription policy:** define and enforce whether one provider account may have more than one non-terminal subscription. Default recommendation: at most one active/trialing/past-due subscription per provider account, protected by a database constraint and row lock.
2. **One trial:** a provider account can consume the seven-day trial once. Enforce in PostgreSQL, not only in application code.
3. **Server-derived price:** client payloads never determine an amount, currency, interval, trial length or entitlement value.
4. **Immutable agreement:** snapshot the price version, amount, currency, interval, trial timestamps and consent reference on subscription creation.
5. **Atomicity:** subscription, entitlement snapshot, initial event, invoice creation (when applicable), and corresponding audit records either commit together or roll back together.
6. **Idempotency:** initiation, trial claim, scheduled expiry, invoices, payment attempts, callbacks, renewals, cancellation and refunds all have explicit idempotency rules.
7. **Provider boundary:** every read/write is scoped to the authenticated provider account; a user who has both Salon and Marketplace contexts must not cross-read or cross-write another account's billing records.
8. **Actor boundary:** ordinary salon/provider owners cannot set platform prices; catalogue editors cannot set prices; non-owner and owner-without-`aal2` calls are denied.
9. **Suspension boundary:** suspended/deleted users or provider accounts cannot start or renew subscriptions. Restoration must not silently replay missed charges.
10. **Audit integrity:** successful commercial actions write append-only actor, entity, reason, before/after and correlation/idempotency data; failed actions leave no partial commercial or audit rows.
11. **No hidden charge:** a charge cannot exceed or differ from the accepted amount/currency/period. Any new price requires new consent.
12. **No premature enforcement:** empty/unclassified catalogue or failed readiness checks cannot activate entitlement enforcement.

## 7. Acceptance plan

All behavioral tests must use deterministic synthetic actors and provider accounts in a disposable test database, with rollback/cleanup. Do not create test subscriptions, invoices, payments or trials in the live project merely to prove these cases.

### A. Owner-controlled prices

- Platform owner with `aal2` can create a draft price version and publish it after all publication checks pass.
- Platform owner without `aal2` is denied.
- Catalogue editor is denied when attempting to create a price version or set/change amount, currency, billing interval or trial duration.
- Ordinary salon owner, independent-provider owner/admin and customer are denied all platform-price write paths.
- Anonymous and service-role direct RPC/table paths cannot bypass the owner guard.
- A provider checkout actor cannot submit a modified amount/currency/interval/trial value and have it accepted.
- Negative amounts, unsupported currencies, invalid intervals, invalid sales windows and malformed trial settings are rejected.
- Concurrent owner version creation produces unique sequential version numbers without races.
- A published version cannot be edited or deleted through table writes, RPCs or service-role application paths.
- A new version changes only future selections; an existing subscription and its next renewal retain the accepted snapshot until the provider explicitly accepts a new version.
- Owner changes produce append-only audit records with actor and reason.

### B. Seven-day trial

- Salon and independent provider accounts each receive the same seven-day trial on their first eligible subscription.
- Trial does not start on signup, provider onboarding, plan view or catalogue selection without final confirmation.
- Trial starts server-side and ends exactly 168 hours later.
- Trial entitlements match the selected published plan version.
- There are no trial-period invoices marked payable and no payment initiation during the seven-day interval.
- No recurring authorization means no charge at expiry; state becomes expired/non-paid.
- Explicit authorization binds the exact future amount, currency, plan, interval and first charge date.
- Retried requests and concurrent start requests produce one subscription and one trial claim.
- Plan change, cancellation/recreation, repeated clicks and re-authentication cannot reset the trial.
- A second provider account does not silently acquire a repeat trial; eligibility/exception handling is logged.
- Scheduled expiry and reminder jobs can run repeatedly without duplicate events or charges.

### C. Subscription, invoices and payments

- Provider billing owner/admin can only initiate a subscription for an account they actively manage.
- Suspended/deleted users and providers are denied initiation and renewal.
- Subscription creation and entitlement snapshot are atomic.
- One provider account cannot obtain two concurrent non-terminal subscriptions under the chosen policy.
- Invoice and line-item totals match the immutable subscription price snapshot.
- Duplicate payment attempts, callback replay, amount/currency mismatch, wrong invoice, wrong provider, stale period and invalid gateway reference are rejected or safely deduplicated.
- Payment settlement and subscription state update are atomic.
- Refund/reversal is represented as a new immutable event and does not rewrite the original payment history.
- A late callback cannot move a newer subscription/payment state backwards.
- Cancellation, recovery, grace and retry behavior match the approved policy matrix.

### D. Authorization, RLS and regression

- Salon owner/admin sees only subscriptions and finance records for their own Salon provider account.
- Independent provider owner/admin sees only their own independent provider account records.
- Cross-provider access is denied even for a user with multiple provider/customer contexts.
- Catalogue editor rights do not imply provider billing access or platform price-setting authority.
- Platform owner audit access is explicit and does not use broad provider-account membership checks.
- Customer, stylist, receptionist and ordinary manager cannot read or modify billing records outside documented permission.
- Booking, Marketplace discovery/booking, workforce, cash management, customer access, notifications and M-Pesa-disabled behavior regressions pass.
- The seven-day trial and billing jobs do not send messages to another provider account or expose private billing data.

### E. Release and rollout gates

- CI: typecheck, lint, unit tests, production build and browser acceptance all pass.
- Disposable PostgreSQL acceptance: schema constraints, RLS, grants, SECURITY DEFINER actor checks, idempotency and transaction rollback pass.
- Authenticated integration tests use real test Auth sessions rather than only simulated JWT claims.
- A backup/restore and rollback procedure is documented and exercised before production billing writers are introduced.
- Initial catalogue and pricing values are entered and approved by the platform owner; do not invent or seed prices in this design phase.
- Payment gateway behavior remains disabled until a separate payment execution review is passed. `MPESA_ENABLED=false` remains in force.
- Subscription entitlement enforcement remains disabled until its separate rollout and rollback approval is recorded.
- No merge, production deployment, M-Pesa activation or live subscription seed is included in this acceptance specification.

## 8. Explicit decisions still required before the lifecycle migration

The following items are intentionally left open rather than guessed:

1. Post-trial and post-renewal-failure access policy: which features are downgraded, what customer-facing bookings remain possible, and how long any grace period lasts.
2. Whether renewals are automatic only under an explicit reusable payment mandate, or require a fresh approval for every billing period.
3. Payment retry schedule, maximum attempts, grace duration and notification cadence after a failed paid renewal.
4. Cancellation timing (immediate vs period-end), refund eligibility and proration rules.
5. Treatment of taxes, gateway fees and whether displayed plan prices are tax-inclusive.
6. Trial eligibility across multiple provider accounts controlled by the same beneficial owner, including any owner-approved exception process.
7. Whether annual plans also receive the same seven-day trial and whether any published plan may opt out. The current design baseline assumes the seven-day trial applies to both monthly and annual provider plans.

No migration, subscription writer, trial job, payment operation, plan seed or enforcement change should be implemented until these decisions are resolved and a separate implementation review is completed.

## 9. Immediate implementation gaps identified

The next implementation work, after this design is approved, should be split into separately reviewable changes:

1. **Pricing authority correction:** move price-version creation and all amount/currency/interval/trial fields behind a platform-owner+`aal2` RPC; remove those controls from the catalogue-editor UI; add negative database authorization tests.
2. **Trial/lifecycle foundation:** introduce atomic provider subscription initiation, the one-time trial claim, immutable subscription/entitlement snapshots and lifecycle events.
3. **Billing ledger:** implement invoice/payment writers with idempotency, reconciliation, reversal and callback integrity.
4. **Payment authorization and gateway adapter:** store explicit consent/mandate evidence and implement a provider-neutral charge interface; keep the Daraja adapter disabled until separately approved.
5. **Expiry/renewal jobs:** idempotent trial expiry, reminders, authorized renewals and bounded recovery.
6. **Enforcement readiness:** classify all features, complete real-session boundary tests, define rollback and only then seek a separate rollout approval.

**Current outcome:** the lifecycle and pricing rules are documented. No source application code, migration, live database row, payment, trial, subscription, or deployment was changed by this specification.
