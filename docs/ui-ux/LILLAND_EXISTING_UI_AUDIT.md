# Lilland Existing UI Audit

**Audit baseline:** `security/platform-capability-remediation`  
**Commit inspected:** `a99e4d3242d2e9c84c0ec27de7eea9bb3813c964`  
**Repository:** `allankiptanui/salon`  
**Audit started:** 2026-12-27  
**Status:** Initial repository and source audit recorded; rendered visual acceptance and exhaustive per-screen review remain open.

> This is a living audit. The route and source-file inventories below are derived from the recursive Git tree at the exact commit above. Source inspection is not equivalent to browser/visual acceptance. No screen is marked visually accepted until it has been rendered and inspected at desktop, tablet and mobile sizes and in light, dark and system themes.

## 1. Executive summary

The branch contains an established multi-role Next.js application, not a blank UI. The implementation includes:
- Public Salon website and customer booking journeys.
- Shared role workspace under `/app/[role]` for customer, staff, receptionist, manager and admin.
- Independent-provider Marketplace discovery, professional profile, setup, calendar, bookings, settings and billing.
- Dedicated platform-owner control centre, global account controls, capability management, security audit and subscription catalogue management.
- Shared navigation shell, role-specific navigation configuration, design tokens, shared UI primitives, accessibility preferences and operational components.

The repository tree at this baseline contains **879 tracked file entries**, including **83 page files**, **104 API route handlers**, and **126 component source files**. These are inventory counts, not acceptance counts.

## 2. Audit method and evidence rules

1. Enumerate all route/page/layout/API files from the branch tree.
2. Inspect shared shell, navigation, tokens, themes and reusable UI components.
3. Trace important screens to their server queries, API routes, server actions, permission checks and tests.
4. Review role-specific screens in batches, documenting evidence and defects.
5. Inspect actual rendered screens at relevant viewport/theme combinations.
6. Run focused checks after any approved UI change.

Evidence labels:
- **Source inspected:** relevant implementation source has been read.
- **Dependency traced:** data/API/authorization dependencies have been followed.
- **Rendered inspected:** actual browser output has been captured and reviewed.
- **Verified:** behaviour has been exercised and the result recorded.
- **Pending:** not yet inspected or not enough evidence.

No source-only inference is represented as a rendered result.

## 3. Complete page/route inventory

The following is the complete `page.tsx` route-file inventory at the audit commit. Dynamic segments are shown as `:parameter`; route-group folders are omitted from the public URL.

