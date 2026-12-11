# Phase 2 Full-System Audit Register

**Repository:** `allankiptanui/salon`  
**Audit branch:** `phase-2-payment-completion`  
**Database:** Existing Supabase project `tqcrorcnawcdlvscztfr`  
**Audit status:** In progress — first source/database/security pass recorded below  
**Deployment:** No production deployment or promotion performed  
**M-Pesa:** Deliberately not exercised; remains the final integration stream

## Audit method and coverage

The audit is being performed against the expanded Phase 2 scope and the existing system, not just the cash workflow. It covers:

- Customer booking, appointment lifecycle, deposit/waiver/hold, cancellation, rescheduling, reactivation and waitlist.
- Staff, receptionist, manager and admin portal visibility and authority.
- Branch/service/stylist assignment, hours, availability, calendar and Google Calendar sync.
- Cash drawers, deposits, balance payments, receipts, expenses, refunds and reconciliation.
- Staff time, breaks, overtime, service delivery, tips, commissions and payout controls.
- Reviews, follow-ups, customer feed, CRM, loyalty, referrals, rewards and customer preferences.
- Notifications, settings, policies, reporting, exports and accessibility.
- API authentication, role/branch/tenant authorization, RLS, grants, functions, triggers, migrations, data integrity, audit records, secrets, rate limits, CI and deployment boundaries.

Initial inventory: 308 tracked files on the target branch, 46 public database tables, and the current migration history. The audit includes source inspection, read-only database queries and targeted rollback-safe checks. A requirement is not marked complete merely because a route, page or table exists; its complete UI/API/database journey and negative authorization cases must pass.

## Findings register

### SEC-001 — Browser roles had unnecessary TRUNCATE/TRIGGER/REFERENCES privileges

- **Severity:** High
- **Evidence:** Effective privilege checks found `anon` and `authenticated` had `TRUNCATE` on 14 public tables, including `profiles`, `salon_services`, `staff_profiles`, `staff_hours`, `staff_services`, `appointment_followups`, `appointment_tips`, `customer_favorite_stylists`, `customer_feed_items`, `salon_settings`, `staff_commission_rules`, `staff_overtime_requests` and `staff_time_entries`.
- **Risk:** RLS does not protect against `TRUNCATE`; these grants were unnecessary for browser clients.
- **Remediation:** Applied migration `20261207041726_revoke_unsafe_public_table_privileges` to revoke `TRUNCATE`, `TRIGGER` and `REFERENCES` from `anon` and `authenticated` across public tables and from future tables created by the postgres role.
- **Verification:** Effective privilege query now returns zero public tables with browser-role `TRUNCATE`, `TRIGGER` or `REFERENCES`. There are no browser-role INSERT/UPDATE/DELETE grants on public tables. Browser-role SELECT is limited to four relationship tables with RLS policies. All 46 public tables have RLS enabled.
- **Data impact:** No application rows were updated or deleted by this permission-only migration.
- **Status:** Remediated in the existing Supabase project; migration source committed to this branch.

### SEC-002 — Appointment branch scope was incomplete at the database boundary

- **Severity:** High
- **Evidence:** The appointment API now filters manager results by server-resolved assigned branches, but the original direct-table RLS policy allowed any active manager membership to read appointments across the salon. The policy also omitted receptionist branch access.
- **Risk:** A manager with direct authenticated database access could bypass the API's branch filter. Receptionists could be blocked from legitimate branch appointment reads.
- **Remediation:** The API route remains branch-filtered. Migration `20261207190000_branch_scoped_appointment_rls` adds the security-definer predicate `can_read_salon_branch(salon_id, branch_id)` and replaces the appointments SELECT policy. Customers see their own appointments, staff see their own appointments, managers/receptionists see actively assigned branches only, and owner/admin memberships retain salon-wide access. Direct function execution is revoked from `PUBLIC` and `anon`, and granted to `authenticated`.
- **Verification:** Migration applied successfully. Effective privilege check: `anon` cannot execute the helper; `authenticated` can. For the current manager, the helper returns Main Branch = true and Rongai = false because the Rongai assignment is inactive. GitHub Actions run 1582 passed dependency audit, typecheck, lint, unit tests and production build.
- **Remaining acceptance:** Authenticated HTTP/browser journeys with disposable customer, staff, receptionist, manager and admin accounts. Direct SELECT on `appointments` as `authenticated` currently returns permission denied because no browser SELECT grant exists; this is the current least-privilege boundary. Verify the API route's server-side branch filtering using a manager with an inactive/unassigned branch and a fixture appointment there.
- **Status:** Database and API source remediation applied; helper/ACL checks and CI passed. Direct table access is denied by grants. Full authenticated API/browser acceptance remains pending.

