# Phase 2D Sequence 37 — consolidated writer-boundary audit and readiness decision

**Repository:** `allankiptanui/salon`  
**Branch:** `feature/independent-marketplace-booking`  
**Supabase:** existing Lilland Salon project `tqcrorcnawcdlvscztfr`  
**Mode:** read-only live database and repository inspection; documentation/manifest updates only.

## Consolidated coverage

- Canonical API route tree remains **102 route handlers**, all represented once in the manifest.
- Sequences 31–36 added targeted function-body reviews across salon/independent booking, QR check-in, onboarding, cash settlement, M-Pesa callback, workforce attendance, cash drawer/refund/reconciliation, commissions, salon administration, notifications and queue lifecycle.
- Targeted reviews document **60 RPC signatures across 59 routine names**. This is not a claim that all 90 signatures found in the earlier route-to-RPC metadata inventory have had complete line-by-line body review; approximately 30 signatures remain for a later pass.
- SECURITY DEFINER writers in the reviewed groups are not callable by anon or authenticated roles under the observed EXECUTE grants. Current route callers use verified session identity before service-role operations; worker dispatch uses a dedicated bearer secret. The actor parameter is therefore a trusted-callsite boundary and must remain so.
- Existing uniqueness, row-lock, advisory-lock and audit patterns were checked where relevant. No test rows or payment/notification actions were generated.

## Confirmed findings still requiring remediation

| Priority | Finding | Required action |
|---|---|---|
| Medium | Age-aware salon booking idempotency does not compare the complete booking payload | Compare branch, service, stylist, start, recipient age and recipient name on replay |
| Medium | Walk-in booking idempotency omits branch identity | Include branch in replay payload equivalence |
| Low | Concurrent public QR check-ins can race into a unique violation rather than deterministic replay | Advisory key lock or conflict recovery with request-fingerprint comparison |
| Medium | Commission adjustment replay returns an existing row without comparing ledger, amount, type or reason | Validate complete replay payload and raise conflict on mismatch |
| Low | Commission payout replay does not compare method/reference; existing-target lookup is not salon-scoped | Validate method/reference, scope lookup, and return an explicit already-paid conflict |
| P1 | Independent notification retry route lets any salon admin reach independent jobs by ID without verifying provider-account authority or platform-admin authority | Restrict to explicit platform admin or verified provider-account owner/admin; audit the verified scope |

The P1 notification finding is a route authorization defect, not a demonstrated successful exploit against a live account. No test identity was available to execute a cross-provider denial/allowance test. Nevertheless, the missing provider-scope predicate is visible in the current handler and should be treated as a blocker before external delivery retry is enabled.

## Protected obligations — explicit exclusions from subscription enforcement

The following must remain available even when a provider subscription is unpaid, expired, or in a pilot cohort:

- Existing booking confirmation, cancellation, rescheduling, queue transition and expiry cleanup.
- Payment callbacks, payment reconciliation, refunds, reversals, settlement and ledger repair.
- Staff clocking, break completion, readiness, attendance corrections, time-off, overtime, transfer and payroll evidence.
- Earned commission attribution, adjustment, payout and recovery.
- Transactional notification delivery/retry and callback recovery; legally or operationally required policy notices.
- Onboarding and compliance submission/verification.

Only optional capabilities can be considered for baseline/paid/metered classification after owner approval and boundary tests.

## Readiness decision

**Not ready for subscription enforcement.** The existing enforcement resolver remains disabled and compatibility mode remains effective. The owner rollout draft remains non-authorizing. The readiness gate remains blocked.

Before any enforcement rollout:
1. Remediate the six findings above with narrow migrations/code changes and regression tests.
2. Complete remaining function-body, overload, trigger, helper, worker and Storage writer linkage.
3. Run authenticated AAL2 owner acceptance and non-owner direct-RPC denial tests using dedicated identities.
4. Run provider-owner cross-tenant isolation and salon branch-scope acceptance.
5. Run booking, workforce, payment, refund, cash, commission, notification and marketplace regressions in an isolated test environment.
6. Approve a feature classification map, cohort semantics, monitoring thresholds and rollback runbook.
7. Obtain explicit platform-owner approval before enabling any feature gate, provider restriction, cron or external provider.

## Operational boundaries retained

No SQL, DDL, DML, grants, RLS policies, functions, triggers, Storage policies, cron schedules, provider records, plans, prices, subscriptions, invoices, payments, feature classifications or enforcement state were changed. No messages were sent, M-Pesa remains reserved/inactive, and no deployment, merge or branch creation was performed. No CI was run because these changes are audit documentation and manifest updates only.

## Next work

The next implementation sequence should first remediate the P1 independent notification retry authorization gap and the idempotency defects, one bounded change at a time, with dedicated test identities before any production behavior is changed.
