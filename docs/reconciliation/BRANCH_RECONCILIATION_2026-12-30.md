# Branch reconciliation inventory — 2026-12-30

**Repository:** `allankiptanui/salon`  
**Canonical integration branch:** `integration/full-reconciliation`  
**Canonical head at this audit:** `39eb41a4be72e7402590a65d352a5c061fb7e0aa`  
**Baseline:** `main` remains untouched at `c00041a272021e46e6410a082a6c40518138c91b`.  
**Scope:** read-only GitHub branch/PR inventory plus selective file-level reconciliation. No production deployment or live Supabase write was performed.

## Inventory totals

- Remote branches: **50**
- Distinct branch head SHAs: **43**
- Duplicate-head groups: **4**
- Open PRs: **6**
- Canonical integration contains the accepted PR #35–#37 security changes and the earlier workforce/Marketplace integration work.

A branch name is not a unit of work. Identical head SHAs are one code snapshot; divergent branches require commit and file-level review before any change is selected.

## Open pull requests

| PR | Title | Base ← head | State |
|---:|---|---|---|
| #9 | Phase 3: Harden Resend email delivery and webhook handling | `feature/salon-operations-workforce-redesign` ← `phase-3-notifications-hardening` | Open |
| #8 | Add Resend email notifications | `main` ← `feat/resend-email-notifications` | Open |
| #6 | Complete Phase 2: M-Pesa deposits and payment lifecycle | `phase-1-foundation-hardening` ← `phase-2-payment-completion` | Draft |
| #5 | Add Vercel Web Analytics integration | `main` ← `vercel/vercel-web-analytics-integrati-nerm3x` | Draft |
| #2 | Phase 2: M-Pesa deposit payments foundation | `phase-1-foundation-hardening` ← `phase-2-payments-notifications` | Draft |
| #1 | Phase 1: tenant authorization, scoped operations and distributed rate limiting | `main` ← `phase-1-foundation-hardening` | Draft |

### Selective dispositions

| PR | Disposition |
|---:|---|
| #1 | Do not merge wholesale. It is an older tenant-foundation stack with legacy migration numbering; current integration already contains the newer tenant/capability authorization foundation and behavioural acceptance. Preserve only a demonstrably missing, compatible change. |
| #2 | Hold. Its older M-Pesa deposit foundation is superseded by the larger payment stack; M-Pesa remains disabled. |
| #5 | Optional Vercel Analytics work. Not a prerequisite for core Salon/Marketplace reconciliation; current layout differs from its old snapshot. |
| #6 | Hold. Large legacy payment snapshot (440 changed files); do not merge as a bulk branch. M-Pesa/payment acceptance is not complete. |
| #8 | Do not merge wholesale. Its old subscribe/confirm transport and migration numbering are incompatible with the current notification stack. The campaign unsubscribe endpoint was selectively restored on integration with explicit POST confirmation, idempotent audit retry, tests and a server-only HMAC secret example. Newsletter subscribe/confirm UI remains optional/deferred. |
| #9 | Do not merge wholesale. The base is the old operations branch; current integration has newer webhook body limiting, signature verification and notification event processing. Its unique Resend callback isolated-PostgreSQL workflow was ported and passed. |

## Duplicate branch heads

- `d18bef9ff6c7ce64d9845231fd6453d8c996b227`: `feature/inventory`, `feature/salon-operations-workforce-redesign`, `integration/phase3-notifications-reconciled`
- `9227a12dc11dccd35bdfa0f83c48a5439e7e72ab`: `feature/six-role-demo-prototypes`, `feature/six-role-portal-prototypes`, `integration/lilland-real-world-platform`
- `abde096c61798ae662978d649f452281e34b66b0`: `integration/lilland-production-reconciliation`, `integration/lilland-unified-platform`, `phase-2-payment-completion`
- `ec4f22c140fa359be7685a68895411511a1c0d23`: `reconciliation/inventory-rpc-mutations-20261229`, `reconciliation/inventory-rpc-mutations-final-20261229`

## Selective changes preserved on integration

