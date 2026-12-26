# Lilland Free Plans — Approved v1 Entitlement and Usage Specification

**Status:** Approved v1 product limits — implementation pending  
**Date:** 2026-12-24  
**Repository branch:** `security/platform-capability-remediation`  
**Scope:** Salon provider accounts and Independent/Marketplace provider accounts  
**Database effect:** None. This document does not seed catalogue rows, subscriptions, prices, entitlements or usage records.

**Subscription tier model:** Free is the automatic fallback tier. The three paid tiers are Bronze, Silver and Gold. The complete platform-owner configuration requirements are documented in [SUBSCRIPTION_TIERS_AND_OWNER_UI_SPEC.md](./SUBSCRIPTION_TIERS_AND_OWNER_UI_SPEC.md). Each tier has independently configurable Salon and Independent variants.


## 1. Approved v1 decision

The provider approved the exact v1 numeric limits below on 2026-12-24. The plan codes and entitlement keys remain proposed identifiers, not existing live catalogue records.

The proposal applies a seven-day default paid-plan trial to both provider types. In the owner-controlled catalogue, the platform owner may configure 0–90 trial days for future paid price versions; each accepted trial keeps the duration in its immutable price version. A Free plan itself always has zero trial days and no charge.

## 2. Approved Free plan limits

| Entitlement | **Salon Free** | **Independent Free** |
|---|---:|---:|
| Provider audience | `salon` | `independent` |
| Price | KES 0 | KES 0 |
| Billing/usage cycle | Monthly | Monthly |
| Trial days on Free plan | 0 | 0 |
| Confirmed bookings per monthly cycle | **10** | **5** |
| Branches / service locations | **1 branch** | **1 primary location or service area** |
| Active team seats | **3 total, including the provider owner** | **1 professional/owner seat** |
| Active services | **5** | **10** |
| Public provider profiles | 1 salon profile | 1 professional profile |
| Public portfolio items | Existing salon gallery; no new paid boost | **5** |
| Marketplace placement | Standard listing only, where the salon is eligible | Standard organic listing only |
| Customer/client records | No record-count cap | No record-count cap |
| Historical records | Retained; no subscription-based deletion | Retained; no subscription-based deletion |

A monthly cycle is anchored to the Free subscription's effective timestamp. The boundary is calculated consistently by the server, stored in UTC and displayed in the `Africa/Nairobi` time zone. A cycle ends at the corresponding local time in the next calendar month, clamped to that month's final day where necessary.

### 2.1 Salon Free — included

- One salon/provider profile and one operating branch.
- Public booking page and standard booking availability.
- Service catalogue with up to 5 active services, names, descriptions, prices and durations.
- Basic calendar and appointment management: create, confirm, reschedule, cancel and complete bookings.
- Assignment to the three included active team seats and basic staff availability.
- Customer directory, customer appointment history and ordinary booking notes.
- Basic daily/weekly operational view (appointments and booking status), not advanced analytics.
- In-app notifications. Transactional email may be used when the Lilland email delivery configuration is operational.
- Access to existing invoices, payment records, reports and audit history according to the user's normal role permissions.

### 2.2 Independent Free — included

- One professional profile, subject to the same verification, moderation and safety requirements as every other Marketplace provider.
- One primary service location or service area.
- Up to ten active service listings.
- Standard, non-boosted organic Marketplace discovery and a public booking/profile page once approved.
- Up to five public portfolio items.
- Basic availability calendar and appointment management.
- Client list and the professional's own appointment history.
- Reviews and reputation features under the same authenticity and moderation rules as paid providers.
- In-app notifications. Transactional email may be used when the Lilland email delivery configuration is operational.
- One owner/professional seat; no additional team seats in this tier.

A Free account must not bypass verification, moderation, content integrity, safety, privacy or fraud-prevention controls. Those are platform protections, not paid benefits.

## 3. Booking quota definition

The booking allowance is the most important usage limit and must be applied consistently in every booking channel.

1. A booking consumes one unit when it first reaches the confirmed state for that provider account.
2. The unit is counted whether the booking originated from the provider dashboard, public booking page, Marketplace, receptionist/manual entry, walk-in workflow or an API.
3. A request, abandoned checkout, expired slot hold or unconfirmed booking does not consume a unit.
4. A reschedule or edit of the same appointment does not consume another unit.
5. A confirmed booking continues to count for the cycle even if it is later cancelled or marked as a no-show. This prevents repeated cancel/rebook cycles from bypassing the cap.
6. A booking must be counted once only. Duplicate callbacks, retries, repeated button presses and concurrent confirmation requests must not increment the counter twice.
7. The cap is per provider account, not per staff member, location, app or booking channel.