### SEC-003 — Phase 2 branch is not protected by GitHub branch rules

- **Severity:** Medium
- **Evidence:** GitHub branch metadata reports `protected: false` and required status-check enforcement off for `phase-2-payment-completion`.
- **Risk:** Accidental direct pushes or unchecked changes can bypass review/CI expectations.
- **Remediation:** Recommend enabling branch protection and requiring passing checks before merge. The connected GitHub integration cannot read the protected-branch endpoint or administer branch rules in this session.
- **Status:** Open; no branch protection settings changed.

### SEC-004 — Supabase leaked-password protection is disabled

- **Severity:** Medium
- **Evidence:** Supabase Auth security issue `auth_leaked_password_protection`.
- **Risk:** Users can choose passwords known to have appeared in data breaches.
- **Remediation:** Enable leaked-password protection in Supabase Auth settings after confirming the expected user sign-up/reset experience. This is an Auth project setting, not a source-code change.
- **Status:** Open; not changed in this audit.

### SEC-005 — btree_gist extension is installed in public

- **Severity:** Medium
- **Evidence:** Supabase security issue `extension_in_public` for `btree_gist`.
- **Risk:** Extension objects share the exposed schema namespace.
- **Remediation:** Inspect all exclusion constraints and dependent objects, then move the extension to a dedicated non-exposed schema using a tested migration. Do not move it blindly because booking overlap protection may depend on its operator classes.
- **Status:** Open; dependency analysis required before change.

### SEC-006 — The approved all-channel notification requirement is not implemented end to end

- **Severity:** High (scope gap)
- **Evidence:** Notification API and page currently read/mark only in-app `notifications`. The database has `notification_delivery_jobs`, but the current table contains zero jobs; the Supabase project has no deployed Edge Functions. The inspected notification UI does not include the receptionist role.
- **Risk:** Email, SMS and WhatsApp delivery, retries, provider references, suppression/consent and channel-level delivery outcomes are not proven. A notification row is not proof of delivery.
- **Required implementation:** Durable queue producer/worker, in-app/email/SMS/WhatsApp adapters, per-user preferences and consent, templates, retry/backoff/dead-letter visibility, idempotency, provider callback handling and delivery monitoring. Provider credentials/sender registration are required for real external delivery.
- **Status:** Open; approved scope is `all` channels.

### SEC-007 — Discount workflow is absent from the current schema/API inventory

- **Severity:** High (scope gap)
- **Evidence:** No discount/promotion tables or functions were found by the database inventory query, and no discount API route appears in the Phase 2 route tree.
- **Risk:** There is no enforceable discount authorization workflow.
- **Required implementation:** Add discount rules and immutable application records; permit managers and admins only; enforce manager branch assignment, rule dates/limits/stacking, mandatory reason, price snapshot and audit event server-side. Add tests for staff/receptionist/customer denial and cross-branch manager denial.
- **Status:** Open; approved authorization is `manager_admin`.

### FIN-008 — Current financial reports do not yet satisfy the custom-report scope

- **Severity:** Medium (scope gap)
- **Evidence:** Existing management dashboard defaults to the current month. Appointment and payment CSV endpoints accept custom Nairobi date ranges up to 366 days; printable PDF and summary PNG actions exist. The broader custom report builder and full financial ledger coverage are not yet present.
- **Risk:** Users cannot yet build a complete, reconciled report across all required financial event types and filters.
- **Required implementation:** Custom range and branch/team/staff/service/payment filters; cash drawer movements, expenses, refunds, discounts, waivers, tips, commissions, payouts and reconciliation variance; CSV/Excel-compatible output and print/PDF/PNG; reconciliation to source ledgers and audited exports.
- **Status:** Partial; approved reporting mode is `custom`.

### FIN-009 — Commission foundation exists, but the per-service policy needs completion and acceptance

