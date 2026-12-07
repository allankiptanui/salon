# Phase 2 Expanded Scope — Approved Implementation Blueprint

**Repository:** allankiptanui/salon  
**Branch:** phase-2-payment-completion  
**Database:** Existing Supabase project only  
**Deployment:** Local development and verification only; no Vercel deployment until the user confirms local testing is complete  
**Payment sequencing:** M-Pesa Daraja integration is the final implementation stream

## 1. Delivery principles

- All code and migration files are committed only to `phase-2-payment-completion`.
- Do not modify `main`, production configuration, or production deployments.
- Extend the existing Supabase project; do not create a second project or database.
- Database constraints, transactions, RLS, tenant scoping and server-side authorization are authoritative. Hiding controls in the UI is not authorization.
- Preserve existing appointment/payment history. Never silently overwrite a booking or erase an audit trail.
- Use idempotent operations for booking, payment, calendar sync and notification delivery.
- Add unit/integration tests as features are implemented; reserve full cross-portal end-to-end testing for the final verification phase.
- Never represent a deposit waiver, payment initiation, refund request, calendar export, or stylist recommendation as a completed payment/refund/synchronization unless the relevant provider or database confirms it.

## 2. Booking lifecycle, waivers and cancellations

### Deposit waiver policy
- Managers may waive a deposit only for appointments in their assigned branches and only with a mandatory reason and a configured policy basis.
- Record actor, branch, appointment, amount waived, policy/rule, reason, timestamp and resulting payment obligation.
- Customer-facing booking details must state that paid bookings receive priority where this is part of the published booking policy. A waiver must not be described as payment.
- Admins configure waiver eligibility and limits; managers operate within those limits. High-risk exceptions can be escalated according to the authority matrix.
- Waived deposits must be distinguishable from paid deposits in reports and audit records.

### Reactivating cancelled appointments
- A manager may request/reactivate a cancelled appointment only after checking the original slot, stylist, service duration, branch hours, time off and all active reservations.
- If the slot is free, reactivate transactionally with an audit reason and customer notification.
- If the slot conflicts, the manager must select a valid replacement slot. The system must not displace or overwrite another booking.
- Preserve the original cancellation event and record the reactivation/reschedule as a new lifecycle event.
- Customer-originated cancellations require manager follow-up; stylist-originated declines require manager triage and, where needed, a clarification request to the stylist. Admins can request an explanation from the manager.
- A stylist decline is not a customer cancellation, no-show, or automatic deposit forfeiture.

### Stylist decline and reassignment
- Capture structured decline reasons and optional notes.
- Create a manager-owned reassignment task with compatible stylists ranked by qualification, branch, availability, customer preference and reliable performance evidence.
- Offer the customer replacement stylist/time/branch choices. If no acceptable option exists, follow the published reschedule/refund policy.
- Preserve original assignment, decline reason, manager actions, customer choice and final outcome.

## 3. Calendar and appointment experience

- Standardize day/week/month calendar views across customer, staff, manager and admin portals.
- Show appointment status, service, stylist, branch, customer context appropriate to role, payment/deposit state, expected start/end and service duration.
- Use consistent status legends, readable cards, responsive mobile layouts, branch/stylist/service filters and useful empty/loading/error states.
- Filter dependencies: branch selection constrains stylists to that branch; service selection constrains stylists to active qualified providers of that service. Enforce the same constraints server-side.
- Show service duration from the service's configured duration and preserve the booked duration snapshot so later catalogue edits do not rewrite historical appointments.
- Display expected completion time and clearly distinguish estimated duration from actual service start/end timestamps.
- Google Calendar integration uses OAuth, least-privilege scopes, securely stored refresh tokens, idempotent event mapping, retry/error state and disconnect/revoke controls. Initial sync is one-way salon-to-Google; do not introduce two-way conflict resolution without a separate design.

## 4. Staff operations, hours and compensation records

- Staff hours page must show weekly hours and the exact active services assigned to that stylist, including service duration and branch.
- Service assignment/revocation must notify the affected stylist and relevant manager. The service list must show active/revoked state, who changed it, when and a short reason.
- Staff hierarchy: branch manager first, then their branch team; admins can expand each manager to inspect members and assignments.
- Record attendance/time entries, shift start/end, breaks, actual hours, approved overtime and corrections with actor/reason/audit history.
- Overtime workflow: staff or manager records/request; manager reviews branch-level operational need; admin/owner approval is required when configured thresholds or policy require it. Store requested, approved and actual minutes separately. Never auto-approve overtime based only on a late clock-out.
- Record clients served and services delivered from completed appointments, with manual corrections controlled and audited.
- Commission rules are salon-configurable, versioned and effective-dated. Support fixed amount or percentage per eligible service, eligibility/exclusions, split/attribution rules and approval of adjustments. Do not assume a rate or calculate from gross receipts without explicit configuration.
- Tips are a separate ledger from service revenue, deposits, refunds and commissions. Support cash and electronic tip records, allocation to stylist, reconciliation and payout status. Electronic tip collection requiring Daraja is completed in the final payment stream.
- Staff dashboards show individual metrics with date range, branch, sample size, data freshness and definitions.