- `/gallery` — `app/(site)/gallery/page.tsx`
- `/(site)` — `app/(site)/page.tsx`
- `/services` — `app/(site)/services/page.tsx`
- `/app/:role/age-pricing` — `app/app/[role]/age-pricing/page.tsx`
- `/app/:role/appointments` — `app/app/[role]/appointments/page.tsx`
- `/app/:role/approvals` — `app/app/[role]/approvals/page.tsx`
- `/app/:role/arrivals` — `app/app/[role]/arrivals/page.tsx`
- `/app/:role/audit` — `app/app/[role]/audit/page.tsx`
- `/app/:role/book` — `app/app/[role]/book/page.tsx`
- `/app/:role/bookings` — `app/app/[role]/bookings/page.tsx`
- `/app/:role/branches` — `app/app/[role]/branches/page.tsx`
- `/app/:role/calendar-settings` — `app/app/[role]/calendar-settings/page.tsx`
- `/app/:role/calendar` — `app/app/[role]/calendar/page.tsx`
- `/app/:role/cash` — `app/app/[role]/cash/page.tsx`
- `/app/:role/check-in-qr` — `app/app/[role]/check-in-qr/page.tsx`
- `/app/:role/commissions` — `app/app/[role]/commissions/page.tsx`
- `/app/:role/customer-feed` — `app/app/[role]/customer-feed/page.tsx`
- `/app/:role/customers/:id` — `app/app/[role]/customers/[id]/page.tsx`
- `/app/:role/customers` — `app/app/[role]/customers/page.tsx`
- `/app/:role/discounts` — `app/app/[role]/discounts/page.tsx`
- `/app/:role/family` — `app/app/[role]/family/page.tsx`
- `/app/:role/followups` — `app/app/[role]/followups/page.tsx`
- `/app/:role/gallery` — `app/app/[role]/gallery/page.tsx`
- `/app/:role/handover` — `app/app/[role]/handover/page.tsx`
- `/app/:role/history` — `app/app/[role]/history/page.tsx`
- `/app/:role/hours` — `app/app/[role]/hours/page.tsx`
- `/app/:role/loyalty-settings` — `app/app/[role]/loyalty-settings/page.tsx`
- `/app/:role/notifications` — `app/app/[role]/notifications/page.tsx`
- `/app/:role` — `app/app/[role]/page.tsx`
- `/app/:role/performance` — `app/app/[role]/performance/page.tsx`
- `/app/:role/policies` — `app/app/[role]/policies/page.tsx`
- `/app/:role/profile` — `app/app/[role]/profile/page.tsx`
- `/app/:role/queue` — `app/app/[role]/queue/page.tsx`
- `/app/:role/receipts/:id` — `app/app/[role]/receipts/[id]/page.tsx`
- `/app/:role/replacements` — `app/app/[role]/replacements/page.tsx`
- `/app/:role/reports` — `app/app/[role]/reports/page.tsx`
- `/app/:role/requests` — `app/app/[role]/requests/page.tsx`
- `/app/:role/reviews` — `app/app/[role]/reviews/page.tsx`
- `/app/:role/rewards` — `app/app/[role]/rewards/page.tsx`
- `/app/:role/schedule` — `app/app/[role]/schedule/page.tsx`
- `/app/:role/services` — `app/app/[role]/services/page.tsx`
- `/app/:role/settings` — `app/app/[role]/settings/page.tsx`
- `/app/:role/staff-transfers` — `app/app/[role]/staff-transfers/page.tsx`
- `/app/:role/team` — `app/app/[role]/team/page.tsx`
- `/app/:role/users` — `app/app/[role]/users/page.tsx`
- `/app/:role/waitlist` — `app/app/[role]/waitlist/page.tsx`
- `/app/:role/waiver-policy` — `app/app/[role]/waiver-policy/page.tsx`
- `/app/:role/walk-ins` — `app/app/[role]/walk-ins/page.tsx`
- `/app/:role/workforce-schedules` — `app/app/[role]/workforce-schedules/page.tsx`
- `/app/:role/workforce` — `app/app/[role]/workforce/page.tsx`
- `/app/admin/marketplace-notifications` — `app/app/admin/marketplace-notifications/page.tsx`
- `/app/admin/marketplace-professionals` — `app/app/admin/marketplace-professionals/page.tsx`
- `/app/admin/marketplace-reviews` — `app/app/admin/marketplace-reviews/page.tsx`
- `/app/admin/subscriptions` — `app/app/admin/subscriptions/page.tsx`
- `/app/customer/independent-bookings` — `app/app/customer/independent-bookings/page.tsx`
- `/app/notifications` — `app/app/notifications/page.tsx`
- `/app` — `app/app/page.tsx`
- `/check-in/:token` — `app/check-in/[token]/page.tsx`
- `/continue-booking/:token` — `app/continue-booking/[token]/page.tsx`
- `/e2e-mocks/professional-application` — `app/e2e-mocks/professional-application/page.tsx`
- `/forgot-password` — `app/forgot-password/page.tsx`
- `/join-as-stylist` — `app/join-as-stylist/page.tsx`
- `/login` — `app/login/page.tsx`
- `/marketplace` — `app/marketplace/page.tsx`
- `/marketplace/professionals/:id` — `app/marketplace/professionals/[id]/page.tsx`
- `/platform-owner/accounts` — `app/platform-owner/accounts/page.tsx`
- `/platform-owner/capabilities` — `app/platform-owner/capabilities/page.tsx`
- `/platform-owner` — `app/platform-owner/page.tsx`
- `/platform-owner/security-audit` — `app/platform-owner/security-audit/page.tsx`
- `/platform-owner/subscriptions` — `app/platform-owner/subscriptions/page.tsx`
- `/privacy` — `app/privacy/page.tsx`
- `/provider/billing` — `app/provider/billing/page.tsx`
- `/provider/bookings` — `app/provider/bookings/page.tsx`
- `/provider/calendar` — `app/provider/calendar/page.tsx`
- `/provider/settings` — `app/provider/settings/page.tsx`
- `/provider/setup` — `app/provider/setup/page.tsx`
- `/queue/:accessToken` — `app/queue/[accessToken]/page.tsx`
- `/reset-password` — `app/reset-password/page.tsx`
- `/signup/customer` — `app/signup/customer/page.tsx`
- `/signup` — `app/signup/page.tsx`
- `/signup/professional` — `app/signup/professional/page.tsx`
- `/terms` — `app/terms/page.tsx`
- `/welcome` — `app/welcome/page.tsx`

## 4. API route inventory (UI dependencies)

The following route handlers are present in the App Router tree. They are included because their contracts and authorization affect UI behaviour. They are not browser pages.

