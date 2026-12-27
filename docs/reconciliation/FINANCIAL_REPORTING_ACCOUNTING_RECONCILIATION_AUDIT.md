# Financial Reporting, Revenue Analytics and Accounting Consistency Audit

**Date:** 2026-12-27  
**Target branch:** `integration/full-reconciliation`  
**Donor reviewed:** `feature/independent-marketplace-booking`  
**Live database:** `lilland-salon` (`tqcrorcnawcdlvscztfr`), read-only catalog inspection  
**Scope:** Reporting routes and page, payment/refund/cash/tip/commission ledgers, independent-provider payment/settlement foundation, period boundaries, currency labels, access controls and source-branch coverage.

## Executive result

The integration branch is missing the donor's custom financial report route, payment export route and financial-report filter component. The donor has a substantial Salon reporting implementation, but its financial totals are not yet safe to treat as a reconciled accounting statement. The largest issue is that a refunded payment is represented by a single row whose status becomes `refunded`; the shared financial report classifies that row as a refund but no longer counts the original successful collection. The report can therefore lose gross receipt evidence and produce a misleading net figure.

The live database already contains the Salon financial tables and the independent-provider payment/refund/settlement event foundation. This is not a reason to replay old migrations. The live catalog inspection found no dedicated public reporting/revenue RPC; the donor builds reports through guarded server-side queries using the service-role client.

## Branch coverage

### Integration branch

The reviewed tree contains:
- `app/api/v1/reports/appointments/route.ts`
- `app/app/[role]/reports/page.tsx`

It does **not** contain the donor's:
- `app/api/v1/reports/financial/route.ts`
- `app/api/v1/reports/payments/route.ts`
- `components/financial-report-filters.tsx`
- `components/report-export-actions.tsx`

### Donor branch

`feature/independent-marketplace-booking` contains the three report routes/page and export components, plus the Salon payment, cash, tip, commission and refund operations reviewed in earlier reconciliation sequences.

The donor's reports page contains Salon operational metrics and payment activity. Its independent-provider payment foundation is not wired into these reports: there is no independent-provider financial reporting route/page in the reviewed tree.

## Findings

### P1 — Refunded payments lose their original collection in the custom financial ledger

In `app/api/v1/reports/financial/route.ts`, payment rows are passed to `classifyPaymentAmounts(status, provider, amount)`. In `lib/salon/finance.ts`, only status `succeeded` contributes to `collection`; status `refunded` contributes the amount to `refund` and contributes zero to collection.

The live `salon_payments` table stores the payment's current status and refund metadata on the same row. Once a previously captured payment is changed to `refunded`, the report no longer has a separate captured-collection event in its collection total. It consequently cannot reliably show gross captured receipts and refunds as separate movements. For a payment captured and refunded in the same reporting window, this can show zero collection and a refund, rather than the two offsetting events.

**Required correction:** report from immutable payment/refund events or reconstruct both capture and refund movements from durable timestamps and references. Do not infer the original capture event solely from the current status. Reconcile this against the payment ledger before publishing totals.

### P1 — Refunds recorded in the selected period can be omitted from the financial ledger

The custom financial route selects `salon_payments` using `created_at` for the selected date range. It does not independently select rows by `refunded_at`. The separate payments CSV route correctly performs a second query for `status = refunded` using `refunded_at`, then merges by payment ID.

A payment created before the selected range and refunded during the selected range is therefore absent from the custom financial ledger's payment dataset and refund total.

**Required correction:** use separate capture and refund event streams/queries with their own event timestamps, then combine by event identity rather than only by payment-row creation date.

### P1 — Financial export and other export audit failures have inconsistent fail-closed behaviour

The custom financial route checks the audit insert and returns an error if it fails. The payments export route logs an audit failure but still returns the CSV. The appointments export route does not check the audit insert result at all.

This creates inconsistent audit guarantees for exports containing payment and customer data. A successful download can occur without a durable audit event on two of the three export routes.

**Required correction:** standardize export audit as fail-closed, with an atomic or otherwise durable audit record before the response is released. Include the effective branch scope, period, filters, row count and export type without putting unnecessary customer data into audit metadata.

### P1 — Marketplace/independent-provider financial records are not included in reporting

The live database has `independent_appointment_payments`, `independent_appointment_refunds`, `independent_provider_settlements` and append-only `independent_appointment_payment_events`. The independent payment foundation records amount in minor units and stores a three-character `currency_code`; settlement snapshots enforce gross = commission + provider net and validate payment scope/status.

The donor reporting tree has no independent-provider payment, refund or settlement report route. The Salon custom financial report only queries Salon-specific tables. The separate Marketplace application would therefore need its own scoped financial reporting and platform-level aggregation contract.

**Required correction:** create distinct provider-account-scoped reports for captured payments, refunds, platform commission and provider settlement. A platform-owner consolidated view must preserve Salon versus independent-provider provenance and must not add gross payments, commission and provider net together as though they were separate revenue.

### P2 — Currency is stored per payment but the Salon financial export labels every amount as KES

The financial export's column names are hard-coded as `gross_kes`, `net_kes`, `collections_kes`, and similar. Its UI says all amounts are KES, while the payment query selects each payment's `currency` and the report does not group or validate currency. The independent ledger explicitly stores `currency_code` and integer minor units.

