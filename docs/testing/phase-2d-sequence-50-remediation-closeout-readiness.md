# Phase 2D Sequence 50 — remediation closeout and readiness gate

**Branch:** `feature/independent-marketplace-booking`  
**CI:** run #3501 passed on the code/test revision before this documentation-only closeout.  
**Production status:** not deployed; no merge or production release.

## Completed remediation sequence

The following work is now represented in the canonical manifest and individual reports. Sequences 45 and 49 were read-only review/reconciliation steps; the final code/test revision through Sequence 53 passed CI run #3539:

- Sequence 38 — independent notification retry authorization: exact provider-account owner/admin authorization and atomic requeue/audit.
- Sequence 39 — commission adjustment/payout idempotency: changed replay payloads now conflict; payout target scope is checked.
- Sequence 40 — salon booking idempotency: customer/key replay checks the material booking payload and serializes concurrent requests.
- Sequences 41–46 — QR/balance-payment boundaries, guest booking/M-Pesa replay, appointment discount idempotency, branch assignment concurrency, appointment status/reschedule/hold review, and M-Pesa callback inbox first-payload integrity.
- Sequence 47 — appointment SELECT RLS now requires an active, non-suspended, non-deleted profile for every role path; the manager/receptionist branch helper enforces the same.
- Sequence 48 — cash drawer-open approval, cash-expense approval and reward-redemption review now independently reject suspended/deleted administrative actors.
- Sequence 49 — invoice-line/payment parent locks, provider/plan/version subscription-creation locks, and draft-feature/publication serialization.
- Sequence 51 — active-profile guards for independent-provider metadata and Storage writes (20 metadata policies and 4 Storage write policies).
- Sequence 52 — reviewed the 13 residual helper/RPC signatures and added active-profile validation to salon staff management.
- Sequence 53 — scheduled clock-out now preserves active appointments and records actual service end; early-start transition revalidates active staff membership/profile/branch.
- Sequence 54 — approved portfolio content is frozen after approval until it is submitted for re-moderation.
- Sequence 55 — the private reschedule trigger helper no longer inherits PUBLIC EXECUTE; trigger behavior remains intact.
- Sequence 56 — public marketplace location search and nearby ranking honor provider location visibility and avoid private exact-address ranking.
- Sequence 57 — public reputation read SECURITY DEFINER functions use empty search paths without changing public grants.
- Sequence 58 — 14 independent booking/review SECURITY DEFINER functions use empty search paths with their existing grants preserved.
- Sequence 59 — the private marketplace profile helper is no longer directly executable by anon/authenticated; public wrappers remain available.
- Sequence 60 — salon-wide gallery operations are owner/admin only; service/staff media writes use an atomic branch-scoped database writer.

All relevant forward-only migrations are applied to the existing Lilland Salon Supabase project and mirrored in the repository. No local database was used.

## Verified current state

- API route manifest: 102 of 102 route handlers represented, no missing/duplicate handler paths. The original targeted 91-signature body inventory is reviewed (91/91; zero estimated unreviewed signatures). The current route set contains 91 distinct RPC names and 92 exact signatures, including the new salon media writer RPC; all are represented in the targeted review ledger.
- Feature records: 22; every classification remains `unclassified`.
- Subscription plans, plan versions, provider subscriptions, invoices and subscription payments: all zero.
- Rollout draft: `compatibility`, 0% pilot, 1440-minute monitoring window, empty cohort.
- Enforcement: disabled; readiness gate: blocked.
- Active pg_cron jobs: only scheduled-shift auto-clockout and approved early-start transition. No subscription billing/enforcement or booking-reminder/notification-dispatch job is active.
- M-Pesa initiation remains disabled/reserved. No actual SMS, email or WhatsApp message was sent.

## CI evidence

CI passed for Sequences 51–58 and 60, including the Sequence 53 workforce safeguards and Sequence 60 media writer. Sequence 59's private profile-helper ACL CI passed in run #3614. Latest completed relevant passes include run #3597 for Sequence 58 and run #3594 for Sequence 60. The configured checks include dependency audit, type check, lint, unit tests, production build and anonymous/mock browser acceptance.
- high-severity dependency audit
- type check
- lint
- unit tests
- production build
- anonymous/mock browser acceptance

The CI does not constitute authenticated owner, provider, customer or suspended-session acceptance.

## Remaining release blockers

1. Trigger linkage has a catalog-level inventory (91 public and 11 Storage triggers); all current Storage buckets and five object policies are mapped. Profile-media compare-and-swap is implemented; its first CI attempts exposed test-harness issues, corrected in the latest commit with rerun queued. Qualification privacy and verification-document access were checked against live RLS, grants, trigger and route controls. Indirect worker/helper call chains and PostgREST exposed-schema configuration are not exhaustively verified.
2. Dedicated isolated identities are still unavailable for authenticated platform-owner AAL2 acceptance, non-owner direct-RPC denial, provider cross-tenant isolation, and suspended-profile RLS tests.
3. Concurrent booking, invoice/payment and callback replay acceptance needs an isolated test database; source-contract tests and live catalog inspection are not substitutes.
4. Commercial feature classifications, pricing and rollout/rollback policy remain intentionally undecided. Do not enable subscription enforcement until the owner-approved feature map, cohort semantics, monitoring, rollback and acceptance gates are complete.
5. Supabase security advisor still reports existing project-wide warnings (RLS-enabled tables with no policies, intentional public marketplace SECURITY DEFINER reads, authenticated SECURITY DEFINER functions with explicit authorization checks, and leaked-password protection disabled). These were reviewed by category; no blanket grants or Auth settings were changed.

## Final disposition

**Sequences 38–69 implementation and audit work is recorded. CI passed through Sequence 67, including provider settings role boundary. Sequences 68–69 private RPC/trigger inventory are documentation-only with CI pending. All 11 non-empty-path private SECURITY DEFINER functions are trigger-only, controlled-path and no-dynamic-SQL; PostgREST exposed-schema configuration remains open. Owner confirmation is required on assistant visibility of account-wide booking details and private destinations. Authenticated verification, Storage and concurrency fixtures remain outstanding. Phase 2D is not yet production/enforcement-ready.** The remaining work is controlled acceptance and completion of the residual database writer audit, not permission to activate paid-feature restrictions or external providers.

No branch was created. No merge, deployment, production cron activation, provider billing, M-Pesa activation, or external notification delivery occurred.
