# Provider Subscription Lifecycle — Design and Acceptance Specification

**Status:** Owner-only catalogue, owner-configurable paid trial activation (default seven days) and no-authorization Free fallback are implemented on the security branch; no lifecycle migration has been applied to the live database. Payment authorization, paid billing, renewals and entitlement enforcement remain disabled  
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

### 1.2 Owner-configurable paid trial duration

- Both salon provider accounts and independent/freelance provider accounts are in scope.
- The first eligible subscription for a provider account receives **one trial per provider account**, using the duration stored in the selected immutable paid price version. The default configured value is seven days.
- The trial lasts the exact number of 24-hour periods configured by the platform owner (1–90 days for paid offers), calculated from the server-side activation timestamp in UTC. The owner UI defaults new paid price versions to seven days; Free plans always have zero trial days.
- Account registration, provider onboarding, browsing the catalogue, or creating a draft plan does not start the trial.
- The trial starts only when an authorized provider billing actor confirms the selected published plan and the server successfully creates the subscription.
- The trial receives the entitlement snapshot of the selected published plan for the trial period.
- No subscription charge is created or collected during the trial.
- A plan change, retry, cancellation/recreation, or second subscription attempt must not reset or extend the account's consumed trial.
- Eligibility must be claimed atomically per `provider_account_id`; concurrent requests must not create two trials.
- A new provider account must not silently inherit a trial. Its eligibility must be evaluated and recorded independently. Any exception or repeat-trial grant requires a separately authorized and audited platform-owner decision.
- Trial duration is a platform-owner configuration decision, not a value supplied by a provider. The provider-facing offer displays the selected version's exact duration and end date before activation. Changing a future price version does not alter an already accepted trial.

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

The current repository and live-schema review established the following baseline:

- The live database contains `subscription_plans`, `subscription_plan_versions`, `subscription_features`, `subscription_plan_version_features`, `provider_subscriptions`, `provider_subscription_entitlements`, `subscription_invoices`, `subscription_invoice_lines`, `subscription_payments`, `subscription_payment_events`, `subscription_events` and usage tables.
- The live `provider_subscriptions` table has the states `pending`, `trialing`, `active`, `past_due`, `grace_period`, `incomplete`, `cancelled` and `expired`. It snapshots the selected plan version's amount, currency and billing interval through a database trigger.
- The live schema has no provider trial-claim table, no recurring-payment authorization/mandate table and no lifecycle writer for provider subscription creation, entitlement materialization, trial expiry or Free conversion.
- The current live billing page is read-only. There is no live recurring subscription charge or renewal writer. M-Pesa remains disabled.
- The live catalogue remains empty. No plans, features, prices, subscriptions, invoices, payments, entitlement snapshots or usage rows have been seeded.
- On `security/platform-capability-remediation`, the platform-owner subscription console now controls plans, features, entitlement mappings, prices, trial terms and publication. `catalogue_editor` is retired and fails closed.
- The branch price migration permits owner-configured paid trial durations from 0 to 90 days (default seven) and requires zero trial days for a zero-price Free tier. KES 0/0 is the only supported Free price configuration in this initial launch path.
- The branch trial migration adds one durable trial claim per provider account, an authenticated provider billing-owner/admin trial-start RPC, an idempotent no-charge trial-to-Free conversion, a batch expiry worker, and a separate monthly Free-period rollover worker; both workers have one-minute `pg_cron` schedules.
- Trial activation is blocked unless a matching published Free plan and zero-price monthly KES version with active entitlement mappings already exist. The expiry worker does not invent or seed that fallback.
- The provider billing page on the branch displays the owner-configured trial offer and calls the authorized trial-start action. It states that no payment is collected and that, in this release, an unpaid trial falls back to Free.
- The branch contains no payment-authorization or recurring-charge path. Therefore the trial expiry implementation in this sequence handles the no-authorization path only. It never attempts a gateway charge and creates no invoice or payment during downgrade.

**Deployment boundary:** these new trial/catalogue migrations and UI changes exist only in the GitHub branch. They have not been applied to the live Supabase project or deployed to either application.
## 3. Required catalogue and pricing design

### 3.1 Separate editorial and pricing authority

Keep catalogue editing and platform pricing as separate capabilities:

| Operation | Catalogue editor | Lilland platform owner with MFA | Provider billing owner/admin |
|---|---:|---:|---:|
| Draft plan name, code and description | Yes | Yes | No |
| Draft feature definitions and entitlement mapping | Yes, subject to draft rules | Yes | No |
| Set amount or currency | No | Yes | No |
| Set billing interval for a price version | No | Yes | No |
| Set the owner-configured trial configuration | No | Yes | No |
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
- the trial duration is copied from the selected immutable price version, with seven days as the owner-console default;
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

The approved Free-plan specification sets the no-authorization outcome: when an owner-configured paid trial ends without an explicitly authorized and successfully settled payment, the provider account moves to its matching Free plan. It does not remain indefinitely on an expired paid subscription.

