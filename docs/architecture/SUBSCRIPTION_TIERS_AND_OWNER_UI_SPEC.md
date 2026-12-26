# Lilland Subscription Tiers and Platform-Owner UI Specification

**Status:** Three paid tiers confirmed; owner-only catalogue authoring console implemented on the security branch; lifecycle, enforcement and rollout pending  
**Date:** 2026-12-24  
**Applies to:** Lilland Salon and Lilland Marketplace  
**Implementation branch:** `security/platform-capability-remediation`  
**Database effect:** None. This is a design specification only. Do not seed the live catalogue from this document.

## 1. Approved subscription structure

Lilland will have **three paid tiers: Bronze, Silver and Gold**. The existing Free plans remain the no-charge baseline and automatic fallback when an owner-configured paid trial expires without an explicitly authorized and successfully settled payment (seven days is the default).

The structure is therefore:

1. Free — no-charge baseline and post-trial fallback.
2. Bronze — entry paid tier.
3. Silver — intermediate paid tier.
4. Gold — highest paid tier.

Bronze, Silver and Gold are the three paid tiers. Free is not a fourth paid tier.

Each tier is offered separately to:
- Salon provider accounts in Lilland Salon.
- Independent/freelance provider accounts in Lilland Marketplace.

The owner must be able to configure each provider audience independently. For example, Bronze for a Salon may have different booking, branch, team and service limits from Bronze for an Independent provider. The same independent configuration rule applies to Silver and Gold.

**No Bronze, Silver or Gold prices, limits, feature bundles or trial terms are invented in this specification.** They must be entered and approved by the Lilland platform owner through the owner UI.

## 2. Approved Free plan baseline

The exact Free v1 limits remain as recorded in [Lilland Free Plans — Approved v1 Entitlement and Usage Specification](./SUBSCRIPTION_FREE_PLAN_ENTITLEMENTS_PROPOSAL.md).

| Free limit | Salon | Independent |
|---|---:|---:|
| Price | KES 0 | KES 0 |
| Confirmed bookings per monthly cycle | 10 | 5 |
| Branches | 1 | Not applicable |
| Primary location/service area | Salon branch | 1 |
| Active team seats, including owner | 3 | 1 |
| Active services | 5 | 10 |
| Public portfolio items | Existing salon gallery | 5 |
| Customer/client records | Unlimited | Unlimited |
| Historical records | Retained | Retained |
| Free-plan trial days | 0 | 0 |

Existing continuity rules also remain in force: never delete a provider's customers, invoices, payments, refunds, financial evidence or historical bookings because of a plan downgrade. Confirmed appointments remain valid and manageable. Over-limit resources are retained but cannot be expanded until the account is within the Free limit or upgrades.

The seven-day paid trial is the current approved default. Because subscription terms must be owner-adjustable, the owner UI must let the platform owner configure trial duration for future price versions. Existing activated trials keep the trial duration and end timestamp already agreed and recorded. A Free plan is configured at KES 0 with zero trial days unless a later owner-approved policy change explicitly revises that rule.

## 3. Platform-owner authority — one source of truth

**The Lilland platform owner must control all subscription catalogue and commercial settings through the platform-owner UI.**

This includes all of the following:

- Creating, editing, duplicating, activating, deactivating and retiring plans.
- Choosing the tier: Free, Bronze, Silver or Gold.
- Choosing the audience: Salon or Independent.
- Setting plan names, public descriptions, ordering and display labels.
- Setting monthly and annual prices, currency and sales windows.
- Setting trial duration and trial eligibility policy.
- Creating and maintaining feature definitions.
- Classifying features as baseline, paid or metered.
- Assigning features to each plan and configuring their values.
- Setting numeric limits and quotas, including booking, branch/location, team-seat, active-service, profile and portfolio limits.
- Configuring Marketplace visibility and promotion entitlements.
- Configuring plan availability, publication and withdrawal.
- Configuring future downgrade/expiry policy within the approved lifecycle rules.
- Viewing configuration versions, pending changes, published settings and full audit history.

Routine commercial or entitlement changes must not require a code change, a manual SQL update or a direct database-console edit. Database migrations may still be necessary when the underlying product schema needs a new capability, but once supported, the platform owner adjusts its values through the UI.

### 3.1 Authority boundaries

| Actor | Subscription configuration rights |
|---|---|
| Lilland platform owner with MFA | Full create, edit, version, activate and publish authority through the owner UI |
| Catalogue editor | Read-only; may not change plan definitions, prices, trials, features, entitlements, quotas or publication |
| Salon owner/provider administrator | View applicable plans, accept terms, authorize payment and manage their own subscription only |
| Independent provider owner/administrator | View applicable plans, accept terms, authorize payment and manage their own subscription only |
| Customer, stylist or receptionist | No subscription-catalogue or commercial configuration authority |