- `/api/admin/marketplace/applications/:applicationId` — `app/api/admin/marketplace/applications/[applicationId]/route.ts`
- `/api/admin/marketplace/verification/:verificationId` — `app/api/admin/marketplace/verification/[verificationId]/route.ts`
- `/api/marketplace/geocode` — `app/api/marketplace/geocode/route.ts`
- `/api/marketplace/portfolio/:id` — `app/api/marketplace/portfolio/[id]/route.ts`
- `/api/marketplace/professionals/:id/media/:kind` — `app/api/marketplace/professionals/[id]/media/[kind]/route.ts`
- `/api/platform-owner/global-suspension` — `app/api/platform-owner/global-suspension/route.ts`
- `/api/v1/admin/age-pricing` — `app/api/v1/admin/age-pricing/route.ts`
- `/api/v1/admin/approvals` — `app/api/v1/admin/approvals/route.ts`
- `/api/v1/admin/branch-access` — `app/api/v1/admin/branch-access/route.ts`
- `/api/v1/admin/branch-assignments` — `app/api/v1/admin/branch-assignments/route.ts`
- `/api/v1/admin/branches` — `app/api/v1/admin/branches/route.ts`
- `/api/v1/admin/broadcast` — `app/api/v1/admin/broadcast/route.ts`
- `/api/v1/admin/cash-limits` — `app/api/v1/admin/cash-limits/route.ts`
- `/api/v1/admin/commission-rules` — `app/api/v1/admin/commission-rules/route.ts`
- `/api/v1/admin/customer-feed` — `app/api/v1/admin/customer-feed/route.ts`
- `/api/v1/admin/deposit-waiver-policy` — `app/api/v1/admin/deposit-waiver-policy/route.ts`
- `/api/v1/admin/discount-rules` — `app/api/v1/admin/discount-rules/route.ts`
- `/api/v1/admin/export/audit` — `app/api/v1/admin/export/audit/route.ts`
- `/api/v1/admin/export/users` — `app/api/v1/admin/export/users/route.ts`
- `/api/v1/admin/global-suspension` — `app/api/v1/admin/global-suspension/route.ts`
- `/api/v1/admin/loyalty-settings` — `app/api/v1/admin/loyalty-settings/route.ts`
- `/api/v1/admin/policies` — `app/api/v1/admin/policies/route.ts`
- `/api/v1/admin/receptionists` — `app/api/v1/admin/receptionists/route.ts`
- `/api/v1/admin/rewards` — `app/api/v1/admin/rewards/route.ts`
- `/api/v1/admin/settings` — `app/api/v1/admin/settings/route.ts`
- `/api/v1/admin/users/:id` — `app/api/v1/admin/users/[id]/route.ts`
- `/api/v1/auth/signup` — `app/api/v1/auth/signup/route.ts`
- `/api/v1/integrations/google-calendar/callback` — `app/api/v1/integrations/google-calendar/callback/route.ts`
- `/api/v1/integrations/google-calendar/connect` — `app/api/v1/integrations/google-calendar/connect/route.ts`
- `/api/v1/integrations/google-calendar/disconnect` — `app/api/v1/integrations/google-calendar/disconnect/route.ts`
- `/api/v1/integrations/google-calendar/status` — `app/api/v1/integrations/google-calendar/status/route.ts`
- `/api/v1/integrations/google-calendar/sync` — `app/api/v1/integrations/google-calendar/sync/route.ts`
- `/api/v1/manager-requests` — `app/api/v1/manager-requests/route.ts`
- `/api/v1/manager/staff/:id/suspension` — `app/api/v1/manager/staff/[id]/suspension/route.ts`
- `/api/v1/me/family/link/respond` — `app/api/v1/me/family/link/respond/route.ts`
- `/api/v1/me/family/link` — `app/api/v1/me/family/link/route.ts`
- `/api/v1/me/family` — `app/api/v1/me/family/route.ts`
- `/api/v1/me/preferences` — `app/api/v1/me/preferences/route.ts`
- `/api/v1/me` — `app/api/v1/me/route.ts`
- `/api/v1/notifications/dispatch` — `app/api/v1/notifications/dispatch/route.ts`
- `/api/v1/notifications/preferences` — `app/api/v1/notifications/preferences/route.ts`
- `/api/v1/notifications/read` — `app/api/v1/notifications/read/route.ts`
- `/api/v1/notifications/resend/status` — `app/api/v1/notifications/resend/status/route.ts`
- `/api/v1/notifications/retry` — `app/api/v1/notifications/retry/route.ts`
- `/api/v1/notifications` — `app/api/v1/notifications/route.ts`
- `/api/v1/notifications/twilio/status` — `app/api/v1/notifications/twilio/status/route.ts`
- `/api/v1/payments/mpesa/callback` — `app/api/v1/payments/mpesa/callback/route.ts`
- `/api/v1/professionals/profile-media` — `app/api/v1/professionals/profile-media/route.ts`
- `/api/v1/professionals/setup` — `app/api/v1/professionals/setup/route.ts`
- `/api/v1/professionals/signup` — `app/api/v1/professionals/signup/route.ts`
- `/api/v1/public/booking-invites/:token/accept` — `app/api/v1/public/booking-invites/[token]/accept/route.ts`
- `/api/v1/public/check-in/:token` — `app/api/v1/public/check-in/[token]/route.ts`
- `/api/v1/public/queue/:accessToken` — `app/api/v1/public/queue/[accessToken]/route.ts`
- `/api/v1/reports/appointments` — `app/api/v1/reports/appointments/route.ts`
- `/api/v1/reports/financial` — `app/api/v1/reports/financial/route.ts`
- `/api/v1/reports/payments` — `app/api/v1/reports/payments/route.ts`
- `/api/v1/salon/appointments/:id/commission-attributions` — `app/api/v1/salon/appointments/[id]/commission-attributions/route.ts`
- `/api/v1/salon/appointments/:id/deposit-waiver` — `app/api/v1/salon/appointments/[id]/deposit-waiver/route.ts`
- `/api/v1/salon/appointments/:id/payments/balance` — `app/api/v1/salon/appointments/[id]/payments/balance/route.ts`
- `/api/v1/salon/appointments/:id/payments/cash` — `app/api/v1/salon/appointments/[id]/payments/cash/route.ts`
- `/api/v1/salon/appointments/:id/payments/mpesa` — `app/api/v1/salon/appointments/[id]/payments/mpesa/route.ts`
- `/api/v1/salon/appointments/:id/reactivate` — `app/api/v1/salon/appointments/[id]/reactivate/route.ts`
- `/api/v1/salon/appointments/:id/replacement` — `app/api/v1/salon/appointments/[id]/replacement/route.ts`
- `/api/v1/salon/appointments/:id/reschedule-slots` — `app/api/v1/salon/appointments/[id]/reschedule-slots/route.ts`
- `/api/v1/salon/appointments/:id/reschedule` — `app/api/v1/salon/appointments/[id]/reschedule/route.ts`
- `/api/v1/salon/appointments/:id` — `app/api/v1/salon/appointments/[id]/route.ts`
- `/api/v1/salon/appointments` — `app/api/v1/salon/appointments/route.ts`
- `/api/v1/salon/branches/:id/checkin-qr` — `app/api/v1/salon/branches/[id]/checkin-qr/route.ts`
- `/api/v1/salon/cash` — `app/api/v1/salon/cash/route.ts`
- `/api/v1/salon/commissions/adjustments` — `app/api/v1/salon/commissions/adjustments/route.ts`
- `/api/v1/salon/customer/favorites` — `app/api/v1/salon/customer/favorites/route.ts`
- `/api/v1/salon/customer/loyalty` — `app/api/v1/salon/customer/loyalty/route.ts`
- `/api/v1/salon/customer/referrals/claim` — `app/api/v1/salon/customer/referrals/claim/route.ts`
- `/api/v1/salon/customer/rewards` — `app/api/v1/salon/customer/rewards/route.ts`
- `/api/v1/salon/customer/tips` — `app/api/v1/salon/customer/tips/route.ts`
- `/api/v1/salon/customer/waitlist/:id/accept` — `app/api/v1/salon/customer/waitlist/[id]/accept/route.ts`
- `/api/v1/salon/customer/waitlist` — `app/api/v1/salon/customer/waitlist/route.ts`
- `/api/v1/salon/discounts/apply` — `app/api/v1/salon/discounts/apply/route.ts`
- `/api/v1/salon/followups/:id` — `app/api/v1/salon/followups/[id]/route.ts`
- `/api/v1/salon/manage/media/:id` — `app/api/v1/salon/manage/media/[id]/route.ts`
- `/api/v1/salon/manage/media` — `app/api/v1/salon/manage/media/route.ts`
- `/api/v1/salon/manage/services/:id` — `app/api/v1/salon/manage/services/[id]/route.ts`
- `/api/v1/salon/manage/services` — `app/api/v1/salon/manage/services/route.ts`
- `/api/v1/salon/manage/staff/:id` — `app/api/v1/salon/manage/staff/[id]/route.ts`
- `/api/v1/salon/payments/:id/reconcile` — `app/api/v1/salon/payments/[id]/reconcile/route.ts`
- `/api/v1/salon/payments/:id/refund` — `app/api/v1/salon/payments/[id]/refund/route.ts`
- `/api/v1/salon/pricing/quote` — `app/api/v1/salon/pricing/quote/route.ts`
- `/api/v1/salon/queue/offer/reissue` — `app/api/v1/salon/queue/offer/reissue/route.ts`
- `/api/v1/salon/queue/offer` — `app/api/v1/salon/queue/offer/route.ts`
- `/api/v1/salon/queue` — `app/api/v1/salon/queue/route.ts`
- `/api/v1/salon/reception/handovers` — `app/api/v1/salon/reception/handovers/route.ts`
- `/api/v1/salon/replacements/:id` — `app/api/v1/salon/replacements/[id]/route.ts`
- `/api/v1/salon/reviews` — `app/api/v1/salon/reviews/route.ts`
- `/api/v1/salon/rewards/:id` — `app/api/v1/salon/rewards/[id]/route.ts`
- `/api/v1/salon/services` — `app/api/v1/salon/services/route.ts`
- `/api/v1/salon/slots` — `app/api/v1/salon/slots/route.ts`
- `/api/v1/salon/staff-transfers` — `app/api/v1/salon/staff-transfers/route.ts`
- `/api/v1/salon/waitlist/:id` — `app/api/v1/salon/waitlist/[id]/route.ts`
- `/api/v1/salon/waitlist/:id/slots` — `app/api/v1/salon/waitlist/[id]/slots/route.ts`
- `/api/v1/salon/walk-ins/availability` — `app/api/v1/salon/walk-ins/availability/route.ts`
- `/api/v1/salon/walk-ins` — `app/api/v1/salon/walk-ins/route.ts`
- `/api/v1/salon/workforce-schedules` — `app/api/v1/salon/workforce-schedules/route.ts`
- `/api/v1/salon/workforce` — `app/api/v1/salon/workforce/route.ts`
- `/auth/callback` — `app/auth/callback/route.ts`