**At the limit:** no additional appointment may transition to confirmed until the next cycle begins or the provider upgrades. The UI must explain the limit before the final confirmation step and offer the provider a route to upgrade or contact the customer. The provider can still view, edit, reschedule, complete and cancel existing appointments, service already-confirmed appointments, access customer records and manage invoices and payment history. The limit must never cancel, delete or invalidate an already-confirmed appointment.

## 4. Overage handling on downgrade

A provider may have more branches, team members, services or portfolio items than the Free plan allows when the paid trial or subscription ends. The downgrade must not destructively remove those records or unexpectedly disable an operating business.

- Do not delete branches, team accounts, service definitions, profile content, customer records or historical data.
- Do not automatically suspend staff or close branches solely because of a subscription downgrade.
- Existing over-limit resources are grandfathered for continuity. The provider cannot add more resources in that category until the count is below the Free limit or the provider upgrades.
- For portfolio items, retain all stored items; the provider may choose which five remain publicly displayed under Free.
- A grandfathered resource must not be used to create a second provider account, bypass a booking quota or obtain a feature that is independently restricted by the Free plan.
- Do not reduce permissions that are required to manage existing bookings, customer data, refunds, invoices, safety reports or legally required records.

This is a continuity rule, not an entitlement to expand beyond the Free limit.

## 5. Features that must remain available

The following are baseline account and business continuity capabilities, not paid upgrades:

- Sign-in, account recovery and access to the provider's own account.
- Profile and essential business information.
- Viewing and managing existing confirmed appointments.
- Customer/client records and booking history.
- Existing invoices, payments, refunds and financial evidence.
- Existing confirmed appointments and their normal completion, cancellation and rescheduling workflows.
- Data privacy, account security, moderation, verification, anti-fraud controls and audit protections.
- Access to the provider's own records even when the provider is over a Free resource limit.

No plan downgrade may erase existing records or charge a provider.

## 6. Excluded from Free

These are proposed paid-tier differentiators, subject to confirming the feature exists and is supportable in the relevant application.

| Salon provider | Independent provider |
|---|---|
| More than one branch | More than one professional profile or service location |
| More than three active team seats | Additional team seats |
| More than five active services | More than ten active services |
| More than 10 confirmed bookings per cycle | More than five confirmed bookings per cycle |
| Advanced multi-branch analytics and comparisons | Advanced performance and revenue analytics |
| Advanced workforce tools, commissions and payroll workflows | Team scheduling and multi-professional management |
| Automated marketing campaigns and bulk messaging | Automated marketing campaigns and bulk messaging |
| Premium integrations and enhanced reporting | Featured/boosted Marketplace placement and paid promotion |
| SMS/WhatsApp campaign credits | SMS/WhatsApp campaign credits |

Inventory, forecasting, asset management, payroll and other not-yet-released modules are not silently classified as paid or free by this proposal. They need their own feature readiness and commercial classification review before being added to a catalogue.

### Global exclusions and non-decisions

- M-Pesa/Daraja remains disabled (`MPESA_ENABLED=false`). This proposal does not enable it or make it a Free-plan feature.
- The platform's Marketplace commission is separate from subscription price and plan entitlements. No commission rate or collection behavior is defined here.
- SMS and WhatsApp sending are not included as free message credits. In-app notifications remain available; transactional email is conditional on the email delivery service being configured.
- No taxes, payment gateway fees, annual prices or paid-plan prices are set by this proposal.

## 7. Proposed catalogue feature keys

These are proposed keys to make the entitlement design concrete. They do not currently exist as populated feature definitions in the live catalogue.

| Feature key | Type | Classification | Salon Free | Independent Free |
|---|---|---|---:|---:|
| `provider.profile.enabled` | boolean | baseline | true | true |
| `booking.online.enabled` | boolean | baseline | true | true |
| `booking.calendar.basic.enabled` | boolean | baseline | true | true |
| `booking.manage_existing.enabled` | boolean | baseline | true | true |
| `customers.records.enabled` | boolean | baseline | true | true |
| `notifications.in_app.enabled` | boolean | baseline | true | true |
| `notifications.transactional_email.enabled` | boolean | baseline | true* | true* |
| `booking.confirmed.max_per_period` | integer | metered | 10 | 5 |
| `branches.max` | integer | metered | 1 | not applicable |
| `provider.locations.max` | integer | metered | not applicable | 1 |
| `team.seats.max` | integer | metered | 3 | 1 |
| `services.active.max` | integer | metered | 5 | 10 |
| `provider.public_profiles.max` | integer | metered | 1 | 1 |
| `professional.portfolio.items.max` | integer | metered | not applicable | 5 |
| `marketplace.discovery.standard.enabled` | boolean | baseline | where eligible | true |
| `marketplace.discovery.boost.enabled` | boolean | paid | false | false |
| `reports.advanced.enabled` | boolean | paid | false | false |
| `marketing.automation.enabled` | boolean | paid | false | false |
| `notifications.sms.enabled` | boolean | paid | false | false |
| `notifications.whatsapp.enabled` | boolean | paid | false | false |