- **Severity:** Medium
- **Evidence:** `staff_commission_rules` has nullable `service_id`, fixed/percentage calculations and effective dates; the completion trigger accrues once per appointment/staff attribution. Admins configure rules; managers can view them.
- **Gap:** The rule selection, service/branch precedence, discount/refund treatment, split-service attribution, effective-date edge cases and full payout/adjustment journey have not passed end-to-end acceptance.
- **Required implementation:** Treat the approved mode as per-service; explicitly define rule precedence and commission basis, preserve rule snapshots, prevent duplicate accrual, and support audited reversals/adjustments and payout reconciliation. Do not invent commission rates.
- **Status:** Partial; approved mode is `per_service`.

### DATA-010 — Targeted data-integrity checks returned no anomalies

- **Evidence:** Read-only checks found zero appointment/service branch mismatches, zero appointments missing a branch or service, zero commission-ledger rows missing their appointment, zero duplicate appointment/staff commission pairs and zero payment rows with a missing linked appointment.
- **Limit:** These are targeted checks, not proof that every table and business invariant is clean. Broader reconciliation and duplicate/orphan checks remain in the audit plan.
- **Status:** Initial checks passed; broader checks pending.

### DATA-011 — RLS coverage is enabled, with policy/performance work remaining

- **Evidence:** RLS is enabled on all 46 public tables. Thirty-five have no table-specific policies; direct browser DML grants are absent, and the four public SELECT tables have RLS policies. Supabase reports 11 RLS initialization-plan performance warnings.
- **Risk:** No-policy tables are deny-by-default under current grants, but each table's intended access contract must be documented and verified. The warning policies may become expensive at scale.
- **Required implementation:** Maintain a table-by-table access matrix, test direct API access as anon/authenticated, keep privileged service-role access behind server authorization, and optimize RLS predicates using init-plan-safe expressions where appropriate.
- **Status:** Initial grant audit passed after SEC-001; policy intent and regression tests pending.

### DATA-012 — Notification delivery queue has no current records

- **Evidence:** `notification_delivery_jobs` currently contains zero rows.
- **Interpretation:** This does not prove that no in-app notifications exist; it shows no delivery-job activity was recorded in this queue at audit time.
- **Status:** Requires notification producer/worker implementation and channel tests.

### UX-013 — Accessibility preferences are browser-local

- **Evidence:** Theme, text size, contrast, reduced motion and link underlining are stored in localStorage keyed by user ID.
- **Impact:** Preferences persist in that browser but are not synchronized across devices or browsers.
- **Decision:** Retain browser-local behavior unless cross-device synchronization is explicitly required; test keyboard focus, semantic controls, screen-reader announcements, contrast and reduced-motion behavior across all portals.
- **Status:** Partial; accessibility conformance testing pending.

### UX-014 — Receptionist notification visibility is inconsistent

- **Evidence:** The notification page requires customer/staff/manager/admin roles but excludes receptionist, even though the system now has a receptionist role and cash operations can generate notifications.
- **Required implementation:** Add receptionist notification access with own-user scoping, or explicitly document a restricted notification model and ensure cash receipts/shift events are visible through an authorized channel.
- **Status:** Open.

### CI-015 — Latest Vercel status is blocked by build-rate limit

- **Evidence:** The latest checked commit status returned a Vercel failure linking to the account build-rate-limit/upgrade page. This is not evidence of a TypeScript, lint or application test failure.
- **Risk:** Preview build verification cannot currently be relied upon until the Vercel build quota issue is resolved.
- **Status:** Open; do not deploy or promote.



### FIN-010 — Outstanding balance report included cancelled bookings

- **Severity:** Medium
- **Evidence:** The first reconciliation found the report calculated outstanding balances for all appointment statuses. Seven cancelled appointments and one no-show were therefore treated as receivables despite no configured no-show charge policy.
- **Remediation:** Added `calculateOutstandingBalance` and applied it in the custom financial report. Cancelled and no-show appointments are excluded; pending/confirmed/active/completed appointments remain eligible, with only successful payments deducted and balances floored at zero.
- **Regression coverage:** Added tests for cancelled/no-show exclusion, pending/completed balances, successful payment deduction and overpayment clamping.
- **Verification:** Latest CI run 1580 passed all gates. No appointment or payment records were modified.
- **Status:** Remediated in source; authenticated report reconciliation remains pending.