This is acceptable only while all Salon transactions are guaranteed to be KES. It becomes misleading as soon as another currency is accepted or imported.

**Required correction:** enforce the current KES-only invariant at the write boundary and report boundary, or group by currency and use currency-neutral column names. Never sum unlike currencies without an explicit, dated FX conversion policy.

### P2 — The management dashboard mixes accounting bases and labels a commission table as accrual and payout

The donor reports page distinguishes completed-service value, payment collections/refunds, tips and commission rows. Completed-service value is derived from completed appointments and appointment price, while payment activity is derived from payment creation and refund timestamps. These are different bases (service/accrual value versus cash collection movement) and should remain clearly labelled as separate metrics.

The page section titled **“Commission accrual and payout”** loads only `staff_commission_ledger` rows. It does not query `staff_commission_payouts` in that section. The custom financial export separately queries commission payouts, but the on-page section title overstates the displayed data.

**Required correction:** label the page section “Commission accrual” or add a separately sourced payout dataset and reconcile opening unpaid balance + accruals + adjustments - payouts/recoveries = closing payable.

### P2 — Tips are displayed as recorded amounts across statuses, not as collected or paid-out cash

The reports page and custom ledger include tips with their current status. The custom ledger does not filter to reconciled/paid-out tips for a cash collection total, and the page's “Tips by stylist” table is a status-bearing activity list. That is suitable as an operational listing but should not be presented as settled cash or recognized revenue without status-aware subtotals.

**Required correction:** separate tips recorded, confirmed/reconciled, reversed and paid out. Keep cash tips pending reconciliation distinct from electronically collected tips.

### P2 — Report filters are not a complete shared accounting contract

The custom financial route supports branch, staff, service, provider, status and transaction-type filters, but provider/status apply to payment rows while staff/service filters are applied differently to each dataset. Cash movements are omitted when staff or service filters are supplied. This is defensible for non-attributable cash, but the export must state that cash rows are excluded under those filters rather than silently appearing as a complete financial statement.

The report also uses Nairobi-local date boundaries through `dayRange`, which is appropriate for the current Kenya business-day convention. Capture, refund, cash-entry and business-date reconciliation records use different timestamp/date fields; those distinctions must be preserved rather than forcing all ledgers onto one timestamp.

**Required correction:** publish a filter-coverage matrix in the report UI/export metadata, explicitly identify the event date used for each ledger, and preserve Nairobi business-date boundaries.

## Positive controls observed

- All inspected Salon financial tables and independent-provider payment/settlement tables have RLS enabled in the live catalog.
- The donor report routes call `guard('reports:view')` and check requested branch IDs against the caller's authorized branch list before querying with the admin client.
- The payment CSV route selects payments created in the range and separately selects refunds recorded in the range, merging by payment ID. This is a better period-selection pattern than the custom financial export currently uses, although it still exports a current-state payment row rather than immutable movement rows.
- The custom financial export uses a 10,000-row cap, a maximum 366-day date range, no-store response headers and a fail-closed audit insert.
- The independent-provider schema uses immutable financial snapshots, refund amount reservation checks, status-transition guards, append-only payment events, and currency-specific minor units.
- Earlier audits verified transactional commission payout and cash-refund RPC foundations; this report does not recommend replaying those migrations.

## Live database verification

Read-only catalog inspection confirmed:
- Salon tables: `salon_payments`, `appointment_tips`, `staff_commission_ledger`, `staff_commission_adjustments`, `staff_commission_payouts`, `cash_drawer_entries`, `cash_day_reconciliations`, and `appointment_discounts`.
- Independent tables: `independent_appointment_payments`, `independent_appointment_refunds`, `independent_provider_settlements`, and `independent_appointment_payment_events`.
- RLS is enabled on all of the inspected tables.
- The live schema exposes privileged refund and commission-payout RPCs. No dedicated public reporting/revenue RPC was returned by the targeted function-name inspection.
- The migration ledger already contains the relevant December 7 Salon payment/commission/cash work and the December 18–20 independent payment/refund work. Do not replay these historical migrations based on source filenames.

No customer/payment rows were read for this audit. No live rows were modified. No migrations were applied.

## Reconciliation actions — ordered

1. Define a canonical financial movement model: payment capture, refund, cash drawer movement, tip confirmation/reversal/payout, commission accrual/adjustment/payout/recovery, and independent-provider settlement.
2. Repair the Salon financial report to include separate capture and refund movements, with period attribution to the correct event timestamp.
3. Make all sensitive exports fail-closed on audit persistence and test that failure path.
4. Add independent-provider scoped reports and a platform-owner consolidated report that preserves provider type, provider account, currency and ledger provenance.
5. Split operational/service value, cash collections, refunds and settlement liabilities into distinct metrics; document cash/accrual basis.
6. Correct the commission dashboard label/data and expose tip lifecycle subtotals.
7. Define the current KES-only invariant or implement currency-separated reporting before enabling multi-currency transactions.
8. Add deterministic tests for period boundaries, refunded payments created in prior periods, full/partial refund semantics, branch isolation, role denial, currency separation, export audit failure, tips by status, commission payout reconciliation and cross-provider aggregation.

## Verification limits

This was a source and live catalog audit only. No tests, typecheck, build, browser acceptance, live data reconciliation, migration, payment, refund, payout, M-Pesa operation, deployment or merge to `main` was performed. No functional code was changed.