## 5. Credible staff performance and stylist recommendations

- KPIs must be reproducible from source records and disclose formula, time window, numerator, denominator, sample size and exclusions.
- Track assigned/accepted/declined/completed appointments, customer and stylist cancellations, no-shows, utilisation, clients served, service mix, actual versus standard duration, punctuality, repeat bookings, verified ratings, complaints, revenue attribution, tips, overtime and attendance.
- Compare service duration only within the same service (and, where material, service variants); use median and percentile ranges alongside averages to reduce outlier distortion.
- Do not reward speed alone. Recommendations combine service qualification, availability, customer preference, rating quality/sample size, service-specific duration reliability, repeat-client outcomes and workload balance.
- Suppress or label low-sample ratings and KPIs. Do not publish misleading leaderboards or imply causation from correlations.

## 6. Customer dashboard, CRM and engagement

- Upgrade customer home with next appointment, booking status, service timeline, balance/deposit state, receipts, favourite stylist, rebooking, service history, reviews, personalised feed, relevant offers, waitlist opportunities, referral/loyalty status, aftercare and customer support.
- Customer preferences include favourite stylist, preferred branch, service preferences and communication choices.
- Separate essential transactional notifications from optional marketing. Respect opt-in/opt-out and channel preferences.
- Admin/manager CRM actions include customer follow-up, appointment recovery, rebooking prompts, complaint resolution, review responses, preference notes, service recovery offers, loyalty/referral administration within role permissions and consent-aware campaigns.
- Feed content is approved, scheduled, branch/audience-targeted, expires automatically and has campaign measurement. Recommendations must be explainable and must not expose private staff/customer data.

## 7. Settings, policies and legal governance

- Comprehensive settings areas: salon identity, branches, hours, booking rules, deposits/waivers/holds, cancellation/no-show, refunds, overtime, commissions, tips, staff rules, promotions, referrals/loyalty, notifications, Google Calendar, receipts, reporting, privacy/retention, security, integrations and audit.
- Settings are role-scoped, validated, versioned and audited with before/after values, actor, reason and effective date.
- Customer-facing policies must clearly disclose prices, service durations, deposits, waiver eligibility, priority rules, cancellations, refunds, no-shows, tips, promotions, reviews, privacy and contact/complaint channels.
- Implement privacy-by-design: purpose limitation, minimisation, access controls, retention/deletion workflows, data-subject request handling, consent records where required, processor/vendor register and breach response log.
- Kenyan legal/tax policy text must be reviewed by qualified counsel/accounting professionals before publication. The application should support compliant records and transparent notices but must not claim that software alone guarantees legal compliance.

## 8. Hierarchical reporting and analytics foundation

- Reports drill down from salon-wide to branch, manager/team, stylist, service, appointment and customer where the viewer is authorized.
- Admin branch filter changes every dependent selector, dataset, chart, export and stylist list. Service filters narrow the stylist options to qualified stylists.
- Manager reports are limited to assigned branches; staff see their own data; customers see only their own appointment/payment/loyalty records.
- Include appointment funnel, booking source, cancellations/declines and reasons, deposit waivers, payment/refund reconciliation, tips, commissions, attendance/overtime, service duration, utilisation, customer retention, repeat booking, reviews/complaints, promotions/referrals, loyalty and customer engagement.
- Export PDF, PNG/image and CSV/Excel where appropriate. Exports must include filters, date range, generated timestamp, metric definitions and access audit; minimise customer personal data by default.
- Analytics foundation: immutable operational events and well-defined fact/dimension concepts for appointments, payments, refunds, tips, shifts, service delivery, customer interactions, reviews, campaigns and loyalty. Avoid heavy analytics queries in booking/payment transactions.
- Dashboard KPIs must reconcile to underlying ledgers and disclose incomplete/estimated data.

## 9. Delivery sequence and acceptance gates