### SEC-016 — Appointment RLS branch scope hardened

- **Evidence:** The current manager's Main Branch assignment is active; Rongai assignment is inactive. The new branch predicate returns Main Branch = true and Rongai = false for that manager.
- **Remediation:** Applied `20261207190000_branch_scoped_appointment_rls` to the existing Supabase project and committed its source migration to `phase-2-payment-completion`.
- **Verification detail:** The manager helper check returned Main Branch = true and Rongai = false. A direct `SET ROLE authenticated` SELECT against `appointments` returned permission denied, confirming browser roles currently have no direct SELECT grant on that server-managed table. The failed read created no persistent fixtures.
- **Status:** Applied and helper/ACL verified; full authenticated UI/API acceptance pending. No test users or fixture records were persisted.

## Expanded Phase 2 requirement-by-requirement audit matrix

| Requirement area | Existing evidence | Audit status / remaining gate |
|---|---|---|
| Customer booking and booking visibility | Booking wizard, appointment API, role dashboards and DB booking RPCs exist | Verify every role's full list/calendar visibility, pending/confirmed/paid states and cross-branch denial |
| Branch/service/stylist eligibility | Booking API validates active branch and branch-specific service; DB booking RPC validates slot/stylist | Verify all service assignment cases, branch switch refresh and concurrent booking race tests |
| Deposit policy, partial payments and temporary holds | Existing hold migration, cash ledger and rollback-only DB tests | Verify customer-facing states, expiry scheduler/trigger path, partial deposit UX and receipt lifecycle |
| Cash collection and branch management | Cash APIs, drawer tables, receipt and cash dashboard; transactional tests documented | New-guest walk-in and authenticated receptionist/manager/admin HTTP/UI tests remain outstanding |
| Refunds and reconciliation | Cash refund requests, manager limits, admin decision, branch-day reconciliation | Verify full UI and API journey, original branch attribution, failed/retried requests and immutable history |
| Staff portal and active staff assignments | Staff service, hours, workforce and appointment pages exist | Confirm services appear below hours; verify active staff only (Allan; do not activate/assign Daisy) |
| Manager/admin appointment visibility | Shared appointment list and branch-aware report/dashboard paths | Manager branch filter defect patched; regression tests pending |
| Calendar presentation and Add to Calendar | Calendar pages, ICS helper and Google Calendar routes/components exist | Verify day/week/month, mobile behavior, filters, ICS download, OAuth lifecycle and no duplicate Google events |
| Staff attendance, breaks and overtime | Workforce APIs, tables and migrations exist | Verify time calculations, approvals/escalations, corrections, actual vs requested overtime and audit trail |
| Staff commissions | Rules, ledger and completion trigger exist | Per-service policy accepted; precedence, adjustments, discounts/refunds and payout journey need tests |
| Tips | Tip API/table, workforce report and cash tip handling exist | Verify method-specific collection, reconciliation, payout and separation from revenue/commission |
| Performance metrics/recommendations | Metrics and report components exist | Verify formulas, branch filters, low-sample suppression, service-specific duration and no misleading rankings |
| Reviews/follow-ups | Verified review and follow-up routes/pages exist | Verify completed-appointment gate, duplicate prevention, moderation and manager escalation |
| Customer dashboard/CRM/feed | Customer history, feed, favorites, loyalty/referrals/rewards/waitlist exist | Verify all customer journeys, consent, branch targeting, duplicate prevention and error/empty states |
| Loyalty/referrals/rewards/waitlist | Atomic database workflows and customer routes exist | Run full role-based positive/negative acceptance matrix |
| Notifications | In-app page/API plus empty delivery queue | All channels are approved; email/SMS/WhatsApp adapters and delivery tests are missing |
| Discounts | No current discount table/function/API found | Implement manager/admin-only policy, ledger, audit, limits and reporting |
| Settings/accessibility/policies | Admin settings, policy centre and browser-local accessibility settings exist | Verify role scopes, persistence, published policy visibility and accessibility conformance |
| Financial reports/exports | Monthly dashboard, custom-range CSV exports, PDF print and PNG summary | Build custom multi-ledger reports and reconcile every amount to source ledgers |
| Security/tenant isolation | Server-side session, permissions, RLS and rate-limit infrastructure exist | Fixes and tests listed above; inspect every API route/RPC and direct table grant |
| Data consistency | Initial targeted integrity checks clean | Broader reconciliation across appointment, payment, cash, tip, commission, loyalty and audit ledgers |
| M-Pesa | Existing code/schema is present | Deliberately untouched; final Phase 2 stream after all other acceptance gates |
| Deployment | Branch Vercel status is rate-limited; no promotion authorized | Remain on branch; local testing first; explicit approval required before preview/production rollout |

