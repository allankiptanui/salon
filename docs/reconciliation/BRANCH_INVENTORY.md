# Lilland branch reconciliation inventory

Generated: 2026-12-27
Repository: allankiptanui/salon
Reconciliation branch: integration/full-reconciliation
Baseline: main @ c00041a272021e46e6410a082a6c40518138c91b

## Scope and safety

This is an initial repository inventory, not a completed code audit. Tree counts below are GitHub recursive-tree blob counts. No branch contents have been merged. Existing branches are preserved. No production deployment or Supabase writes were performed.

## Remote branch inventory

| Branch | Head SHA | Files (tree blobs) | Notes |
|---|---|---:|---|
| audit/p0-1-migration-reconciliation | 2f808cd96d0ef7b8f1125d9fd194e8e638608736 | 615 | Distinct audit/migration work |
| feat/resend-email-notifications | dd145cba59dc098cbc665c869ff38b1668ebf9f0 | 159 | Distinct notification work |
| feature/independent-marketplace-booking | 2144dfe994d661029040fd7847a9a0cbed506fe8 | 832 | Marketplace booking work |
| feature/inventory | d18bef9ff6c7ce64d9845231fd6453d8c996b227 | 611 | Same head as workforce branch |
| feature/salon-operations-workforce-redesign | d18bef9ff6c7ce64d9845231fd6453d8c996b227 | 611 | Same head as inventory branch |
| feature/six-role-demo-prototypes | 9227a12dc11dccd35bdfa0f83c48a5439e7e72ab | 525 | Same head as six-role portal prototypes |
| feature/six-role-portal-demos | 97431c485e68cb2b95a0c672bbbf5854cb1cce92 | 542 | Distinct six-role portal snapshot |
| feature/six-role-portal-prototypes | 9227a12dc11dccd35bdfa0f83c48a5439e7e72ab | 525 | Same head as six-role demo prototypes |
| fix/vercel-homepage-route | 1e5a1851d06b4767c336411a050361717e04c732 | 144 | Behind main; no unique commits ahead |
| integration/lilland-production-reconciliation | abde096c61798ae662978d649f452281e34b66b0 | 520 | Same head as unified platform and phase-2 payment completion |
| integration/lilland-real-world-platform | 9227a12dc11dccd35bdfa0f83c48a5439e7e72ab | 525 | Same head as six-role prototype snapshots |
| integration/lilland-unified-platform | abde096c61798ae662978d649f452281e34b66b0 | 520 | Same head as production reconciliation |
| integration/phase3-notifications-reconciled | d18bef9ff6c7ce64d9845231fd6453d8c996b227 | 611 | Same head as inventory/workforce |
| main | c00041a272021e46e6410a082a6c40518138c91b | 150 | Baseline; do not work directly here |
| phase-1-foundation-hardening | 81df3299bb1b8a5fb8db2cade7705c26f51bf1e8 | 150 | Smaller foundation-hardening delta |
| phase-2-payment-completion | abde096c61798ae662978d649f452281e34b66b0 | 520 | Same head as production/unified integration |
| phase-2-payments-notifications | 7ece2ef929614125bcc23e947b38836e3b7c27d9 | 157 | Distinct payment/notification snapshot |
| phase-3-notifications-hardening | 4ef87b1706e14958004b2632203fd312285cc4c8 | 595 | Notification hardening snapshot |
| security/platform-capability-remediation | d679b5e8ffeae2414e46d9f37cdcce64c3fc9563 | 880 | Approved security remediation source |
| vercel/vercel-web-analytics-integrati-nerm3x | 604b627447f01fd627186dcba67c7290581fcf53 | 144 | One commit ahead of its comparison base; small analytics change |

## Initial comparison observations

- The repository currently exposes 20 remote branches.
- Several branch names point to identical commit SHAs. These should be treated as one code snapshot unless branch metadata or future commits show otherwise.
- Significant branch histories are divergent from main. GitHub compare summaries for large branches returned a maximum of 300 changed-file entries; therefore those summaries are not complete file-diff manifests.
- The recursive tree requests were not truncated. The file counts above are complete tree blob counts for the listed commit SHAs.
- A full file-by-file audit, dependency review, migration reconciliation and test execution are still pending.

## Required audit status vocabulary

- Inventoried: path and branch head identified.
- Read: complete file content reviewed.
- Compared: differences against baseline/source branch inspected.
- Tested: relevant automated test actually executed.
- Runtime verified: exercised in a running application or database environment.
- Accepted: passed the applicable review and user acceptance gate.

Do not mark a file tested or runtime verified merely because it was read.

## Next audit sequence

1. Read the complete baseline tree and group files by subsystem.
2. Compare unique branch snapshots against main, using Git trees/blobs and commit ancestry rather than relying on capped compare responses.
3. Review migration history, schema dependencies, RLS, grants, RPCs and auth boundaries before application integration.
4. Review booking, Salon/Marketplace boundaries, workforce, inventory, payments, notifications, reporting, demos and deployment configuration.
5. Maintain per-file findings, risk, source branch, target decision, tests and acceptance status.
6. Propose selective integrations in this branch only. Do not merge to main without explicit approval.