*Transactional email is conditional on Lilland having a verified, operational email delivery configuration. In-app notices are the dependable baseline until then.

Feature keys with `not applicable` must be omitted from that plan's mapping rather than stored as a false or arbitrary value. The `commercial_classification` values above use the database's allowed vocabulary (`baseline`, `paid`, `metered`, `unclassified`). Every other existing and future feature must be reviewed; unknown or unclassified features must never silently authorize a restriction or bypass.

## 8. Downgrade behavior and trial relationship

After the configured paid trial ends:

- If an explicitly authorized payment is successfully settled, the provider enters the paid plan under the accepted immutable price version.
- If payment was not explicitly authorized, no charge or payment attempt is made; the provider moves automatically to the matching provider-type Free plan.
- If an authorized payment is pending or fails, the transition must follow a separately approved bounded recovery policy. It must not be treated as settled.
- The Free plan has `trial_days = 0`, `amount_minor = 0` and no payment mandate or charge.
- Assigning a provider to Free does not consume a never-used paid trial. A provider that has already used its one paid trial cannot obtain another trial by moving to Free and upgrading later.
- The downgrade is one database transaction: end the previous non-terminal subscription, create/activate the appropriate Free subscription, materialize its complete entitlement snapshot, reset the new Free usage period, and append the relevant audit/lifecycle events. A retry must not create another Free subscription or duplicate entitlements.
- Existing appointments, customers, invoices, payments, refunds and financial evidence are not modified by the downgrade.

## 9. Implementation blockers to resolve before seeding

The approved Free-plan limits are defined, and the trial/Free fallback foundation is prepared on the security branch. The live catalogue remains empty, and quota enforcement is not ready.

1. The live catalogue currently has zero plan rows, zero feature rows, zero price versions, zero subscriptions, zero entitlement snapshots and zero usage rows.
2. `lib/subscriptions/feature-policy.ts` intentionally has an empty static registry; `isSubscriptionEnforcementEnabled()` remains permanently false. Every feature must be classified and accepted before enforcement can be enabled.
3. The current usage recorder is an idempotent accumulator, not a quota gate. It does not verify that the feature is in the provider's entitlement snapshot or atomically reject a booking when the limit would be exceeded. A transactional quota-consumption path is required.
4. Every booking confirmation writer must call the same server/database quota gate. This includes Salon, Marketplace, manual/receptionist, walk-in, RPC and API paths. A UI-only check is insufficient.
5. Seat, branch, service and portfolio limits require their own atomic checks on resource creation/activation. The booking usage counter cannot enforce those limits.
6. The owner price-version pathway is corrected on the security branch: paid Bronze/Silver/Gold versions allow owner-configured trial durations from 0 to 90 days (default seven), while Free versions require KES 0 and zero trial days. The migration is not applied to the live database.
7. The lifecycle design has been reconciled with this approved no-authorization Free fallback: a trial expiry ends the old paid trial and creates the matching Free subscription in one transaction. This new migration is still branch-only.
8. The branch now contains one-time trial claims, provider-authorized trial initiation, entitlement snapshots, an idempotent no-charge trial-to-Free conversion, a one-minute expiry worker and a separate one-minute monthly Free-period rollover worker. The rollover preserves the original activation-day anchor and clamps short months. The pinned fallback plan, price and entitlements remain protected while a trial or active Free subscription uses them. The live database does not yet have these objects or scheduled jobs. The current release has no payment-authorization or charge writer; neither worker attempts a payment.
9. Automatic Free conversion requires the matching published Free plan/version and active feature mappings to exist first. Trial activation is blocked until that fallback is configured. Do not seed these rows until the separate seed operation is authorized.
10. Initial Free assignment to newly registered providers is not yet implemented. The current lifecycle routine handles trial-to-Free conversion only; whether a new provider starts on Free immediately remains a separate onboarding decision.
11. Enforcement must remain disabled until real authenticated-session, cross-provider, concurrency, rollback and Salon/Marketplace regression tests pass and a separate enforcement rollout is approved.

## 10. Implementation boundary

Although the v1 limits are approved, the live catalogue must remain unseeded until the technical blockers above have been resolved and a separate seed operation is authorized:

- Do not create or activate `salon_free` or `independent_free` catalogue rows.
- Do not create zero-price versions or entitlement mappings.
- Do not seed feature classifications or plan limits into Supabase.
- Do not enable quota enforcement or payment writers. The trial-expiry migration is branch-only and has not been applied live.
- Do not initiate recurring charges, enable M-Pesa/Daraja, merge the branch or deploy either application.

This document records the approved v1 product limits. The next implementation sequence is to implement and test the transactional quota gates, then complete initial Free assignment and payment authorization/recovery in separately reviewed phases. Catalogue seeding remains a separate, explicit operation after those gates pass.