## Constraints retained

- All source changes stay on `phase-2-payment-completion`; never write to `main`.
- Continue using the existing Supabase project and its current data.
- Do not drop/recreate tables, replace payment history, replay migrations blindly or delete existing appointments.
- Use rollback-only test transactions and read-only integrity checks where possible.
- M-Pesa remains last.
- No Vercel production deployment, promotion or merge is authorized until local acceptance is complete and the user explicitly approves it.

## Next audit/remediation order

1. Add regression coverage for manager branch-scoped appointment listing and verify the API route.
2. Build the discount workflow with manager/admin server-side authorization.
3. Complete the all-channel notification queue, adapters, consent/preferences and delivery observability.
4. Build custom financial reports and ledger reconciliation.
5. Complete per-service commission policy edge cases and payout/adjustment tests.
6. Finish every expanded requirement's role-based UI/API/database acceptance matrix.
7. Resolve Supabase Auth and extension warnings safely; optimize RLS performance and document every no-policy table's access model.
8. Complete local tests, then request explicit deployment approval. M-Pesa testing remains the final stream.


## 9-step delivery sequence — item-by-item review checklist

**Review result:** All nine steps below have now been checked against the expanded scope, source inventory and available database evidence. A checked box in this section means the step was reviewed and its current state recorded; it does **not** mean the feature is implemented or accepted. Completion is shown separately to avoid falsely signing off unfinished work.

- [x] **1. Foundation and integrity — REVIEWED; PARTIAL.** All 46 public tables have RLS enabled; unsafe browser-role table privileges were revoked and verified; targeted appointment/payment/commission relationship checks returned no anomalies. Manager appointment branch-scope defect was patched with unit-test coverage. Still open: execute CI and authenticated branch-isolation tests, finish table-by-table RLS/policy review, validate all service/branch contracts and audit-event coverage, resolve remaining security advisories.
- [x] **2. Scheduling and booking operations — REVIEWED; PARTIAL.** Branch-specific booking validation, slot/stylist validation, temporary holds, cancellation and booking foundations exist. Walk-in database checks were performed rollback-only. Still open: authenticated customer/staff/manager/admin acceptance for calendar consistency, service duration snapshots, staff hours/services visibility, stylist decline/reassignment, cancellation follow-up, deposit waiver, safe reactivation/rescheduling, expiry and concurrent booking scenarios.
- [x] **3. Staff operations — REVIEWED; PARTIAL.** Staff hours/services, time-entry, overtime, commission rules/ledger and tips foundations exist. Approved per-service commission decision recorded. Still open: full shift/break/overtime approval/correction journey, service delivery and client attribution, commission precedence/split/refund/discount edge cases, adjustments and payout reconciliation.
- [x] **4. Customer experience — REVIEWED; PARTIAL.** Customer dashboard, history, reviews, feed, loyalty/referrals/rewards/waitlist foundations exist. Still open: execute complete customer UI/API journeys, preference and consent checks, aftercare/support, complaint/review moderation, referral/reward atomicity and error/empty states.
- [x] **5. Calendar integration — REVIEWED; NOT ACCEPTED.** Calendar pages and Google Calendar integration code paths exist. Still open: prove OAuth consent/scopes, encrypted token handling, one-way sync, idempotent mapping, retries, disconnect/revoke, event updates/deletions, and cross-role ICS/Google Calendar behavior using authenticated test accounts.
- [x] **6. Settings, governance and reporting — REVIEWED; PARTIAL.** Settings, policy, accessibility and custom-range CSV foundations exist. Approved custom reporting and manager/admin discount authorization are recorded. Still open: implement discount rules/application ledger and server-side authorization; custom multi-ledger report builder and reconciliation; PDF/PNG/CSV export auditing; role-scoped versioned settings; privacy/retention/data-subject request workflows; full policy review.
- [x] **7. Analytics readiness — REVIEWED; PARTIAL.** Operational records and some dashboards/metrics exist; initial targeted data integrity checks passed. Still open: define and reconcile fact/event dimensions for all financial/operational ledgers, verify KPI formulas/sample thresholds/data freshness, validate every dashboard drill-down and export, and run wider duplicate/orphan/reconciliation checks.
- [x] **8. M-Pesa Daraja last — REVIEWED; NOT STARTED BY DESIGN.** This stage remains deliberately untouched until steps 1–7 pass acceptance. Do not begin sandbox or production M-Pesa tests yet. After prior gates, execute sandbox success/failure/duplicate/early/missing callback, idempotency, payment allocation, refund-state and recovery tests; production activation remains separately unauthorized.
- [x] **9. Final end-to-end verification — REVIEWED; NOT PASSED.** The acceptance plan is defined, but full customer/staff/receptionist/manager/admin journeys, branch isolation, concurrency, all-channel notification delivery, custom exports, payment and recovery scenarios have not all been executed. Run local tests and authenticated UI/API checks; record evidence and resolve every blocker before requesting deployment approval.

