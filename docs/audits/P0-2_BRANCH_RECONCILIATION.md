# P0.2 — Cross-branch and pull-request reconciliation

**Repository:** `allankiptanui/salon`  
**Audit branch:** `audit/p0-1-migration-reconciliation`  
**Reviewed:** 2026-12-15  
**Scope:** read-only comparison of PRs #2, #6, #8 and #9 and their integration branches. No merges or production actions.

## Executive decision

Use `feature/salon-operations-workforce-redesign` as the product integration line, and `phase-3-notifications-hardening` as the notification implementation line after it is synchronized with the latest operations baseline. Do not merge any of PRs #2, #6 or #8 wholesale. PR #9 remains the only suitable notification PR to continue, but it remains draft until its tests cover the required booking email scenarios and its branch is synchronized.

## Verified PR and branch state

| PR | State at review | Base ← head | Changed files | Merge readiness |
|---|---|---|---:|---|
| #2 — M-Pesa deposit foundation | Open, draft | `phase-1-foundation-hardening` ← `phase-2-payments-notifications` | 10 | Not mergeable in GitHub |
| #6 — Phase 2 payment completion | Open, draft | `phase-1-foundation-hardening` ← `phase-2-payment-completion` | 440 | GitHub reports mergeable; still superseded by the later operations line |
| #8 — Resend marketing/email | Open, ready for review | `main` ← `feat/resend-email-notifications` | 17 | Not mergeable in GitHub; legacy schema and delivery path |
| #9 — Phase 3 notification hardening | Open, draft | `feature/salon-operations-workforce-redesign` ← `phase-3-notifications-hardening` | 20 | GitHub reports mergeable; branch is three commits behind current base |

Commit anchors:
- PR #2 head: `7ece2ef929614125bcc23e947b38836e3b7c27d9`
- PR #6 head: `abde096c61798ae662978d649f452281e34b66b0`
- Operations baseline at comparison time: `d18bef9ff6c7ce64d9845231fd6453d8c996b227`
- PR #8 head: `dd145cba59dc098cbc665c869ff38b1668ebf9f0`
- PR #9 head: `4ef87b1706e14958004b2632203fd312285cc4c8`
- PR #9 base SHA recorded by GitHub: `cabd4475c62f5015e226471ac7b9830ea7d89022`

## Reconciliation decisions

### 1. PR #2 is subsumed by PR #6

The ten changed paths in PR #2 are an exact path-set match with ten of PR #6's 440 changed paths, including both M-Pesa route files, `lib/mpesa.ts`, `lib/mpesa-utils.ts`, `0012_mpesa_deposits.sql`, the test and documentation files. This is a duplicate implementation, not a separate feature increment.

**Decision:** do not merge PR #2. Preserve its history for traceability; after verifying the later integration baseline is the canonical implementation, close it as superseded rather than cherry-picking it.

### 2. PR #6 is an earlier ancestor of the operations line

Comparing PR #6's head to the operations branch showed the operations line is 131 commits ahead and zero commits behind the PR #6 head, with 133 changed paths in the comparison. The operations branch has continued work beyond payment completion: guest booking/account completion, policies, inventory and UI/service refinements.

**Decision:** treat PR #6 as superseded by the operations branch. Do not merge its 440-file PR on top of the operations branch or replay its migrations again. Keep its changes only as historical provenance and validate any unique differences against the operations branch before closing it.

### 3. PR #8 contributes useful marketing capabilities, not a mergeable architecture

PR #8 is based on `main`; PR #9 is based on the operations line. The two lines are diverged, and PR #8 is not mergeable in GitHub. PR #8's 17-file scope adds:
- Double-opt-in marketing subscription, confirmation and unsubscribe routes.
- A marketing campaign endpoint and footer newsletter UI.
- Resend webhook handling, email suppression, soft-bounce logic and helper functions.

But PR #8 uses an older direct-send path (`lib/email.ts`) and an older webhook route that checks for an event before applying changes and inserting the event record in separate database operations. That sequence is race-prone under concurrent webhook retries. Its `0008_marketing_consent.sql` and `0009_soft_bounce_tracking.sql` also collide with the operations baseline's older numbered migration slots. The operations line already has timestamped reconstructed marketing/suppression migrations:
- `20261213140829_0008_marketing_consent.sql`
- `20261213140844_0009_soft_bounce_tracking.sql`

