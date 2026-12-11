# Phase 2 Financial, Discount and Notification Implementation

**Branch:** `phase-2-payment-completion`  
**Database:** Existing Supabase project `tqcrorcnawcdlvscztfr`  
**Deployment:** No Vercel deployment, merge or production promotion  
**M-Pesa:** Deliberately untouched and still reserved for the final phase

## 1. Discount authorization

Implemented:
- Admins configure discount rules scoped to a salon, optional branch and optional service.
- Rules support percentage or fixed-KES amounts, maximum amount caps, start/end dates and active/inactive state.
- Managers and admins can apply only an eligible rule to an unpaid pending/confirmed appointment.
- Managers are checked against their assigned branch in the database function; admins are salon-wide.
- A required reason, actor, branch, appointment, immutable rule snapshot, gross value, discount value and net value are stored in `appointment_discounts`.
- One discount per appointment; stacking is disabled.
- Idempotency keys prevent duplicate applications.
- A successful payment, expired/inactive/out-of-scope rule, cancelled/completed appointment, zero-net discount or duplicate application is rejected.
- Appointment `price` is updated to the net payable amount; `gross_price` and `discount_amount` preserve the original financial basis.
- Booking cards and a dedicated Discounts portal expose the workflow. Admins can deactivate/reactivate rules.
- Deposit waiver amount is now snapshotted for new waivers, so reports can distinguish a waiver from a collection. Older waivers remain marked as historical amount unavailable rather than being backfilled with a guessed value.

## 2. All-channel notification delivery

Implemented:
- In-app notifications remain the primary in-product channel.
- Users can independently opt in to transactional and marketing email, SMS and WhatsApp.
- Broadcast notifications are classified as marketing; external broadcast delivery therefore requires explicit marketing consent.
- A database trigger creates one idempotent external job per notification/channel where consent exists.
- A queue-claim RPC uses row locking and `SKIP LOCKED`, increments attempts and leases jobs to prevent concurrent workers from processing the same row.
- A server-only dispatch endpoint supports Resend email and Twilio SMS/WhatsApp adapters.
- Retry backoff, maximum attempts, safe failure reasons, missing-provider handling and administrator retry are implemented.
- Twilio callbacks validate `X-Twilio-Signature` and can move accepted messages from `sent` to `delivered` or `failed`.
- Receptionists now have access to their own in-app notification page and channel preferences.

Operational dependencies not yet configured:
- Resend sender/API key, Twilio SMS and WhatsApp senders/credentials, callback URL, and `NOTIFICATION_DISPATCH_SECRET`.
- A trusted scheduler/operator must call the dispatch endpoint. No scheduler or external provider has been activated in this pass.
- Resend requests include the delivery-job idempotency key. Twilio does not provide an exactly-once guarantee in this implementation; provider dispatch is therefore at-least-once across a worker crash/retry boundary.
- A provider accepting a message is recorded as `sent`, not `delivered`. Twilio delivery callbacks are required for the delivered state; Resend webhook delivery confirmation is not yet implemented.

See [notification provider setup](./PHASE_2_NOTIFICATION_PROVIDER_SETUP.md).

## 3. Custom financial reporting

Implemented a management-only `GET /api/v1/reports/financial` export with:
- Custom start/end dates (maximum 366 days).
- Branch, stylist, service, payment provider/method, payment status and transaction-type filters.
- Role scope: managers can report only on assigned branches; admins can select all active branches.
- Source ledgers: appointments, successful/pending/failed/refunded payments, cash drawer movements, daily cash reconciliations, tips, commission accruals, commission adjustments/reversals, discount applications and deposit waivers.
- Outstanding appointment balances calculated against successful payments.
- CSV export, printable HTML suitable for browser Save as PDF, and a custom summary PNG from the printable report.
- Audit event with the selected filters, period, row count and summary totals.
- Cash payment collections are distinguished from cash-drawer movements; payment rows are not double-counted as drawer entries.
- Historical deposit waivers with no amount snapshot are explicitly marked as unavailable rather than estimated.

The existing management reports page now exposes the custom filters and export actions. Full numerical reconciliation against every source ledger and authenticated role tests remain acceptance gates.

## 4. Per-service commissions and edge cases

