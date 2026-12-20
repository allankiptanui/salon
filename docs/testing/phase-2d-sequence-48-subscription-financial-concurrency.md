# Phase 2D Sequence 48 — subscription invoice and catalogue concurrency boundaries

**Branch:** `feature/independent-marketplace-booking`  
**Supabase project:** Lilland Salon (`tqcrorcnawcdlvscztfr`)

## Scope reviewed

Read-only review of subscription invoice, invoice-line, payment and provider-subscription triggers; plan-version feature mutation; relevant immutability guards; and the live pg_cron schedule.

## Findings

1. `subscription_invoice_line_draft_guard` read the parent invoice status without locking the invoice row. A concurrent invoice transition from draft to open could race the line insertion check.
2. `subscription_payment_invoice_guard` read the parent invoice status/currency without locking the invoice row. A concurrent invoice transition away from open could race payment insertion/update.
3. `subscription_validate_provider_plan` validated active provider, active plan, sales-enabled version, sales window and audience but did not lock those parent rows. Concurrent plan deactivation or price withdrawal could race subscription creation.
4. `admin_set_subscription_plan_version_feature` checked that a version was unpublished without locking the version row. Concurrent owner publication could race draft feature assignment.
5. Existing plan identity/pricing immutability triggers and append-only subscription event triggers remain in place. The invoice/payment guards derive currency from their parent records rather than trusting client-supplied currency.

These are concurrency-integrity gaps in future billing activation paths. The live project currently has no subscription plans, plan versions, provider subscriptions, invoices or subscription payments, so no current commercial records were at risk.

## Remediation applied

Applied migration `subscription_financial_writer_parent_lock_v1` (version `20261220121116`).

- Invoice-line guard now locks the matching parent invoice `FOR UPDATE` before requiring `draft`.
- Payment guard now locks the matching parent invoice `FOR UPDATE` before requiring `open` and deriving currency.
- Provider-subscription validation now locks the provider account, plan version and plan `FOR SHARE` while validating status, sales window, audience and pricing.
- Draft feature assignment now locks the plan-version row `FOR UPDATE` before checking `sales_enabled`, serializing it with the owner publication RPC's existing row lock.
- Existing function security-definer settings, empty/controlled search paths, authority predicates, trigger events and function grants were retained.

Added `tests/subscription-financial-writer-locks.test.ts` to assert parent-row locks, sales-window predicates, feature publication serialization and the existing platform-admin authority check.

## Scheduled jobs and trigger boundary

Live `pg_cron` contains only the two existing workforce jobs:
- scheduled-shift auto-clockout
- approved early-start transition

No subscription billing, invoice, enforcement, rollout sampling, booking reminder or notification dispatch cron job is active. The appointment and workforce triggers inspected preserve booking-hold, readiness, queue, commission, loyalty, attendance and audit invariants. No trigger or cron schedule was activated or removed.

## Verification limits

- Migration history confirms version `20261220121116`.
- Catalog verification confirms the invoice guards contain `FOR UPDATE`, subscription creation contains `FOR SHARE OF pa, pv, sp`, and draft feature assignment locks its plan-version row. Existing function grants and security-definer settings are preserved.
- The project currently has zero subscription plans, plan versions, provider subscriptions, invoices and subscription payments.
- Source-contract regression tests were added. CI run #3501 passed dependency audit, type check, lint, unit tests, production build and anonymous/mock browser acceptance.
- Concurrent invoice/payment/publication race tests were not run against live data because the project has no isolated test database or disposable commercial test identities.

## Boundaries retained

No subscription, invoice, payment, provider or customer records were created or modified. No pricing or publication was changed. No enforcement, M-Pesa, notification delivery, cron activation, deployment, merge or branch creation occurred.

**Result:** The four identified subscription parent-row race windows are closed at the database writer boundary. CI and catalog verification remain pending.