The branch-only implementation does the following:

- The provider account receives one owner-configured trial claim (default seven days). Duplicate requests with the same idempotency key return the same subscription; another key cannot consume a second trial.
- Trial activation creates the `trialing` subscription, immutable plan/price snapshot, complete entitlement snapshot, trial claim and lifecycle event in one database transaction.
- Trial activation is denied until an active, sales-enabled matching Free plan and its published KES 0 monthly price version (`trial_days = 0`) with active entitlement mappings are available.
- A `pg_cron` worker is configured in the branch migration to run every minute. It processes due trials using row locking and idempotent lifecycle operations.
- In this release there is no payment-authorization record, reusable mandate, charge adapter or recurring payment writer. Consequently the supported expiry path is the no-authorization path: mark the original trial subscription expired, end its entitlement snapshot, create the matching active Free subscription and its entitlement snapshot, and write lifecycle events in one transaction.
- The downgrade preserves customers, appointments, invoices, payments, branches, team members, service definitions, portfolio content and historical records. It does not cancel confirmed appointments, issue an invoice or create a payment.
- The Free subscription's monthly usage cycle begins at conversion time. A private boundary helper calculates periods in `Africa/Nairobi` and stores timestamps in UTC; a scheduled worker advances expired periods from the original activation-day anchor, clamps shorter months, preserves the original day after the short month, and writes append-only rollover events. For example, a January 31 anchor yields February 28/29 and then March 31.
- If the required Free plan/version is unavailable or the provider account is not active, the worker leaves the trial unchanged and records a warning rather than ending access without a fallback.

**Not implemented:** explicit payment authorization/mandate capture, a gateway settlement path, paid conversion after successful settlement, handling of an authorized-but-pending/failed payment, pre-expiry reminders, and notification delivery. No charge is attempted by this sequence.

Once payment authorization and settlement are implemented, the expiry worker must be extended so an authorized payment is not treated as an unpaid trial. Any pending/failed payment must follow a separately approved bounded recovery policy; it must never be treated as settled.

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

The table distinguishes the currently implemented branch transitions from future payment/cancellation work.

| Current state | Event/condition | Next state | Status and required guard |
|---|---|---|---|
| none, or active Free | Provider billing owner/admin confirms eligible published paid plan | `trialing` | Implemented on branch; active provider, provider billing authority, one-time trial claim, published paid price with an owner-configured positive trial duration and published matching Free fallback |
| `trialing` | Trial reaches end with no recurring authorization | Original subscription `expired`; new matching Free subscription `active` | Implemented on branch; one transaction, no gateway call, no invoice/payment, idempotent Free conversion |
| `trialing` | Explicitly authorized payment is successfully settled | `active` paid subscription | Future work; requires recorded consent, accepted immutable price snapshot and verified payment settlement |
| `trialing` | Authorized payment is pending or fails | `incomplete` or `past_due` | Not implemented; retry schedule and grace period require approval |
| `active` | Paid renewal settles | `active` | Not implemented; one invoice/settlement per billing period and accepted immutable price |
| `active` | Renewal payment fails | `past_due` | Not implemented; bounded recovery policy required |
| `past_due` | Matching payment settles within allowed recovery | `active` | Not implemented; idempotent settlement and current-period match required |
| `active` | Cancellation effective immediately | `cancelled` | Not implemented; authorized actor and financial history retained |
| `active` | End-of-period cancellation requested | `active` until period end, then `cancelled` | Not implemented; recorded intent and scheduled transition required |
| any non-terminal | Provider account/user globally suspended | Restricted per suspension policy | Existing suspension controls take precedence; no new checkout or charge initiation |

The automatic Free conversion applies only to the no-authorization trial-expiry path implemented in this sequence. It is not a substitute for the still-unimplemented payment-pending, failed-renewal, cancellation, refund or paid-renewal state machines.

## 6. Data and transaction invariants

1. **One active subscription policy:** define and enforce whether one provider account may have more than one non-terminal subscription. Default recommendation: at most one active/trialing/past-due subscription per provider account, protected by a database constraint and row lock.
2. **One trial:** a provider account can consume the owner-configured trial once. Enforce in PostgreSQL, not only in application code.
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

### B. Owner-configured paid trial

- Salon and Independent provider accounts each receive one trial on their first eligible subscription. The platform owner sets the duration for future price versions (default seven days), and each trial snapshots that duration.
- Trial does not start on signup, provider onboarding, plan view or catalogue selection without final confirmation.
- Trial starts server-side and ends the duration stored on the accepted price version later.
- Trial entitlements match the selected published plan version.
- There are no trial-period invoices marked payable and no payment initiation during the configured trial interval.
- No recurring authorization means no charge at expiry; state becomes expired/non-paid.
- Explicit authorization binds the exact future amount, currency, plan, interval and first charge date.
- Retried requests and concurrent start requests produce one subscription and one trial claim.
- Plan change, cancellation/recreation, repeated clicks and re-authentication cannot reset the trial.
- A second provider account does not silently acquire a repeat trial; eligibility/exception handling is logged.
- Scheduled trial expiry and Free-period rollover jobs can run repeatedly without duplicate conversions or rollover events. Monthly boundary tests cover January 31 to February 28/29 to March 31.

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
- The trial and billing jobs do not send messages to another provider account or expose private billing data.