1. **Foundation and integrity:** schema/RLS/authorization review, branch/service filter contracts, audit events, service duration snapshots, notification patterns and test fixtures.
2. **Scheduling and booking operations:** calendar consistency, duration display, staff hours/services, stylist decline/reassignment, cancellation follow-up, deposit waiver and safe reactivation/rescheduling.
3. **Staff operations:** attendance, breaks, overtime approvals, services/clients served, commission configuration and individual metrics.
4. **Customer experience:** customer dashboard, profile preferences/favourite stylist, feed, CRM actions, reviews, loyalty/referrals/waitlist/aftercare.
5. **Calendar integration:** Google OAuth and one-way event sync with secure token handling and reconciliation.
6. **Settings, governance and reporting:** policy centre, settings permissions/versioning, hierarchical team view, credible KPIs, drill-down reports and exports.
7. **Analytics readiness:** event/fact definitions, data quality and reconciliation checks.
8. **M-Pesa Daraja last:** payment/tip integration, callback verification, idempotency, refund state and secure public callback testing.
9. **Final end-to-end verification:** customer/staff/manager/admin journeys, branch isolation, concurrency, notification delivery, exports, payment and recovery scenarios.

A stream is not complete until its authorization checks, database constraints, UI states, audit records and automated tests have been reviewed. No deployment is authorized by this document.


## 10. Additional approved decisions — December 2026

### Staff commissions: `per_service`
- Commission is attributed and calculated per eligible completed service, not as a blanket percentage of a staff member's total shift revenue.
- Each service can have its own effective-dated commission rule; retain the existing fixed-KES or percentage calculation options and allow branch-specific overrides.
- The ledger must preserve the exact service, appointment, staff member, branch, rule version, basis amount, calculation, accrued amount, approval and payout state.
- Accrual is idempotent per appointment/staff attribution. Rule changes must not rewrite historical accruals. Reversals and adjustments are separate audited ledger entries.
- The commission policy must explicitly define eligibility, discounts/refunds, split services and service reassignment before payroll acceptance. Do not invent commission rates.

### Notifications: `all`
- Support in-app, email, SMS and WhatsApp channels through channel adapters and a durable delivery queue.
- Cover all approved operational events: booking created/confirmed/rescheduled/cancelled, deposit and balance status, cash receipt/refund, stylist decline/reassignment, follow-up, service assignment, shift/overtime, commission/tip, review, waitlist, reward/loyalty, policy and account/security events.
- Store per-channel queued/sent/delivered/failed/suppressed status, provider reference, retry count, next attempt and safe failure reason. Use idempotency to prevent duplicate sends.
- Add user channel preferences and consent/opt-out controls. Essential security and transactional notices remain distinct from optional marketing messages.
- Do not claim delivery when only queued. Email/SMS/WhatsApp require configured provider credentials and verified sender identities; missing provider configuration must be visible and must not silently discard a notification.

### Financial reports: `custom`
- Provide user-selected start/end dates (not only fixed current-month summaries), branch, manager/team, stylist, service, payment method/status and transaction-type filters where the viewer is authorized.
- Include appointments, gross collections, deposits, balances, cash drawer movements, expenses, refunds, discounts, waivers, tips, commissions, payouts, reconciliation variances and outstanding balances.
- Reports must reconcile to the underlying appointment/payment/cash/tip/commission ledgers and distinguish booking revenue from cash received and refunds.
- Support CSV/Excel-compatible exports and printable PDF/PNG summaries. Every export records actor, filters, range, row count and generation time; apply personal-data minimisation.
- Manager reports are limited to assigned branches; admin may select any active branch in the salon. Customers continue to see only their own financial history.

### Discount authorization: `manager_admin`
- Managers and admins may authorize/apply discounts; staff, receptionists and customers may not grant or self-approve them.
- Managers are limited to their assigned branches; admins may act across the salon's active branches.
- Every discount requires a configured eligible rule, reason, amount/percentage, affected service/appointment, actor, branch, timestamp and before/after price snapshot.
- Enforce discount limits and stacking rules on the server/database, not only in the form. Reject expired, inactive, out-of-scope or over-limit discounts and prevent repeated application.
- Record discounts as distinct from deposits, deposit waivers, loyalty redemptions and refunds. Reports must show gross price, discount and net charge separately.

### Full-system audit — mandatory Phase 2 workstream
- Audit every requirement in this expanded scope and all existing customer, staff, receptionist, manager and admin workflows.
- Inspect every route/page, role permission, branch/tenant boundary, database table/function/trigger/view, RLS policy and grant, migration, external integration, report/export and automated test.
- Identify missing capabilities, broken transitions, inconsistent UI/API/database rules, data-quality anomalies, insecure grants, IDOR/BOLA risks, secrets exposure, weak authentication/session handling, rate-limit gaps, webhook risks, unsafe logging, dependency vulnerabilities and deployment/CI risks.
- Maintain a finding register with severity, evidence, affected files/tables, remediation, regression test and verified status.
- Read-only audit queries are the default. Preserve existing records; use rollback-only transactions for acceptance tests. Any live schema/security change must be represented by a migration committed to this branch and verified against the existing project.
- No deployment, merge to `main`, production promotion, M-Pesa activation or destructive data operation is authorized by this audit.