### Current sign-off

- **Checklist review:** 9/9 steps reviewed.
- **Implementation/acceptance:** Not complete; steps 1–7 are partial, step 8 is intentionally held until last, and step 9 has not passed.
- **Deployment:** Not authorized; no Vercel deployment, merge to `main`, or production promotion.
- **Branch:** `phase-2-payment-completion` only.
- **Database:** Existing Supabase project only; preserve existing data.


## Implementation update — 2026-12-07

This update supersedes earlier gap descriptions where implementation has since been added. It does **not** convert any Phase 2 step into accepted/completed until the corresponding role-based acceptance tests pass.

### Discounts — implementation added; acceptance pending
- Added rule configuration, activation/deactivation, manager/admin application, branch scope, service scope, percentage/fixed amounts, caps, effective dates, reason capture, no stacking, idempotency and immutable application snapshots.
- The server refuses applications after successful payment and rejects expired, inactive, out-of-scope, duplicate or zero-net applications.
- Appointment net payable price is updated while gross and discount values remain separately recorded.
- New deposit waivers now snapshot the waived deposit amount. Historical waiver amounts are not guessed.
- Remaining: role-based positive/negative API/UI tests, refund/waiver interaction tests and financial reconciliation.

### Notifications — implementation added; provider operation pending
- Added per-channel transactional/marketing consent for email, SMS and WhatsApp; in-app remains active.
- Added queue producer, idempotent notification/channel records, row-locked worker claim, retry/backoff, safe error states, provider adapters, administrator retry and signed Twilio status callbacks.
- Broadcasts are classified as marketing and external broadcast delivery requires marketing opt-in.
- Receptionist notifications are now accessible.
- Remaining: configure Resend/Twilio credentials and sender identities, configure trusted scheduler and callback URL, test consenting recipients, add Resend delivery webhook confirmation, and verify channel delivery end-to-end. No delivery is claimed in this audit until provider evidence exists.

### Custom financial reports — implementation added; reconciliation pending
- Added custom date range, branch, stylist, service, provider, payment status and transaction type filters.
- Added appointment, payment, cash movement, cash-day reconciliation, tip, commission, adjustment, discount, deposit waiver and outstanding-balance rows.
- Added CSV, printable Save-as-PDF and custom summary PNG export, with report generation audit.
- Remaining: reconcile exported totals to source ledgers under authenticated manager/admin roles and verify branch isolation and edge cases.

### Per-service commissions — implementation added; acceptance pending
- Added gross/net basis and rule snapshots, service id, branch+service precedence, exact largest-remainder discount allocation, service/stylist split attribution and completion-time allocation-total validation. Fixed commissions are capped at the discounted net service basis.
- Added idempotent adjustment/reversal ledger with independent manager/admin review, no self-approval and reversal cap against accrued commission. Admin payouts require method/reference and create an idempotent payout/recovery ledger; cash payouts also create a cash-drawer movement against an open branch till.
- Remaining: verify fixed/percentage rules, effective-date edge cases, split service/stylist allocation, discounts/refunds, duplicate completion, manager branch scope and payout reconciliation.