Those source files explicitly say they were reconstructed from inspected live schema and require comparison with original deployment evidence before fresh bootstrap use.

**Decision:** do not merge PR #8 or copy its numbered migrations. Port its user-facing marketing capabilities into the Phase 3/operations architecture with the following adjustments:
- Keep exactly one newsletter component and one canonical signup/confirmation/unsubscribe flow.
- Reuse consent, subscriber, soft-bounce and suppression tables already present in the operations migration line; do not add duplicate tables.
- Route all email through the current Resend transport/queue boundary rather than the older `sendSalonEmail` inline sender.
- Use the atomic Phase 3 webhook RPC for Resend event idempotency. Extend its transactional handling to keep marketing subscriber/consent state consistent with hard bounces, complaints and soft-bounce suppression.
- Preserve one-click unsubscribe headers and consent audit history.
- Add campaign queueing, bounded batches and per-recipient suppression checks; do not send a large campaign synchronously inside a single admin request.
- Keep personal contact values out of committed examples; use placeholders.

### 4. PR #9 is the correct notification implementation line, with two blockers

The PR #9 branch adds four forward-only notification migrations, a hardened Resend webhook route, queue-based email dispatch and Mailpit tooling. Its tests currently prove:
- The Resend transport maps provider success/failure/network errors.
- A generic message is captured by Mailpit.
- A real guest-booking/signup path receives exactly one account-verification email.

They do **not** yet prove the four required transactional-email acceptance cases:
1. Exactly one booking confirmation for a newly confirmed appointment.
2. Exactly one cancellation email with the correct appointment details and reason.
3. Duplicate webhook/event delivery does not create duplicate notification/email.
4. Provider failure followed by retry/recovery results in one successful delivery, not a duplicate.

The Mailpit documentation itself says it verifies transport capture, not Supabase queue processing, webhook processing or production deliverability. PR #9's latest CI result passed, while its Vercel status failed with a build-rate-limit response. A build-rate-limit is an infrastructure/preview failure, not proof of a source build defect.

The operations branch advanced three commits beyond the base SHA recorded for PR #9. The compare result shows PR #9's head is 40 commits ahead and three behind the current operations branch.

**Decision:** keep PR #9 draft; synchronize the Phase 3 branch with the current operations branch, resolve conflicts, rerun CI, then implement the four scenario tests and only then mark it ready for review.

## Ordered execution plan

1. **Synchronize Phase 3:** bring the three operations commits missing from `phase-3-notifications-hardening` into the PR #9 branch. Preserve the current notification changes; resolve any overlap in the CI workflow, dispatch/status routes, package scripts and guest-account E2E test. Do not force-push.
2. **Finish transactional email tests:** implement the four scenarios above using Mailpit plus a disposable database fixture; assert durable queue state and email count/content, not only transport calls.
3. **Port marketing consent flows:** port subscribe, confirm, unsubscribe, suppression and newsletter UI from PR #8 into Phase 3 using the existing timestamped schema and the Phase 3 transport/webhook pipeline.
4. **Port campaigns safely:** implement a durable campaign queue with bounded processing, consent checks, global suppression, one-click unsubscribe and audit logging. Keep sends asynchronous and idempotent.
5. **Re-run full checks:** typecheck, lint, unit, integration, real guest-account E2E on a disposable Supabase project, Mailpit tests and production build. Treat a Vercel rate-limit result separately from test results.
6. **Close superseded PRs:** after verifying the canonical operations/payment features and recording the final links, close PRs #2 and #6 as superseded. Keep PR #8 open until its marketing capabilities are accounted for and accepted; then close it as superseded by the ported implementation. Do not merge any of these PRs wholesale.

## Actions taken in this stage

- Read-only branch and PR comparisons completed.
- PR #9 was returned to draft to match the previously approved acceptance gate. Its head commit and base branch were not changed.
- No other PR was modified.
- No merge, cherry-pick, production deployment, database operation or schema change was performed.
- This report is an audit artifact only.