The current catalogue-editor draft permissions must be reconciled with this stricter owner-only requirement. The owner UI, server actions and database RPCs must all enforce the same authority. Hiding an input is not sufficient.

## 4. Owner UI requirements

The owner experience should be available in a dedicated Subscription Management area within the platform-owner control centre (proposed route: `/platform-owner/subscriptions`).

### 4.1 Subscription dashboard

Show:
- The four plan levels: Free, Bronze, Silver and Gold.
- Separate Salon and Independent columns or tabs.
- Plan status: draft, active, unpublished, published, withdrawn or retired.
- Current published monthly and annual prices where configured.
- Trial days for each applicable offer.
- Count of active subscriptions per plan and provider audience.
- Number of accounts currently trialing, active, expired or on Free.
- Pending drafts and recent owner changes.
- A warning when a plan has missing or unclassified features, missing price versions, or limits that have not passed acceptance tests.

### 4.2 Plan editor

The owner can select a tier and provider audience, then configure:
- Plan code and stable tier identifier.
- Display name, description and benefits.
- Active status and display order.
- Audience (Salon or Independent).
- Feature set and entitlement values.
- Numeric quotas and usage-cycle definitions.
- Included and excluded capabilities.
- Upgrade/downgrade availability and allowed transitions.

The editor must provide separate values for Salon and Independent configurations. It must not assume a shared quota simply because the tier label is the same.

### 4.3 Price and trial editor

The owner can configure for each plan:
- Monthly and annual price.
- Currency (KES for the initial Kenya launch; future currencies only when intentionally enabled).
- Trial duration (owner-configurable from 0 to 90 days for future paid price versions; default seven days. Free is always zero days).
- Trial eligibility and one-time usage rule.
- Sales start and end dates.
- A reason for the change.

A new price or commercial term is a new immutable version. It must not rewrite the terms accepted by an existing subscriber. The UI must display a before/after preview and require an explicit owner confirmation before creating or publishing the version.

### 4.4 Feature and quota editor

The owner can:
- Add and maintain the feature catalogue.
- Define value type and user-facing description.
- Classify a feature as baseline, paid or metered.
- Set the value for each tier and provider audience.
- Set monthly, annual, per-booking or resource-count limit semantics as appropriate.
- Preview the plan comparison shown to providers.
- See where a feature is used before deactivating or retiring it.

Examples of editable limits include monthly confirmed bookings, branch count, service locations, team seats, active services, public profile count, portfolio count, analytics access, marketing capabilities, messaging allowances and Marketplace promotion entitlements.

No limit in Bronze, Silver or Gold is pre-filled here. The owner sets those values in the UI after deciding the commercial offering.

### 4.5 Publication and history

The owner UI must support:
- Saving a draft without exposing it to providers.
- Validating all required fields and compatible feature/limit values.
- Previewing the exact public plan comparison and billing terms.
- Publishing a new immutable version.
- Scheduling a future sales start/end time.
- Withdrawing a version from new sales without changing existing subscribers' agreed terms.
- Viewing a diff between versions and the reason for each change.
- Viewing append-only audit records showing the actor, MFA assurance, timestamp, entity, old/new values, reason, version and correlation ID.

## 5. Versioning and protection of existing subscribers

1. An existing published version is never edited in place to change price, currency, interval, trial duration or entitlement values.
2. Any material commercial or entitlement change creates a new plan version.
3. Existing subscriptions retain the price and entitlement snapshot they accepted unless the provider explicitly accepts a new version or a separately approved lawful migration applies.
4. Withdrawing a plan prevents new purchases but does not cancel existing subscriptions.
5. Changing a Free quota affects future enforcement according to the effective-date policy shown to the owner. The UI must show whether the change is immediate or scheduled and must warn about accounts currently over the new limit.
6. The UI must not permit a change that deletes records, cancels confirmed bookings or invalidates financial evidence.
7. Every successful change and publication is audited in the same transaction as the configuration write.

## 6. Proposed catalogue model

The current database supports plan audience `salon`, `independent` or `both`, and plan versions store price and trial days. It does not yet express the Bronze/Silver/Gold tier identity as a first-class plan field.

The reviewed implementation should add a stable tier identifier, for example:

- `free`
- `bronze`
- `silver`
- `gold`

A plan should be uniquely identifiable by tier and audience. A recommended logical catalogue is:

| Tier | Salon plan | Independent plan |
|---|---|---|
| Free | `salon_free` | `independent_free` |
| Bronze | `salon_bronze` | `independent_bronze` |
| Silver | `salon_silver` | `independent_silver` |
| Gold | `salon_gold` | `independent_gold` |

These are proposed codes only. They are not live records.

The tier identity must be separate from the public display name and stable plan code. The schema should enforce unique tier/audience pairs while preserving immutable price and entitlement versions. The exact schema migration and RPC design must be reviewed before implementation.

## 7. Commercial and lifecycle rules

- The paid tier labels are Bronze, Silver and Gold.
- Free remains the automatic no-charge fallback after the seven-day trial expires when there is no explicit successful payment authorization and settlement.
- A provider can upgrade from Free to Bronze, Silver or Gold through an accepted owner-published offer.
- Provider subscriptions are bound to the correct provider type. A Salon subscription cannot be attached to an Independent account, or vice versa.
- A plan change must show the provider the price, features, quotas, effective date and renewal terms before consent.
- No payment is initiated based solely on trial activation.
- The owner can configure future trial duration and plan commercial terms through the UI, but cannot silently change an active subscriber's accepted terms.
- Marketplace commission is separate from subscription tiers and remains independently governed.
- M-Pesa remains disabled (`MPESA_ENABLED=false`) until separately authorized.

## 8. Implementation status and remaining work

The approved security branch now contains the first owner-exclusive catalogue-authoring sequence.

### Implemented on the branch (not deployed)

- Dedicated `/platform-owner/subscriptions` page protected by the platform-owner MFA gate.
- Plan creation for Free, Bronze, Silver and Gold, with separate Salon and Independent audiences.
- Stable `tier_code` column and uniqueness by tier/audience for new tiered plans.
- Owner-only plan name, description and display-order editing.
- Owner-only feature creation, label/description editing, classification and activation.
- Owner-only feature entitlement assignment, value updates and removal from unpublished price versions (a version already used by any subscription cannot be edited).
- Price-version creation with UI-configurable trial duration (0–90 days) and sales start/end window.
- Free tier price rule: KES 0 and zero trial days. Paid tiers cannot be created with a zero price.
- Owner-only plan activation and price publication/withdrawal, with mandatory reason fields.
- Catalogue audit history displayed in the owner console.
- Old catalogue-editor route redirects to the owner console; the editor component has been removed.
- Legacy catalogue-editor subscription RPC execution is revoked, and direct service-role writes to plan, feature, price-version and entitlement-mapping definitions are blocked by database triggers.
- The `catalogue_editor` capability can no longer be newly granted or used for authorization; the database grant function and capability resolver fail closed. Existing legacy grants remain in the immutable ledger and can still be revoked.
- Direct service-role inserts into the subscription catalogue audit table are blocked; owner RPC transactions append audit events atomically.
- Supabase TypeScript database types updated to match the new tier column and owner RPC signatures.

These changes exist only in `security/platform-capability-remediation`. The migration has not been applied to the live Supabase project, and the new UI has not been deployed.

### Remaining implementation work

1. Add a version comparison/diff and a stronger publication preview before sale.
2. Complete owner-managed lifecycle policy controls for expiry, Free conversion, payment recovery, grace rules, renewal and cancellation while preserving each subscriber's accepted terms.
3. Implement transactional quota gates for confirmed bookings, branches/locations, team seats, active services, profiles and portfolio items.
4. Ensure every Salon and Marketplace booking/resource write path enforces the same entitlement snapshot and usage period.
5. Implement the trial initiation, explicit payment authorization, expiry worker and automatic Free downgrade transaction.
6. Complete authenticated-session, non-owner denial, concurrency, replay, rollback, data-retention and Salon/Marketplace regression acceptance.
7. Keep checkout, recurring charges, M-Pesa, entitlement enforcement, merge and production deployment disabled until each receives its separate approval.

The owner UI currently uses KES for the initial Kenya launch. Additional currencies remain a future product configuration capability, not an enabled payment option in this sequence.

## 9. Explicit no-change boundary

This specification does not authorize:
- Creating or seeding Free, Bronze, Silver or Gold plan rows.
- Creating price versions or feature-entitlement rows.
- Changing live feature classifications or quota values.
- Enabling subscription enforcement, checkout, recurring billing or expiry jobs.
- Enabling M-Pesa.
- Merging the security branch or deploying either application.

All catalogue values remain unset until the owner UI is ready and the platform owner explicitly authorizes the catalogue configuration/seed step.
