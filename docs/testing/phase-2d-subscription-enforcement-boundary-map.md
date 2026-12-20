# Phase 2D — Sequence 12: subscription feature enforcement boundary map

**Status:** Read-only application audit.  
**Branch:** `feature/independent-marketplace-booking`  
**Commercial enforcement:** Disabled; no feature classifications approved.

## 1. Scope and audit method

Reviewed the current branch's application route inventory, provider workspace pages, subscription modules and representative API handlers for bookings, service/staff administration, workforce, cash, refunds, reports, notification dispatch, rewards, discounts, queue/slots and independent-professional setup.

This is a boundary map for future implementation, not a claim that every database function has been exhaustively re-audited. Database functions and RLS remain the authoritative enforcement boundary for sensitive writes. API/UI checks alone are insufficient.

## 2. Capability and boundary inventory

| Capability family | Current application surfaces | Enforcement boundary to use later | Sequence 12 disposition |
|---|---|---|---|
| Provider identity, onboarding and setup | `/provider/setup`; `/api/v1/professionals/signup`, `/setup`, `/profile-media`; marketplace application/verification APIs | Authenticated provider membership, owner role for provider configuration, application/verification state; database checks for writes | Keep onboarding and account recovery accessible; never gate application submission or verification behind an active paid subscription |
| Public discovery and provider profile | `/marketplace`, professional profile pages; geocode, portfolio and professional-media APIs | Public visibility/moderation predicates and consent checks; provider ownership for profile/media mutations | Public discovery is a marketplace acquisition surface; no subscription restriction approved |
| Customer booking and availability | Salon appointment, slot, reschedule, walk-in, waitlist and queue APIs; independent booking pages and booking-invite acceptance | Server-resolved provider/branch context; booking RPCs with availability, idempotency, tenant and lifecycle validation | Preserve core booking, availability, cancellation, rescheduling and completion. Do not put a paid gate in front of an already accepted customer booking |
| Service catalogue and provider team | Salon service and staff-management APIs; independent professional services in setup | Existing owner/manager role checks, branch scope and database mutation functions | Potential commercial capacity dimensions (e.g. additional active staff or services) are candidates only; no classification assigned |
| Workforce and attendance | `/api/v1/salon/workforce`, `workforce-schedules`; workforce UI and ledger actions | Authenticated staff identity, branch/role checks and atomic attendance/workforce RPCs | Preserve clocking, breaks, attendance corrections, approved overtime and existing workforce records; no paid classification assigned |
| Payments, refunds and reconciliation | Appointment cash/balance/M-Pesa routes, payment reconciliation/refund, pricing quote and payment availability | Payment intent/ledger RPCs, provider/branch ownership, idempotency, reconciliation and refund authorization | Existing customer payment completion and historical payment access must not be subscription-gated. M-Pesa remains separately disabled |
| Cash operations and branch finance | `/api/v1/salon/cash`, admin cash limits, drawer/expense/refund/reconciliation workflows | Cash workflow RPCs, manager/admin approval rules, branch scope and immutable audit evidence | Preserve core cash custody, reconciliation and refund controls; no commercial classification assigned |
| Reports and exports | Appointment, financial and payment reports; report export UI; admin audit/user exports | Server-side role/branch authorization, export-specific audit logging and bounded queries | Advanced analytics/export could be considered for a future paid tier, but core financial statements and records needed for operations/compliance must remain accessible; no decision made |
| Notifications and customer consent | Notification preferences/read/retry/dispatch APIs; independent booking outbox and delivery jobs | Consent/preferences, delivery-job claim RPCs, webhook signature/idempotency, provider credentials and service-role-only worker paths | Essential booking confirmations, cancellation and reminder delivery must not be disabled as a subscription penalty. Marketing/broadcast volume could be metered only after separate consent and reliability review |
| Loyalty, referrals, discounts and rewards | Customer loyalty/referral/reward APIs, reward catalogue/redemption, discount application and admin settings | Customer identity, salon scope, atomic redemption/discount RPCs, manager/admin policy checks | Marketing enhancements may be future paid candidates; do not disable already-earned rewards, referral balances or valid redemptions through subscription expiry |
| Integrations and optional extensions | Google Calendar connect/status/sync; notification provider adapters | OAuth ownership, encrypted credentials, provider configuration and callback validation | Optional integrations may be candidates for plan differentiation, but existing calendar data and appointments must remain intact |
| Platform administration and owner control plane | `/app/admin/subscriptions`, `/platform-owner` and owner publication actions | Platform-admin draft preparation; explicit platform-owner principal + AAL2 + database authorization for publication | Never treat tenant subscription status as authority over Lilland platform administration. Owner-only commercial controls remain separate |