### E. Release and rollout gates

- CI: typecheck, lint, unit tests, production build and browser acceptance all pass.
- Disposable PostgreSQL acceptance: schema constraints, RLS, grants, SECURITY DEFINER actor checks, idempotency and transaction rollback pass.
- Authenticated integration tests use real test Auth sessions rather than only simulated JWT claims.
- A backup/restore and rollback procedure is documented and exercised before production billing writers are introduced.
- Initial catalogue and pricing values are entered and approved by the platform owner; do not invent or seed prices in this design phase.
- Payment gateway behavior remains disabled until a separate payment execution review is passed. `MPESA_ENABLED=false` remains in force.
- Subscription entitlement enforcement remains disabled until its separate rollout and rollback approval is recorded.
- No merge, production deployment, M-Pesa activation or live subscription seed is included in this acceptance specification.

## 8. Explicit decisions still required before paid billing and recovery

The no-authorization trial outcome and Free-plan limits are already specified in `SUBSCRIPTION_FREE_PLAN_ENTITLEMENTS_PROPOSAL.md`. The remaining decisions concern payment and cancellation behavior that this sequence deliberately does not enable:

1. Whether recurring renewals use a reusable payment mandate or require fresh approval for every billing period, and the precise scope and wording of that consent.
2. Payment retry schedule, maximum attempts, grace duration, and notification cadence after a paid renewal is pending or fails.
3. Whether a pending/failed first paid conversion remains `incomplete`, enters `past_due`, or receives another explicitly bounded recovery state.
4. Cancellation timing (immediate vs period-end), refund eligibility and proration rules.
5. Treatment of taxes, gateway fees and whether displayed plan prices are tax-inclusive.
6. Trial eligibility across multiple provider accounts controlled by the same beneficial owner, including whether the platform owner may grant an audited exception.
7. Whether a newly registered provider should be assigned to Free immediately or should enter Free only after a paid trial or explicit plan selection. This sequence implements trial-to-Free conversion; it does not automatically assign Free subscriptions to every newly created provider.

No recurring charge, payment retry, recovery grace period, refund/proration rule or gateway adapter is enabled by this specification.

## 9. Immediate implementation gaps identified

The implementation should continue in separately reviewable sequences:

1. **Owner-only catalogue and price authority:** implemented on the security branch. The owner console authors all catalogue content; paid price versions allow owner-configured trial durations from 0 to 90 days (default seven) and Free price versions require zero trial days. The migration is not applied live.
2. **Trial activation, no-authorization Free fallback and Free-period rollover:** implemented on the security branch. Provider billing owners/admins can start one owner-configured trial; one cron worker converts due unpaid trials to the matching published Free plan without charging or issuing an invoice/payment, and a separate worker advances monthly Free usage periods from the original activation anchor. Plan, price and entitlement data remain protected while a Free subscription is active. The migration is not applied live.
3. **Disposable-database behavioral acceptance:** the migration includes rollback-only tests for trial activation, one-time eligibility, idempotent expiry, Free conversion and no-charge invariants. These SQL tests have not yet been executed against a disposable PostgreSQL database; CI currently verifies source/type/unit/browser checks only.
4. **Payment authorization and paid conversion:** not implemented. Add an explicit consent/mandate evidence model, provider-neutral adapter and verified settlement path only after the renewal-authorization policy is approved. Keep Daraja disabled.
5. **Renewals, failed-payment recovery and cancellation:** not implemented. Add bounded retries, grace, cancel-at-period-end, refunds and reversal handling only after the remaining business decisions are approved.
6. **Quota gates:** not implemented. The approved Salon Free/Independent Free limits require transactional confirmed-booking, branch/location, team-seat, service and portfolio gates in every Salon and Marketplace writer. The current usage recorder is not a quota gate.
7. **Initial Free assignment:** not implemented. Decide whether newly created provider accounts start in Free immediately or choose Free through an explicit plan-selection action. Do not infer this from the trial fallback routine.
8. **Enforcement readiness:** compatibility mode remains non-blocking. Complete real authenticated-session, cross-provider, concurrency, rollback and Salon/Marketplace regression acceptance before asking for a separate enforcement rollout approval.

The new trial migration does not seed plans, prices, features or entitlements. The matching Free and paid plan variants must be configured by the platform owner through the owner console before trial activation can succeed.

**Current outcome:** source migrations and application code are prepared on `security/platform-capability-remediation` only. No live Supabase migration, catalogue seed, payment, M-Pesa operation, merge or deployment was performed.