- PR #35 Marketplace moderation authorization/RLS/trigger acceptance; PR #36 platform-owner authorization acceptance; PR #37 trusted ingress client identity hardening.
- Inventory API/page/transfer code is newer than the older inventory mutation/read-only branch snapshots. The six-role authorization test and quarantine acceptance SQL match the canonical files exactly; the older mutation route and read-only page are superseded by the richer, branch-scoped, transfer-gated implementation.
- The one-line platform-owner navigation assertion from `validation/canonical-owner-navigation` was added to `tests/platform-owner-navigation.test.ts`.
- The Resend callback transaction/idempotency isolated PostgreSQL workflow was ported from `reconciliation/resend-callback-atomicity-20261229`; its check passed.
- The marketing campaign already generated a List-Unsubscribe link, but the endpoint was missing. A safe GET-confirmation / explicit POST unsubscribe route and route tests were added; the older subscribe endpoint was not copied because its rate-limit usage did not await the async limiter and it trusted forwarded IP input.
- Public guest-booking backend APIs, tests and the staged lookup migration are already on integration. The reconciliation document explicitly excludes the public booking UI as a separate workstream; the old UI prototype was therefore not merged into this backend reconciliation.
- Older notification body-limit and global-suppression test changes are already present in the canonical tree.
- The legacy six-role static prototype and older marketplace/inventory/payment snapshots remain references, not bulk merge candidates.

## Migration and acceptance state

- Live Supabase project `lilland-salon`: **274** migration ledger records.
- Canonical migration source manifest: **274** applied source files, including five applied migrations whose live ledger versions are execution-generated aliases.
- Staged forward migrations: **8**. They remain unapplied. The Resend callback and guest claim lookup candidates each passed their disposable PostgreSQL acceptance workflow.
- Latest integration Application CI passed on `39eb41a4be72e7402590a65d352a5c061fb7e0aa`: dependency audit, migration-manifest verification, typecheck, lint, unit tests and production build.
- Workforce authorization and financial atomicity PostgreSQL fixtures passed on the immediately preceding integration head; Marketplace ACL/capability behavioural acceptance passed on the accepted security PR heads.
- Authenticated browser acceptance remains outstanding. Vercel Preview deployment has not been treated as successful; a successful Vercel comment check is not a deployed browser preview.

## Branch retirement candidates

The following seven refs are unprotected, have no PR references in the complete PR inventory, and point to exact duplicate heads or contain no commits ahead of canonical. Another retained ref preserves the same commit for each duplicate group:

| Candidate ref | Reason |
|---|---|
| `feature/inventory` | Same head as retained workforce branch; no PR reference. |
| `integration/phase3-notifications-reconciled` | Same head as retained workforce branch; no PR reference. |
| `feature/six-role-demo-prototypes` | Same head as retained `integration/lilland-real-world-platform`; no PR reference. |
| `feature/six-role-portal-prototypes` | Same head as retained `integration/lilland-real-world-platform`; no PR reference. |
| `integration/lilland-production-reconciliation` | Same head as retained `phase-2-payment-completion`; no PR reference. |
| `integration/lilland-unified-platform` | Same head as retained `phase-2-payment-completion`; no PR reference. |
| `fix/database-types-sent-at-duplicate` | Zero commits ahead of canonical and no PR reference. |

Branches used by open PRs, or retained as bases of closed PRs, are not in this candidate list. The duplicate inventory/transfer branch pair used by closed PRs #21 and #22 is also retained for audit history.

**Retirement not executed:** the connected GitHub controls available in this session do not expose a branch-delete operation. The refs above are the verified cleanup candidates; no branch was force-moved or deleted.

## Full remote branch list

