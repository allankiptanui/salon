# P0.2 — Pull-request and branch reconciliation

**Audit branch:** `audit/p0-1-migration-reconciliation`  
**Operations integration branch:** `feature/salon-operations-workforce-redesign`  
**Current operations head inspected:** `d18bef9ff6c7ce64d9845231fd6453d8c996b227`  
**Phase 3 head inspected:** `4ef87b1706e14958004b2632203fd312285cc4c8`  
**Prepared:** 2026-12-15

## Executive recommendation

Use the operations branch as the integration candidate and retain Phase 3 as its dependent child. Do not merge the legacy Resend PR wholesale. The payment foundation PRs are a nested stack; preserve the larger phase-2 implementation and avoid merging the older payment-only PR a second time. The recommended order is:

1. Review and merge PR #1 (tenant foundation) into `main` only after final reviewer approval and branch-protection/CI gates.
2. Review PR #6 (payment lifecycle) on top of PR #1; keep the operations branch as its continuation. PR #6 is the ancestor of the current operations branch, not a separate feature to re-implement.
3. Keep PR #2 out of the merge queue: its only migration is the older PR #6 `0012_mpesa_deposits.sql` variant. It is superseded, not additive.
4. PR #9 is now marked **Ready for review** following the passing acceptance run. Review and merge it into its intended base `feature/salon-operations-workforce-redesign`; do not merge it straight to `main`.
5. After PR #9 is integrated and CI is green against the updated operations head, open/review the overall operations integration PR from `feature/salon-operations-workforce-redesign` to `main`. That PR needs its own staged review; do not combine all 128 migrations and 582 files into a blind merge.
6. Port required marketing consent, subscription, unsubscribe and campaign features from PR #8 into the newer notification architecture with fresh migration names. Do not merge PR #8 wholesale.
7. Keep analytics PR #5 independent and low priority. Rebase/review it against the chosen release base later.
8. PR #7 remains a closed, unmerged prototype/reference branch. PR #3 is already merged. PR #4 was not retrievable from the PR API and needs manual confirmation if anyone still expects it to exist.

No PR was merged in this step.

## Current PR inventory (snapshot)

| PR | State | Base ← head | Snapshot | Reconciliation decision |
|---:|---|---|---|---|
| #1 | Open, draft | `main` ← `phase-1-foundation-hardening` | 50 files; CI run passed on its head | Required prerequisite for the nested phase-2 PR stack; complete review first |
| #2 | Open, draft | `phase-1-foundation-hardening` ← `phase-2-payments-notifications` | 10 files; migration `0012_mpesa_deposits.sql` | Superseded by PR #6's evolved payment migration and operations descendant |
| #3 | Closed, merged | `main` ← homepage fix | 2 files | Already integrated; no action |
| #4 | Not found | — | API returned 404 | Treat as unresolved historical record, not an active PR |
| #5 | Open, draft | `main` ← analytics branch | 3 files; 1 commit ahead / 14 behind; no verify run seen in the inspected snapshot | Independent, low priority; review/rebase separately |
| #6 | Open, draft | `phase-1-foundation-hardening` ← `phase-2-payment-completion` | 440 files; 111 migration files; CI run passed on its head | Main payment/operations ancestor; review after #1, then treat operations branch as continuation |
| #7 | Closed, unmerged | prototype integration refs | 17 files | Reference only unless separately requested |
| #8 | Open, ready for review | `main` ← `feat/resend-email-notifications` | 17 files; divergent from main | Do not merge wholesale; port required marketing behavior into current notification stack |
| #9 | Open, ready for review | operations branch ← `phase-3-notifications-hardening` | 20 files; 4 migrations; CI run 49271962887 passed | Review and integrate into operations branch after reviewer approval; no direct main merge |

## Branch ancestry and overlap

### Operations branch and PR #6

`phase-2-payment-completion` head `abde096c61798ae662978d649f452281e34b66b0` is the exact merge base of the current operations branch. The operations branch is 131 commits ahead of that phase-2 head and contains subsequent salon operations, guest booking and inventory work.

The three commits added to the operations branch after PR #9's recorded base `cabd4475c62f5015e226471ac7b9830ea7d89022` add the inventory foundation:
- inventory API routes and pages;
- inventory components and service layer;
- `20261214100000_inventory_foundation.sql`;
- database concurrency and API/UI tests.