### Database changes and verification
- New migrations applied successfully:
  - 20261207210000_phase2_discounts_notifications_commission_reporting
  - 20261207220000_fix_commission_attribution_staff_service_lookup
  - 20261207221000_commission_adjustment_no_self_approval
  - 20261207222000_snapshot_deposit_waiver_amount
  - 20261207223000_classify_broadcasts_as_marketing
  - 20261207224000_cap_fixed_commission_at_net_basis
  - 20261207225000_exact_split_commission_discount_allocation
  - 20261207230000_commission_payout_reconciliation_ledger
  - 20261207231000_cash_commission_payout_drawer_entries
  - 20261207232000_commission_payout_idempotency
  - 20261207233000_commission_payout_target_idempotency
- Read-only checks confirmed RLS enabled on all six new tables, no direct anon/authenticated table privileges on them, and service-role-only execution on the new privileged RPCs.
- Existing commission rows passed the new gross/discount/net invariant (zero invalid rows).
- No rollback-only end-to-end DB test was run; it remains an explicit acceptance task.

See [Phase 2 financial and notification implementation](./PHASE_2_FINANCIAL_NOTIFICATIONS_IMPLEMENTATION.md) and [notification provider setup](./PHASE_2_NOTIFICATION_PROVIDER_SETUP.md).

### Updated step status
- Steps 1–7 remain **in progress / not accepted** until all role-based, security, reconciliation and local UI/API acceptance gates pass.
- Step 8 (M-Pesa) remains deliberately not started.
- Step 9 (final end-to-end verification) remains not passed.
- No deployment, merge to main or production promotion has occurred.


### CI result after the financial workflow implementation
- GitHub Actions CI run 1424 completed successfully on application commit `836cb31c0f4ca7541db2e9e287a66db9526a1b4e`: dependency audit high-severity gate, TypeScript typecheck, lint, unit tests and production build all passed.
- A type mismatch in the discount preview was caught by an earlier run and corrected before the successful run.
- Further commission hardening (fixed-commission cap, independent self-review, exact largest-remainder split allocation and payout reconciliation) was included in CI run 1518; all required CI steps passed.
- Vercel status remains blocked by the account build-rate-limit/upgrade response; no deployment was attempted.

- Payout ledger verification: RLS enabled, no direct browser-role table privileges, and payout RPC execute permission limited to service_role. Cash payouts require an open branch drawer; M-Pesa is not offered as a payout method before the final M-Pesa stage.

### Latest CI verification — 2026-12-07
- CI run 1536 on application commit c1c2917b132b6d35f0a155f55f7b9b923348205a passed dependency audit high-severity gate, TypeScript typecheck, lint, unit tests and production build.
- The npm audit report still lists five moderate advisories in the ESLint/file-entry-cache/flat-cache/glob/rimraf development dependency chain. The workflow's high-severity gate passed; the advisories remain tracked.
- An earlier run caught a syntax error in the custom report payout query. The query scope was corrected, and the later CI run passed.


### Notification trigger RPC hardening — 2026-12-07
- The security advisor identified `enqueue_notification_delivery_jobs()` as a SECURITY DEFINER trigger function that was also directly executable by browser roles.
- Applied `20261207131500_revoke_notification_trigger_rpc` to revoke direct execution from PUBLIC, anon and authenticated while preserving the installed trigger.
- Verified no public SECURITY DEFINER function is executable by anon/authenticated after the change.
- A rollback-only notification insert successfully invoked the trigger after revocation; follow-up counts confirmed no test notification or delivery job persisted.
- The security advisor no longer reports anon/authenticated SECURITY DEFINER RPC exposure. Other advisor findings (RLS-enabled/no-policy informational findings, `btree_gist` in public, leaked-password protection disabled and performance warnings) remain open for deliberate review.


### Resend delivery callback — implementation added; live verification pending
- Added a signed Resend webhook route for delivered, delayed, bounced, complained and failed email events.
- Signature validation uses the exact raw body, Svix headers, constant-time HMAC comparison and a five-minute replay window.
- Hard bounces and complaints suppress both transactional and marketing email preferences for the affected user.
- Unit tests added. Live provider callbacks remain unverified until Resend is configured.
