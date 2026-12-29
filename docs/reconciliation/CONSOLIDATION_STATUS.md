# Lilland consolidation status

Updated: 2026-12-29
Canonical integration branch: `integration/full-reconciliation`
Repository: `allankiptanui/salon`

## Safety and target

- All accepted integration work targets `integration/full-reconciliation`.
- `main` is not modified.
- The existing Supabase project remains `lilland-salon` (`tqcrorcnawcdlvscztfr`).
- No live database writes, migration applications, production deployments, or role/principal changes are authorized by this record.
- Render's `lilland-salon-mfa-preview` is a preview only; its current branch remains the isolated MFA branch until the canonical branch passes its checks and the preview is deliberately retargeted.

## Integrated in this pass

### Platform-owner MFA

- PR #10, `feat(auth): add platform-owner TOTP MFA flow`, merged into this branch.
- Merge commit: `63beebde8b26dfc549fd4d17633523b39f1bb56a`.
- The merge includes the owner-specific sign-in destination, TOTP enrollment/challenge flow, server-side recovery endpoint and recovery tests.
- The recovery endpoint derives the caller from verified claims, pins the Auth user ID, independently checks the platform-owner registry, requires AAL1 for recovery, and only deletes one exact unverified owner TOTP factor.
- Existing platform-owner routes and pages were preserved.

### Platform-owner navigation

- Added a dedicated `/platform-owner` link to desktop and mobile navigation.
- The link is rendered only when the server-side `is_platform_owner` database predicate confirms the signed-in admin principal.
- The existing admin role and platform-owner authority remain separate; no role or owner-principal records are changed.
- Added `tests/platform-owner-navigation.test.ts`.

## Verified present on the canonical branch

- Platform-owner control centre: `app/platform-owner/page.tsx`.
- Platform-owner account, subscription, capability and security-audit routes.
- Workforce and workforce-schedule pages under `app/app/[role]/`.
- Public Marketplace entry route: `app/marketplace/page.tsx`.
- Independent provider layout and shared provider foundations.
- Platform capability authorization migrations, including the 2026-12-23 foundation set.
- Existing notification dispatch and Resend status routes.
- The active migration directory and its applied-source manifest; migration verification remains a CI gate.

Presence of a route or migration is not, by itself, evidence of browser acceptance or live database application.

## Not yet consolidated / held

### Notification hardening

- PR #9 contains 20 changed files, including the bounded Resend webhook body reader, transport, Mailpit acceptance, and four forward migrations.
- Those source files are not all present on the canonical branch. In particular, the following were absent when checked: `lib/notifications/resend.ts`, `lib/notifications/mailpit-test-transport.ts`, `lib/notifications/read-limited-body.ts`, and migrations `20261214121000` through `20261214133000`.
- PR #9 remains based on `feature/salon-operations-workforce-redesign`. Retargeting it to the canonical branch produced a non-mergeable PR, so the base was restored. Do not merge it wholesale; selectively reconcile its 20 files and migration dependencies.

### Inventory

- The canonical branch does not currently contain `app/app/[role]/inventory/page.tsx`.
- The `feature/inventory` snapshot contains that page and `20261214100000_inventory_foundation.sql`.
- The existing inventory foundation migration was previously identified as unsuitable for the approved final 17-table design and its transfer authorization/workflow gates. Keep the inventory branch out of the canonical branch until the migration, 17-table design, RLS/grants, tenant/actor authorization, transfer workflow and acceptance tests are reconciled.

### Remaining release acceptance

- Authenticated browser acceptance for Salon, Marketplace, workforce and platform-owner journeys.
- Platform-owner MFA enrollment, valid/invalid/expired code behavior, AAL2 confirmation and owner-route access.
- RLS, grants, SECURITY DEFINER actor/tenant checks and cross-tenant negative tests.
- Forward migration dependency review and acceptance; no live application without separate approval.
- Notification provider configuration and delivery acceptance.
- Inventory redesign and authorization acceptance.
- Final preview acceptance before any production release decision.

## CI status

The merge commit's pre-merge CI passed dependency audit, migration-manifest verification, type checking, lint and unit tests. Its production build was still running at the time of the merge. The subsequent navigation commits require a fresh complete CI run. A validation pull request is being used to run the full workflow against this exact branch snapshot; do not mark this consolidation accepted until that run is green.

## Branch disposition

- Keep `integration/full-reconciliation` as the sole integration destination.
- Preserve all source branches as audit/recovery references.
- Do not merge source branches wholesale based only on commit counts or GitHub's capped compare summaries.
- Use selective, dependency-aware integration and require CI plus browser/database acceptance for each critical workstream.
- Merge to `main` only after the user separately approves release.