Implemented:
- Commission ledger rows now preserve service id, gross basis, discount allocation, net basis and an immutable snapshot of the applied rule.
- Rule precedence is branch+service, service-only, branch-only, then salon-wide; within the same scope, the latest effective rule wins.
- Commission percentage calculations use the net service basis after discounts; fixed commissions are capped at that net basis.
- Payouts and recoveries are separately recorded with method/reference and appear in custom financial exports.
- Service-level attribution records support multiple service/stylist allocations within one appointment. The completion trigger requires allocations to total the appointment gross value when split attribution is present.
- Discount allocation is prorated across attributed services.
- Commission accrual is protected by unique attribution keys and remains separate from adjustment/reversal entries.
- Manager/admin users can record a service split before completion; active staff and staff-service eligibility are validated server-side.
- Managers can request adjustments and reversals in assigned branches; a different manager or administrator must approve/reject, and no requester can self-approve.
- Admins can approve/reject and mark approved adjustments paid with a required method and payout reference.
- A dedicated payout/recovery ledger stores staff, branch, appointment/service, amount, direction, method, reference, actor, timestamp and idempotency key. Repeated payout requests return the original payout for the same ledger item even if a client retries with a new key; reusing one key for a different target is rejected. Cash payouts/recoveries also create a branch cash-drawer movement and require an open drawer; bank/other payouts remain separate from drawer cash.
- Reversals are negative, idempotent and cannot exceed the remaining original accrued commission.
- Adjustment actions create audit entries and notify the affected stylist.

No commission rates were invented or changed. The existing configured rule is retained. M-Pesa is intentionally not offered as a payout method in this pre-M-Pesa stage.

## 5. Database and security verification

Migrations applied successfully:
- `20261207210000_phase2_discounts_notifications_commission_reporting`
- `20261207220000_fix_commission_attribution_staff_service_lookup`
- `20261207221000_commission_adjustment_no_self_approval`
- `20261207222000_snapshot_deposit_waiver_amount`
- `20261207223000_classify_broadcasts_as_marketing`
- `20261207224000_cap_fixed_commission_at_net_basis`

Read-only verification confirmed:
- All five new financial/consent tables have RLS enabled.
- `anon` and `authenticated` have no direct table privileges on those new tables.
- The four privileged RPCs are executable by `service_role`, not by `anon` or `authenticated`.
- Existing commission rows satisfy the new gross/discount/net basis invariant (zero invalid rows).
- At the verification snapshot, existing counts were 11 appointments, 3 payment rows, 1 commission ledger row, 0 notification delivery jobs and 0 discount applications. The migration itself did not rewrite existing payment/appointment records; the new amount fields remain null for historical waivers.

## 6. Verification still required

- GitHub Actions CI run 1536 passed on application commit c1c2917b132b6d35f0a155f55f7b9b923348205a: dependency audit high-severity gate, TypeScript typecheck, lint, unit tests and production build all succeeded. The audit still reports five moderate ESLint dependency-chain advisories; no high-severity audit gate failed.
- Execute authenticated API/UI tests for manager branch boundaries, admin scope, discount rejection cases, idempotency, commission split allocation, reversals, payout transitions and report filters.
- Run a rollback-only DB acceptance test for the new discount, attribution, commission adjustment and notification queue functions. This was not executed in this pass.
- Configure test provider credentials and a trusted scheduler; verify email/SMS/WhatsApp with consenting test recipients and confirm provider callbacks.
- Test report totals against appointment, payment, cash drawer, refund, tip and commission source ledgers.
- Confirm the external notification delivery retry/monitoring operations and Resend webhook delivery state.
- Complete all other Phase 2 steps 1–7 acceptance gates before starting M-Pesa.

## Guardrails retained

- All source changes are confined to `phase-2-payment-completion`.
- `main` was not modified or merged.
- No Vercel deployment or production promotion was performed.
- No M-Pesa sandbox or production integration was started.
- No production appointment, payment or commission record was intentionally edited for testing.

### Additional commission hardening — 2026-12-07
- Fixed commission amounts are capped at the discounted net service basis.
- Split-service discount apportionment uses largest-remainder rounding, so the sum of allocated discounts exactly equals the appointment discount even when there are three or more service/stylist splits.
- A requester cannot approve or reject their own commission adjustment; an independent manager/admin reviewer is required. Admin payout remains a separate step.
- Added pure unit tests for fixed-commission caps and exact split allocation.
- Additional migrations applied: `20261207225000_exact_split_commission_discount_allocation`, `20261207230000_commission_payout_reconciliation_ledger` and `20261207231000_cash_commission_payout_drawer_entries` and `20261207232000_commission_payout_idempotency` and `20261207233000_commission_payout_target_idempotency`.
- Read-only database verification confirms the active trigger includes exact split allocation and fixed commission cap; zero existing commission rows violate the gross/discount/net invariant.