## 5. Shared component inventory

The following component source files are present under `components/`:

- `components/accept-walkin-invite.tsx`
- `components/accessibility-preferences.tsx`
- `components/admin-age-pricing.tsx`
- `components/admin-user-directory.tsx`
- `components/approvals-manager.tsx`
- `components/attendance-correction-form.tsx`
- `components/attendance-correction-requests.tsx`
- `components/attendance-dashboard-action.tsx`
- `components/auth-form.tsx`
- `components/auth/auth-layout.tsx`
- `components/auth/password-input.tsx`
- `components/bar-chart.tsx`
- `components/booking-wizard.tsx`
- `components/branch-assignments.tsx`
- `components/branch-checkin-qr-manager.tsx`
- `components/branch-manager.tsx`
- `components/break-workflow-panel.tsx`
- `components/cancel-button.tsx`
- `components/cash-expense-approvals.tsx`
- `components/cash-expense-limits.tsx`
- `components/cash-management.tsx`
- `components/commission-adjustment-decision.tsx`
- `components/commission-adjustment-form.tsx`
- `components/commission-attribution-form.tsx`
- `components/commission-payout-form.tsx`
- `components/commission-rule-form.tsx`
- `components/customer-cash-tip-form.tsx`
- `components/customer-deposit.tsx`
- `components/customer-family-manager.tsx`
- `components/customer-feed-form.tsx`
- `components/customer-feed-status.tsx`
- `components/customer-reschedule.tsx`
- `components/customer-waitlist.tsx`
- `components/deposit-waiver-action.tsx`
- `components/deposit-waiver-policy-form.tsx`
- `components/discount-apply-form.tsx`
- `components/discount-rule-create-form.tsx`
- `components/discount-rule-toggle.tsx`
- `components/early-start-review-actions.tsx`
- `components/family-account-links.tsx`
- `components/favorite-stylist-button.tsx`
- `components/financial-report-filters.tsx`
- `components/followup-actions.tsx`
- `components/global-account-controls.tsx`
- `components/google-calendar-settings.tsx`
- `components/independent-booking.tsx`
- `components/independent-customer-bookings.tsx`
- `components/independent-marketplace.tsx`
- `components/independent-notification-preferences.tsx`
- `components/independent-professional-moderation.tsx`
- `components/independent-provider-bookings.tsx`
- `components/independent-provider-settings.tsx`
- `components/independent-provider-setup.tsx`
- `components/independent-provider-trust.tsx`
- `components/independent-review-center.tsx`
- `components/independent-review-moderation.tsx`
- `components/loyalty-settings-form.tsx`
- `components/loyalty-summary.tsx`
- `components/manager-reactivate-appointment.tsx`
- `components/manager-requests.tsx`
- `components/manager-waitlist-offer.tsx`
- `components/mark-read.tsx`
- `components/media/gallery-manager.tsx`
- `components/media/image-field.tsx`
- `components/media/upload.ts`
- `components/missed-clock-in-requests.tsx`
- `components/notification-preferences.tsx`
- `components/overtime-review-actions.tsx`
- `components/payment-history.tsx`
- `components/policy-editor.tsx`
- `components/print-receipt-button.tsx`
- `components/professional-signup-form.tsx`
- `components/profile-forms.tsx`
- `components/public-check-in-form.tsx`
- `components/public-queue-status.tsx`
- `components/reception-shift-handover.tsx`
- `components/receptionist-onboarding.tsx`
- `components/record-balance-payment.tsx`
- `components/record-cash-payment.tsx`
- `components/refresh-appointments.tsx`
- `components/replacement-queue.tsx`
- `components/report-export-actions.tsx`
- `components/requests-dashboard-action.tsx`
- `components/review-form.tsx`
- `components/review-moderation-action.tsx`
- `components/reward-catalog-form.tsx`
- `components/reward-redemption-action.tsx`
- `components/rewards-marketplace.tsx`
- `components/scheduled-shift-auto-clockout.tsx`
- `components/service-manager.tsx`
- `components/settings-forms.tsx`
- `components/shell/command-menu.tsx`
- `components/shell/icons.tsx`
- `components/shell/shell.tsx`
- `components/shell/sidebar.tsx`
- `components/shell/topbar.tsx`
- `components/sign-out.tsx`
- `components/site/footer.tsx`
- `components/site/gallery-grid.tsx`
- `components/site/header.tsx`
- `components/site/photo.tsx`
- `components/staff-access-action.tsx`
- `components/staff-clock-controls.tsx`
- `components/staff-editor.tsx`
- `components/staff-queue.tsx`
- `components/staff-transfer-manager.tsx`
- `components/status-actions.tsx`
- `components/team-directory.tsx`
- `components/time-off-request-form.tsx`
- `components/time-off-review-actions.tsx`
- `components/ui/date-picker.tsx`
- `components/ui/dialog.tsx`
- `components/ui/empty-state.tsx`
- `components/ui/logo.tsx`
- `components/ui/page-header.tsx`
- `components/ui/pagination.tsx`
- `components/ui/query-error-state.tsx`
- `components/ui/skeleton.tsx`
- `components/ui/stat-card.tsx`
- `components/ui/status-badge.tsx`
- `components/ui/toast.tsx`
- `components/user-actions.tsx`
- `components/walk-in-booking-form.tsx`
- `components/workforce-ledger-action.tsx`
- `components/workforce-schedule-manager.tsx`
- `components/workspace-preference-hydrator.tsx`