The file-path comparison of those 3 commits against all 20 PR #9 paths found **zero overlapping paths**. GitHub reported PR #9 mergeable at the time of inspection. This is a clean path-level result, not a substitute for a merge-result CI run.

### PR #2 versus PR #6

Both PRs introduce `supabase/migrations/0012_mpesa_deposits.sql`. PR #6's copy adds the appointment payment-hold field and checks the appointment price and hold expiry before creating a payment. Its payment lifecycle is therefore the more evolved authoritative copy. Merging PR #2 as an independent migration would create duplicate migration-version history and risks applying an older form of the same migration. Preserve PR #6's version only.

### PR #8 versus the operations/Phase 3 notification stack

PR #8 includes a useful marketing feature set:
- marketing subscribers and consent event log;
- double opt-in, confirmation and unsubscribe routes;
- hard-bounce/complaint suppression;
- campaign route and newsletter UI;
- Resend webhook endpoint.

It also contains an older inline `sendSalonEmail` transport and its own webhook/notification handling. Its migration paths `0008_marketing_consent.sql` and `0009_soft_bounce_tracking.sql` collide with the operations branch's `0008_tenant_foundation.sql` and `0009_distributed_rate_limits.sql`. PR #8 must not be merged as-is.

Port marketing tables under fresh, forward-only timestamped migration versions after the Phase 3 queue/webhook pipeline. Preserve transactional/account email independently of marketing opt-in. Use one sender, one suppression check path and one footer signup component. Add/retain separate authorization and opt-in tests for marketing campaigns.

### PR #9 status and test evidence

PR #9 was draft and targeted `feature/salon-operations-workforce-redesign`. The last inspected CI run on head `4ef87b1706e14958004b2632203fd312285cc4c8` was completed successfully (GitHub Actions run ID `49271962887`). The PR description records the four acceptance cases as exercised by the Mailpit + guest booking tests:
1. booking confirmation email;
2. cancellation email with the supplied reason;
3. duplicate event prevention;
4. failed first attempt followed by retry, with one captured email.

The same workflow reports dependency audit, type check, lint, unit tests, Mailpit integration, guest-booking browser tests and production build successful. This is local test-transport evidence, not proof of external Resend deliverability.

The separate Vercel context check for the Phase 3 head reported a `build-rate-limit` failure. Treat that as a preview capacity blocker to revisit, not as a passed preview build. PR #9 has now been marked Ready for review, not merged.

## Recommended execution plan

### Step A — close the nested foundation/payment review

- Confirm PR #1's tenant migration set, route authorization and grants are approved.
- Review PR #6 on top of PR #1, including its payment/financial code and 111 migration patches.
- Decide one authoritative route for the `0012` migration; do not merge PR #2.
- Only after approval, integrate the stack so PR #6 does not remain a divergent side branch.

### Step B — integrate Phase 3 into operations

- Review PR #9's four migrations and notification dispatch/webhook changes.
- Confirm its head is based on the current operations branch; its 3-commit difference is inventory-only and there is no changed-path overlap.
- Merge #9 into the operations branch only after reviewer approval and a green CI run for the current base/head merge result.
- Keep the four booking email acceptance cases as permanent release tests.
- Re-run Vercel Preview when the provider limit permits; don't describe that check as green until a successful deployment exists.

### Step C — marketing integration

- Take marketing features, not the old stack. Add new migration versions after the final Phase 3 migration.
- Use the existing email queue and webhook idempotency pipeline for campaign and consent workflows where appropriate.
- Keep marketing sends blocked unless there is explicit recorded opt-in; unsubscribe must not disable essential appointment or account notices.
- Keep hard-bounce/complaint suppression global to all outbound email.
- Remove duplicate newsletter components and replace any personal example addresses with placeholders.
- Add consent/unsubscribe/webhook tests before enabling campaigns.

### Step D — release candidate

- Prepare a separate integration PR from operations to main, with staged domain-level review and full CI on the exact head.
- Integrate analytics separately after checking the current package and lockfile state.
- Verify branch-protection checks and require PR/CI before release.
- Do not apply migrations, deploy production, or send real customer/marketing emails without a separate explicit approval.

## Actions performed in this step

- Marked PR #9 Ready for review after its acceptance workflow passed.
- Did not merge any PR.
- Did not update PR bases or heads.
- Did not alter existing feature/payment/marketing branches.
- Did not execute SQL or access a live database.
- Added this reconciliation record only to `audit/p0-1-migration-reconciliation`.