| Branch | Head SHA | Inventory note |
|---|---|---|
| `audit/p0-1-migration-reconciliation` | `2f808cd96d0ef7b8f1125d9fd194e8e638608736` | Distinct head |
| `feat/resend-email-notifications` | `dd145cba59dc098cbc665c869ff38b1668ebf9f0` | Distinct head; PR #8 head |
| `feature/independent-marketplace-booking` | `2144dfe994d661029040fd7847a9a0cbed506fe8` | Distinct head |
| `feature/inventory` | `d18bef9ff6c7ce64d9845231fd6453d8c996b227` | Duplicate head group `feature/inventory`, `feature/salon-operations-workforce-redesign`, `integration/phase3-notifications-reconciled` |
| `feature/salon-operations-workforce-redesign` | `d18bef9ff6c7ce64d9845231fd6453d8c996b227` | Duplicate head group `feature/inventory`, `feature/salon-operations-workforce-redesign`, `integration/phase3-notifications-reconciled`; PR #9 base |
| `feature/six-role-demo-prototypes` | `9227a12dc11dccd35bdfa0f83c48a5439e7e72ab` | Duplicate head group `feature/six-role-demo-prototypes`, `feature/six-role-portal-prototypes`, `integration/lilland-real-world-platform` |
| `feature/six-role-portal-demos` | `97431c485e68cb2b95a0c672bbbf5854cb1cce92` | Distinct head |
| `feature/six-role-portal-prototypes` | `9227a12dc11dccd35bdfa0f83c48a5439e7e72ab` | Duplicate head group `feature/six-role-demo-prototypes`, `feature/six-role-portal-prototypes`, `integration/lilland-real-world-platform` |
| `fix/database-types-sent-at-duplicate` | `71964134b0eea7ab3a817b4494830ea7abbf43bc` | Distinct head |
| `fix/platform-owner-mfa-flow` | `42265a65f91f190aba242e7cb40bc696828d9a82` | Distinct head |
| `fix/vercel-homepage-route` | `1e5a1851d06b4767c336411a050361717e04c732` | Distinct head |
| `integration/full-reconciliation` | `39eb41a4be72e7402590a65d352a5c061fb7e0aa` | Distinct head |
| `integration/lilland-production-reconciliation` | `abde096c61798ae662978d649f452281e34b66b0` | Duplicate head group `integration/lilland-production-reconciliation`, `integration/lilland-unified-platform`, `phase-2-payment-completion` |
| `integration/lilland-real-world-platform` | `9227a12dc11dccd35bdfa0f83c48a5439e7e72ab` | Duplicate head group `feature/six-role-demo-prototypes`, `feature/six-role-portal-prototypes`, `integration/lilland-real-world-platform` |
| `integration/lilland-unified-platform` | `abde096c61798ae662978d649f452281e34b66b0` | Duplicate head group `integration/lilland-production-reconciliation`, `integration/lilland-unified-platform`, `phase-2-payment-completion` |
| `integration/phase3-notifications-reconciled` | `d18bef9ff6c7ce64d9845231fd6453d8c996b227` | Duplicate head group `feature/inventory`, `feature/salon-operations-workforce-redesign`, `integration/phase3-notifications-reconciled` |
| `main` | `c00041a272021e46e6410a082a6c40518138c91b` | Distinct head; PR #8 base; PR #5 base; PR #1 base |
| `phase-1-foundation-hardening` | `81df3299bb1b8a5fb8db2cade7705c26f51bf1e8` | Distinct head; PR #6 base; PR #2 base; PR #1 head |
| `phase-2-payment-completion` | `abde096c61798ae662978d649f452281e34b66b0` | Duplicate head group `integration/lilland-production-reconciliation`, `integration/lilland-unified-platform`, `phase-2-payment-completion`; PR #6 head |
| `phase-2-payments-notifications` | `7ece2ef929614125bcc23e947b38836e3b7c27d9` | Distinct head; PR #2 head |
| `phase-3-notifications-hardening` | `4ef87b1706e14958004b2632203fd312285cc4c8` | Distinct head; PR #9 head |
| `reconciliation/inventory-quarantine-behavior` | `a58469ec6c6cd93971a2edd1ca47b55c27d98e58` | Distinct head |
| `reconciliation/inventory-readonly-port-20261229` | `d59d1560439e6ffa0ed5c530614c2f327d6a837b` | Distinct head |
| `reconciliation/inventory-role-acceptance` | `a1952ed5cffe51a0449b9ffc113b65cf310e9957` | Distinct head |
| `reconciliation/inventory-rpc-mutations-20261229` | `ec4f22c140fa359be7685a68895411511a1c0d23` | Duplicate head group `reconciliation/inventory-rpc-mutations-20261229`, `reconciliation/inventory-rpc-mutations-final-20261229` |
| `reconciliation/inventory-rpc-mutations-clean-20261229` | `256a831eaaedae8dae3686bd53ae65d7026ae7b0` | Distinct head |
| `reconciliation/inventory-rpc-mutations-final-20261229` | `ec4f22c140fa359be7685a68895411511a1c0d23` | Duplicate head group `reconciliation/inventory-rpc-mutations-20261229`, `reconciliation/inventory-rpc-mutations-final-20261229` |
| `reconciliation/inventory-transfer-distinct-reviewer-20261229` | `d65e1779906e4598485bac6878b92077a787c6bc` | Distinct head |
| `reconciliation/inventory-transfer-multiline-ui-20261229` | `e8f1cbf52ce99951f89d0c71659fbd35830953fe` | Distinct head |
| `reconciliation/inventory-transfer-rpc-ui-20261229` | `1408db39d4bf6e44e8950408b52e0e31eebc868b` | Distinct head |
| `reconciliation/inventory-wrong-item-exception-ui-20261229` | `11994464251fc7164ec5de8af83369e884597263` | Distinct head |
| `reconciliation/marketplace-discovery-public-booking-guest-completion-20261229` | `269fa2c2f6e133cf57864e503cf559753ea63149` | Distinct head |
| `reconciliation/marketplace-security-acceptance` | `f0d5cc2800c37fa4ef9432591a3e37d8b307b4aa` | Distinct head |
| `reconciliation/notification-global-email-suppression` | `0a4048a66149cbba17596c9be403cd58322ddb95` | Distinct head |
| `reconciliation/notification-migration-application-audit-20261229` | `db37ddc828fea4479d5c557a613715456321ae44` | Distinct head |
| `reconciliation/notification-webhook-body-limit` | `aee720a1cbde4130b6f119382e4b5b90baf3a1be` | Distinct head |
| `reconciliation/public-salon-booking-guest-account-completion-20261229` | `38c7dba7c3c84b85fab8dac27ada94aabb8f63c3` | Distinct head |
| `reconciliation/public-salon-booking-guest-account-completion-clean-20261229` | `77bfd5b04fe4ffd4e937726c486881d231263a15` | Distinct head |
| `reconciliation/public-salon-booking-guest-completion-clean-after-marketplace-20261229` | `0ae1cdfcbbc597cffc14165ac9715d9c319e2ce8` | Distinct head |
| `reconciliation/record-applied-transfer-review-migration-version-20261229` | `73a39f283317353ac00f3a2d33f1da07c9e9ffeb` | Distinct head |
| `reconciliation/record-marketplace-rpc-acl-migration-version-20261229` | `85829fcb953730ce8bd5cddb397373de3c85822f` | Distinct head |
| `reconciliation/resend-callback-atomicity-20261229` | `0013cb820bf5d6271af9cbbc71156634f68274a1` | Distinct head |
| `reconciliation/resend-callback-atomicity-clean-20261229` | `45eea75637a90a571396f098825f43db6233afdf` | Distinct head |
| `reconciliation/workforce-schedule-atomic-audit-20261229` | `a07f1cb73d9b60187c488c54d6531ef17519a909` | Distinct head |
| `security/ingress-client-identity-hardening` | `e9f9e75db3979e7ea0e667fcbe0a8778a205b122` | Distinct head |
| `security/marketplace-negative-authorization-acceptance` | `e7d2dfe038bbcb8cb428f57e965d2a48afb4eb28` | Distinct head |
| `security/platform-capability-remediation` | `d679b5e8ffeae2414e46d9f37cdcce64c3fc9563` | Distinct head |
| `security/platform-owner-behavioral-acceptance` | `dca953c5b1e0eccc1cc0a98376bbac73d39de270` | Distinct head |
| `validation/canonical-owner-navigation` | `18795f8d99c65f448000ae7dd8f6e66d39a2c20a` | Distinct head |
| `vercel/vercel-web-analytics-integrati-nerm3x` | `604b627447f01fd627186dcba67c7290581fcf53` | Distinct head; PR #5 head |

## Safety and next gates

- Do not merge all 50 branches.
- Do not merge PRs #1, #2, #5, #6, #8 or #9 wholesale.
- Keep `main`, production deployment and live Supabase writes unchanged.
- Keep M-Pesa disabled until payment acceptance is complete.
- Keep inventory transfer writes gated; the 24-row inventory authorization policy matrix exists in the live DB but still requires explicit approval before enabling inventory write workflows.
- Complete authenticated browser acceptance on an approved Preview/Render/local runtime, then retire the verified duplicate refs through GitHub branch deletion.