## 6. Role-to-screen matrix (initial source mapping)

| User/actor | Primary entry points | Main responsibilities visible in source | Authorization source | Audit status |
|---|---|---|---|---|
| Customer | `/app/customer`, `/app/customer/book`, `/app/customer/appointments`, public Salon pages, Marketplace | Discover services/stylists, book, manage appointments, waitlist, family profiles, rewards, requests, policies, notifications | `lib/permissions.ts`, `requireRole`, customer-scoped server queries/RLS | Source partially inspected; journey review pending |
| Stylist / staff | `/app/staff` and staff role routes | Daily schedule, calendar, assigned appointments, service history, hours, attendance/overtime, requests, performance | `lib/permissions.ts`, `requireRole`, assigned appointment scope | Source partially inspected; journey review pending |
| Receptionist | `/app/receptionist` and receptionist role routes | Arrivals, calendar, appointments, waiting list, replacements, handover, customer lookup, workforce, cash collection/management | `lib/permissions.ts`; receptionist cannot reconcile branch day or approve/execute refunds | Home and calendar source inspected; full journey pending |
| Manager | `/app/manager` and management routes | Branch operations, appointments, customers, workforce, finance, reports, services, team, approvals/requests | `lib/permissions.ts`, branch-scoped session context | Navigation and permission model inspected; screens pending |
| Salon admin | `/app/admin` and admin routes | Management functions plus branches, users, age pricing, policies, settings, approvals, audit, customer engagement | `lib/permissions.ts`, admin role checks | Navigation and permission model inspected; screens pending |
| Independent professional | `/provider/*`, `/signup/professional` | Onboarding, public profile, services, locations, availability, bookings, calendar, settings, billing | Provider membership checks, authenticated Supabase session and account status | Layout, setup, calendar and booking component partially inspected |
| Platform owner | `/platform-owner/*` | Global account access, capabilities, security audit, subscription catalogue and rollout controls | `requirePlatformOwner`, MFA-gated server actions/RPCs | Key pages source inspected; visual/interaction acceptance pending |
| Public visitor | `/`, `/services`, `/gallery`, `/marketplace`, public profile, signup/login/legal pages | Discover, evaluate, register, book/check in/continue booking | Public-safe queries/RPCs, token-based public flows, auth guards where required | Home, login, signup and Marketplace profile source partially inspected |