## 3. Routes and operations that require special treatment

### Customer and booking continuity

The route inventory includes booking creation, availability, appointment status, rescheduling, walk-in conversion, queue offers, waitlist acceptance and public booking-invite acceptance. These are not interchangeable with provider marketing features. A future suspension or expired subscription must not silently strand an already-confirmed appointment, suppress a customer cancellation/refund path, or prevent a provider from completing paid work and reconciling its payment.

If a provider's ability to accept *new* bookings is ever restricted, it must be an explicit owner-approved lifecycle policy with advance customer-facing handling, existing-booking continuity and an auditable effective date—not a generic feature-flag denial.

### Financial records and payment flows

Cash, payments, refunds, reconciliation, commission attribution and customer tips are operational/financial records. A plan change cannot delete or conceal historic financial data or prevent legitimate reconciliation and refund handling. Subscription billing must remain a separate ledger from salon customer payments.

### Notifications

The dispatch endpoints are worker/callback surfaces, not ordinary feature UI. They mutate delivery jobs and depend on claim/idempotency logic and service credentials. They must not be wrapped in provider-facing entitlement checks that can interrupt queued booking notifications. Marketing broadcasts and optional campaigns are distinct candidate capabilities and require consent and rate/usage design.

### Marketplace and independent professionals

The marketplace's public discovery, profile visibility, verification, professional onboarding and booking paths serve both customer acquisition and provider participation. A future paid plan may differentiate optional tools or capacity, but must not make public safety/verification controls or customer access dependent on a provider's subscription.

## 4. Potential metering dimensions — not approved classifications

The following are examples of dimensions that could be measured after the owner approves the commercial model. They are **not** marked paid or metered in code:

- Active staff seats or additional provider team members.
- Additional branches or service catalogue capacity.
- Monthly booking volume above an agreed included allowance.
- Optional analytics depth, custom reports or bulk exports.
- Marketing broadcast volume, excluding essential transactional messages.
- Optional integrations or enhanced marketplace promotion.

No limits, prices, quotas, trial terms, grace periods or grandfathering rules are proposed in this audit.

## 5. Required technical enforcement pattern

When commercial classifications are approved, enforcement must follow this order:

1. Resolve the provider account from authenticated server context and verify active membership/role.
2. Call the shared server-side entitlement resolver; do not trust browser feature flags or caller-supplied provider IDs without membership validation.
3. Apply policy at the server action/API boundary for early feedback.
4. For metered operations, reserve/increment usage atomically in the same database transaction as the protected write, with idempotency and concurrency control.
5. Where direct RPC/table access could bypass the application, enforce the same policy inside the database mutation function or through a narrowly scoped database authorization primitive.
6. Keep read access to historic records, customer service, payment completion, refunds, reconciliation and statutory/audit records available according to existing role/tenant policies.
7. Emit an audit event for owner policy changes and time-bounded provider exceptions.
8. Test salon and independent-provider tenants, owner/admin/manager/staff/customer roles, expired/grace/paused states, concurrency, retries and rollback before any enforcement rollout.

## 6. Known gaps and exclusions

- The new entitlement resolver is not yet wired into any existing API or server action.
- The feature registry remains empty and classifies every unknown key as `unclassified`.
- No central enforcement policy table or owner enforcement switch exists.
- No atomic usage reservation/increment RPC exists.
- The current branch API route inventory has no inventory-specific API routes; inventory must be separately mapped when its implementation is integrated.
- Existing route-level authorization and database functions still require dedicated security review before each protected capability is connected to the resolver.

## 7. Sequence 12 outcome

Audit/documentation only. No feature was classified as baseline, paid or metered. No route, RPC, trigger, RLS policy, database table, subscription, payment, provider entitlement or customer access was changed. Enforcement remains hard-disabled in the feature-policy module. No merge or deployment was authorized.
