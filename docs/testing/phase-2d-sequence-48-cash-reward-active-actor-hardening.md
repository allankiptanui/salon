# Sequence 48 — cash and reward administrative actor hardening

**Branch:** `feature/independent-marketplace-booking`  
**Supabase project:** Lilland Salon (`tqcrorcnawcdlvscztfr`)

## Scope reviewed

Read-only inspection of customer loyalty/referral award, reward redemption and review, commission attribution, dashboard metrics, queue-position reads, cash drawer/expense approval, cash refund approval, manager request updates and rate-limit functions.

## Review findings

- Loyalty/referral accrual is a trigger writer. It uses unique source/reference keys and transactional balance updates, so repeated appointment updates do not duplicate the same award. Earned points are a protected customer obligation; no subscription gate was introduced.
- Commission attribution already checks an active manager/admin/owner profile, locks the appointment, validates manager branch assignment, checks staff/service eligibility and caps attribution at the appointment gross amount.
- Reward redemption is service-role-only. It locks the reward catalogue row and customer loyalty account, checks active salon-customer linkage, stock and points, then creates redemption/debit/transaction/notification atomically. No direct authenticated/anon EXECUTE is granted.
- Reward review was service-role-only and row-locked, but checked only active salon membership. It did not independently reject a suspended or soft-deleted reviewer profile.
- Cash drawer-open and cash-expense request decision RPCs were service-role-only, locked the pending request and enforced self-approval and manager branch rules. They also checked membership role without independently checking profile suspension/deletion for admin actors.
- Other cash paths already use `cash_actor_can_access_branch` or `has_salon_membership`, which enforce active profiles. Cash refund approval and manager-request updates retain these checks.
- Dashboard metrics RPCs are service-role-only. Salon/branch variants scope data to the passed salon and manager branch assignments. Their route-level caller uses `getSession()`, which rejects suspended/deleted profiles; these read-only functions were not changed in this sequence.
- Queue-position lookup is service-role-only and returns positions only for requested waiting entries within the supplied salon. Rate-limit consumption is a service-role-only atomic upsert; cleanup is service-role-only maintenance.

## Remediation applied

Applied migration `cash_reward_writer_active_actor_guard_v1` (version `20261220120905`) to the existing Supabase project. It replaces these three functions in place:

1. `decide_cash_drawer_open_request_for_salon`
2. `decide_cash_expense_request_for_salon`
3. `review_customer_reward_redemption_for_salon`

Each now requires a matching `public.profiles` row with both `suspended_at` and `deleted_at` null before checking the existing salon role. The functions now use an empty `search_path` with schema-qualified table/function references.

Existing manager/admin/owner role rules, manager branch assignment checks, self-approval protection, row locks, cash balance checks, loyalty point return, notifications and audit writes are preserved. Execution remains revoked from `PUBLIC`, `anon` and `authenticated`, and granted to `service_role` only.

Added `tests/cash-reward-active-actor.test.ts` for active-profile predicates, role/branch scope, transactional side effects, empty search paths and service-role-only execution.

## Live verification and acceptance limits

- Migration history records version `20261220120905`.
- Catalog verification confirms all three functions remain SECURITY DEFINER, have an empty search path, deny anon/authenticated EXECUTE and grant service_role EXECUTE only.
- CI run #3496 passed dependency audit, type check, lint, unit tests, production build and anonymous/mock browser acceptance.
- No cash drawer, cash expense, reward redemption, loyalty, notification or audit rows were created or changed by verification.
- Dedicated suspended-admin/manager identities are unavailable, so authenticated denial tests were not run against live data. Source-contract regression tests and CI are the available acceptance evidence.
- No real cash action, reward action or customer message was triggered.

## Boundaries retained

No payment, refund, commission, provider, subscription, feature-classification, enforcement, M-Pesa, cron, deployment, merge or branch-creation action occurred. Subscription enforcement remains disabled; M-Pesa remains reserved/inactive.

**Result:** Three service-role administrative writers now independently reject suspended/deleted actors. Post-migration catalog verification is complete; CI run #3539 passed dependency audit, type check, lint, unit tests, production build and anonymous/mock browser acceptance.