### Role navigation details

The role navigation is centrally defined in `lib/nav.ts`:
- Customer: Home, booking, appointments, waitlist, stylist changes, requests, family, rewards, policies, notifications, profile/preferences.
- Staff: My day, schedule, calendar, appointments, replacements, history, hours, attendance/overtime, requests, performance, notifications, profile/preferences.
- Receptionist: Reception, arrivals, calendar, appointments, waitlist, replacements, handover, customers, workforce/overtime, requests, cash desk, notifications, profile/preferences.
- Manager: shared operational management navigation including arrivals, calendar, bookings, waitlist, replacements, follow-ups, QR, handover, customers, reviews, rewards, gallery, cash, discounts, commissions, services, team, transfers, workforce, performance, history, reports, requests.
- Admin: manager navigation plus branches, users, age pricing, waiver policy, policies, business settings, approvals, audit and customer engagement.

Platform owner and independent provider experiences use separate navigation/layout structures and must not be conflated with the five `Role` values in `lib/permissions.ts`.

## 7. Existing design-system assessment

### Confirmed foundations

- Palette is explicitly warm ivory/champagne/charcoal with restrained gold.
- CSS variables are centralized in `app/globals.css`; Tailwind consumes semantic variables.
- Light, explicit dark and system-preference dark variants exist.
- Typography uses Georgia/Times for display and Inter/system UI fallbacks for body text.
- Shared utility styles exist for buttons, fields, cards, labels, badges, skeletons and tables.
- Shared components include PageHeader, StatusBadge, StatCard, EmptyState, Skeleton, Dialog/ConfirmDialog, Pagination, DatePicker, QueryErrorState and ToastProvider.
- Global focus-visible styling and reduced-motion CSS are present.
- Accessibility preferences support theme, text size, contrast, reduced motion and underlined links, with account API persistence and browser fallback.
- Shared shell includes skip-to-content, role-aware sidebar, topbar, breadcrumbs, notification entry and command menu.
- Public-facing and provider workspaces do not all share the same shell; consistency across those distinct layouts needs review.