### Commission payout reconciliation — 2026-12-07
- Added an RLS-protected payout ledger for approved commission and adjustment amounts, with payout/recovery direction, cash/bank/other method, external reference, actor, timestamp and idempotency key.
- Original commission and adjustment rows now link to the payout record and preserve who marked them paid.
- Cash payouts/recoveries require an open branch drawer and create an idempotent cash-drawer expense/adjustment movement. Bank/other settlements remain separate from drawer cash.
- M-Pesa payout method is intentionally unavailable until the final M-Pesa stage.
- Read-only verification confirmed payout table RLS, no direct anon/authenticated table privileges and service-role-only payout RPC execution.


## Security follow-up — notification trigger RPC

The Supabase security advisor identified that PostgreSQL's notification enqueue trigger function was still executable as a direct RPC by `anon` and `authenticated`. This was unnecessary because PostgreSQL invokes trigger functions through the trigger mechanism. Added and applied migration `20261207131500_revoke_notification_trigger_rpc` to revoke direct execution from `PUBLIC`, `anon` and `authenticated`.

Verification:
- No public-schema `SECURITY DEFINER` function remains executable by `anon` or `authenticated` in the privilege scan.
- The notification trigger remains installed.
- A rollback-only notification insert successfully invoked the trigger after the revoke.
- Follow-up counts confirmed zero persisted test notifications and zero persisted delivery jobs.


## Financial reconciliation hardening — 2026-12-07

- Corrected custom report classification so a fully refunded payment is counted in the refund column and is **not** also counted as a successful collection or cash drawer receipt.
- Added unit tests for successful cash, refunded cash, and failed/pending payment classification.
- Added migration `20261207133000_exact_commission_discount_allocation`: split-service discount allocation now uses a deterministic largest-remainder method so per-service discount shares sum exactly to the appointment discount. Fixed-KES commission amounts are capped at the net service basis.
- Verified the database function contains the exact allocation and fixed-commission cap.
- Verified a 333/333/334 split with a KES 100 discount allocates 33/33/34, totalling exactly KES 100.
- Rechecked the existing commission ledger: one existing row, zero gross/discount/net invariant violations. No existing ledger rows were rewritten by this migration.


## Resend delivery callbacks

- Added `POST /api/v1/notifications/resend/status` for Resend delivery lifecycle callbacks.
- Implemented raw-body Svix signature verification with constant-time comparison and a five-minute timestamp tolerance; multiple active v1 signatures are supported for secret rotation.
- Delivered events update the matching email job to `delivered`; delayed events retain `sent`; bounce/complaint/failure events mark it failed.
- Hard bounces and spam complaints suppress future transactional and marketing email for that user, without changing SMS/WhatsApp consent.
- Added unit tests for valid signatures, modified bodies, stale timestamps, signature rotation and missing/malformed inputs.
- Live callback delivery still requires Resend credentials, a configured webhook endpoint and `RESEND_WEBHOOK_SECRET`.


## Authenticated acceptance and report reconciliation update — 2026-12-07

- Corrected outstanding receivables so cancelled and no-show appointments are excluded unless a separate no-show charge policy is introduced. Pending/confirmed/active/completed balances subtract only successful payments and never become negative.
- Added unit regression coverage for cancelled/no-show exclusion, active/completed outstanding balances, successful payment deduction and overpayment clamping.
- Applied and committed `20261207190000_branch_scoped_appointment_rls`: managers and receptionists can read appointments only in actively assigned branches at the database layer; staff and customers remain limited to their own appointments; owners/admins retain salon-wide read access.
- Verified the current manager's active Main Branch assignment is allowed and inactive Rongai assignment is denied by the branch predicate. The helper is not executable by `anon`; authenticated role execution is granted.
- GitHub Actions CI run 1580 passed the financial-report fix; run 1582 passed the RLS migration commit (dependency audit, TypeScript, lint, unit tests and production build).
- Disposable authenticated accounts were not created. The connected Supabase tools do not expose Auth Admin create/delete operations, and the attempt to create users by direct SQL was blocked. No test users or fixture appointments were persisted. A direct `SET ROLE authenticated` SELECT against `appointments` returned permission denied because browser roles have no SELECT grant on this server-managed table; this is the current least-privilege boundary. Full sign-in/API/UI acceptance remains pending until a supported Auth Admin path and authenticated HTTP test runner are available.
- No production deployment, merge to `main`, or M-Pesa work was performed.