### Initial issues / risks to validate

| ID | Finding | Severity | Evidence | Required follow-up |
|---|---|---:|---|---|
| DS-01 | Design-system documentation contains historical target-branch labels that do not match the current audit branch. | Low | `docs/PHASE_C_DESIGN_SYSTEM.md`, `docs/PHASE_H_REPORTING_ACCESSIBILITY_PERFORMANCE.md` | Reconcile documentation provenance before editing it; do not assume implementation is absent. |
| DS-02 | CSS includes multiple layers of token/component overrides accumulated over time. | Medium | `app/globals.css` | Map actual computed styles and remove duplication only when regression-safe. |
| DS-03 | Provider workspace has a separate, simpler header/navigation shell rather than the main role shell. | Medium | `app/provider/layout.tsx` vs `components/shell/*` | Evaluate intentional distinction, mobile wrapping, active states and theme consistency. |
| DS-04 | Several page components use local semantic class names such as `bg-surface`, `bg-success`, `text-success`, `bg-warning`; verify token definitions and compiled output across themes. | Medium | Marketplace professional profile and other page sources | Trace Tailwind config/CSS tokens and test computed styles; do not assume undefined until confirmed. |
| DS-05 | Shared toast uses a timeout and live-region announcements; lifecycle, duplicate notices and unmount behaviour need interaction tests. | Low | `components/ui/toast.tsx` | Exercise repeated success/error messages and screen-reader announcement order. |
| DS-06 | Native dialog component sets body overflow and resets it on cleanup; overlapping dialogs and scroll restoration need tests. | Medium | `components/ui/dialog.tsx` | Test nested/overlapping dialog scenarios, Escape, backdrop, focus return and unmount. |
| DS-07 | Main workspace table wrapper permits horizontal scrolling with a minimum table width. | Medium | `app/globals.css` | Review each dense mobile table for critical-action discoverability and alternative layouts. |

## 8. Responsive-design assessment

### Source-confirmed foundations
- Shared shell uses a max-width content region and responsive page gutters.
- Sidebar includes a mobile menu/drawer path and section-based navigation.
- CSS design-system documentation specifies single-column small-screen layouts, compact tablet grids and desktop sidebar layouts.
- Table wrapper allows horizontal scrolling.
- Date picker uses touch-sized day buttons.
- Public Salon hero and professional profile include responsive layout classes.
- Reduced motion is supported.

### Not yet established
- No full viewport sweep has been performed.
- No route has yet been marked as passing at 320px, 360px, 390px, tablet, laptop and desktop.
- No screenshot-based overflow/clipping review has been completed.
- No 200% zoom/320 CSS-pixel reflow acceptance has been completed.

## 9. Accessibility assessment

### Source-confirmed foundations
- Global `:focus-visible` outline.
- Skip-to-main-content link in the authenticated role shell.
- Semantic navigation labels and breadcrumb navigation.
- Native `dialog` with labelled-by/described-by support.
- Toast live regions: assertive for errors and polite for success.
- Text-labelled status badges rather than colour-only state.
- Reduced-motion and high-contrast preferences.
- Date picker uses real buttons, disabled states and accessible day labels.
- Design documentation targets WCAG 2.2 AA.

### Outstanding verification
- Keyboard-only traversal for every role and public flow.
- Focus trap, initial focus and return focus for all dialog variants.
- Screen-reader announcements and status changes.
- Contrast calculation for every token pair and state, including dark/high-contrast themes.
- 200% zoom and 320px reflow.
- Touch target measurements on rendered screens.
- Screen-reader verification of charts, complex tables and calendar controls.

## 10. Interaction assessment

### Source-confirmed foundations
- Booking wizard is a multi-step flow: Service, Stylist, Date and time, Review.
- Booking wizard contains asynchronous loading/error/quote/busy/completion state.
- Independent Marketplace has search/filter/sort/location state and validation for price ranges.
- Independent provider setup tracks seven application sections and progress.
- Provider booking component includes action, detail-loading, busy, error and notice state.
- Shared confirmation dialog exposes busy state and blocks repeated confirmation while busy.
- Dashboard and operational screens use dedicated action components.

### Outstanding verification
- Exercise each visible control and verify its real side effect.
- Check duplicate submissions, network failures, stale data and retry behaviour.
- Verify success/error messages correspond to persisted server results.
- Verify destructive actions have appropriate confirmation and audit feedback.
- Verify filters, pagination and query state survive navigation where expected.

## 11. Screen-by-screen inspection register

All page routes in Section 3 are inventoried. The following source files have been inspected in this first pass:

| Area | Files inspected | Status |
|---|---|---|
| Global app layout and theme | `app/layout.tsx`, `app/globals.css`, `tailwind.config.ts`, `package.json` | Source inspected |
| Main role shell | `app/app/[role]/layout.tsx`, `components/shell/shell.tsx`, `sidebar.tsx`, `topbar.tsx` | Source inspected |
| Role home/dashboard | `app/app/[role]/page.tsx` | Partial source inspection; role branches need full trace |
| Navigation/permissions | `lib/nav.ts`, `lib/permissions.ts` | Source inspected |
| Shared primitives | PageHeader, Dialog, ToastProvider, DatePicker, EmptyState, accessibility preferences | Source inspected |
| Customer booking | `components/booking-wizard.tsx` | Initial source inspection |
| Public Salon | `app/(site)/page.tsx` | Initial source inspection |
| Authentication | `app/login/page.tsx`, `app/signup/page.tsx` | Initial source inspection |
| Marketplace discovery/profile | `app/marketplace/page.tsx`, `app/marketplace/professionals/[id]/page.tsx`, `components/independent-marketplace.tsx` | Initial source inspection |
| Independent provider | `app/provider/layout.tsx`, setup, calendar, `components/independent-provider-setup.tsx`, bookings component | Partial source inspection |
| Platform owner | control centre, accounts, capabilities, subscriptions, security audit | Initial source inspection |
| Admin subscription compatibility route | `app/app/admin/subscriptions/page.tsx` | Source inspected; redirects to owner route |

Every other page and component remains in the inspection queue. This table is not a claim that all page dependencies have been traced.

## 12. Visual evidence and screenshot register

**Status: NOT CAPTURED.**

The current audit session has repository source access, but no running local browser session tied to this exact checkout has been established. GitHub source files do not prove rendered visual appearance. No screenshots are fabricated or inferred from source.

Required screenshot matrix:
- Public: home, services, gallery, Marketplace search, professional profile, login, signup, booking.
- Customer: dashboard, booking wizard steps, appointments, waitlist, profile.
- Receptionist: arrivals, calendar, bookings, walk-ins, queue, cash desk, handover.
- Manager: dashboard, calendar, workforce, team, finance, reports.
- Stylist: My day, schedule, appointment details, attendance.
- Admin: users, branches, policies, approvals, audit, settings.
- Independent provider: setup, profile, calendar, bookings, settings, billing.
- Platform owner: control centre, accounts, capabilities, security audit, subscriptions.
- Each representative screen: mobile, tablet, desktop; light, dark and system themes.

## 13. Prioritized improvement recommendations (provisional)

1. Complete the screen-by-screen source and dependency review before changing any UI.
2. Establish a local browser session for the exact approved branch and capture baseline screenshots.
3. Validate token definitions and computed styles across all three theme modes; reconcile documentation drift.
4. Review navigation parity and active-state behaviour across the main role shell, provider shell, public site and platform-owner area.
5. Audit mobile data density for calendars, queues, tables, cash and reports; preserve critical actions.
6. Complete accessibility interaction tests for dialogs, date pickers, menus, toasts, tables and charts.
7. Test the complete customer booking and independent professional onboarding/booking journeys against real server behaviour.
8. Review role dashboards for metric correctness, decision usefulness and branch scoping.
9. Only then produce a component-level remediation plan and implement in small, verified batches.

## 14. Explicit non-goals and safeguards

- No database schema changes or migrations.
- No live data writes or production data changes.
- No M-Pesa activation.
- No subscription enforcement activation or plan/price seeding.
- No production deployment, branch merge, secret changes or environment changes.
- No weakening of authentication, authorization, RLS, business rules or audit trails.
- No mock replacement of existing real functionality.
- No wholesale template replacement.

## 15. Audit completion gates

| Gate | Required evidence | Status |
|---|---|---|
| Branch and commit baseline | Exact branch ref and SHA | Complete |
| Complete route inventory | Recursive tree of all page files and API route handlers | Complete |
| Component inventory | All component source paths listed | Complete |
| Role matrix | Navigation and permission source mapped | Initial; screen-level mapping pending |
| Every screen source review | Page, dependencies, data, actions and authorization inspected | In progress |
| Design-system audit | Tokens, theme logic and shared primitives inspected | Initial source pass complete |
| Responsive audit | Actual viewport screenshots and interaction checks | Pending |
| Accessibility audit | Automated/manual keyboard, screen-reader, contrast and zoom checks | Pending |
| Visual screenshots | Before screenshots for representative/all relevant routes | Pending |
| Improvement register | Each issue linked to files, severity, remediation and verification | Provisional findings only |
| Final audit acceptance | All routes reviewed and unresolved issues explicitly recorded | Pending |

**Next sequence:** continue exhaustive page-by-page source review in route batches, beginning with the customer booking and authentication journey, then receptionist/manager/staff, admin, Marketplace/provider and platform-owner flows. Establish the exact local runtime and browser baseline before any visual redesign.
