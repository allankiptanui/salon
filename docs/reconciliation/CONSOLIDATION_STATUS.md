# Lilland consolidation status

Updated: 2026-12-29
Canonical integration branch: `integration/full-reconciliation`
Repository: `allankiptanui/salon`

## Safety and target

- All accepted integration work targets `integration/full-reconciliation`.
- `main` is not modified.
- The existing Supabase project remains `lilland-salon` (`tqcrorcnawcdlvscztfr`).
- No live database writes, migration applications, production deployments, or role/principal changes are authorized by this record.
- Keep M-Pesa disabled until payment acceptance is complete.
- Render preview is not production. Do not claim it represents the canonical branch until its configured branch and deployed commit are verified.

## Integrated

### Platform-owner MFA

- PR #10 merged into this branch.
- Merge commit: `63beebde8b26dfc549fd4d17633523b39f1bb56a`.
- Includes owner-specific sign-in destination, TOTP enrollment/challenge flow, server-side recovery endpoint and recovery tests.
- Recovery derives the caller from verified claims, pins the Auth user ID, independently checks the platform-owner registry, requires AAL1 for recovery, and only deletes one exact unverified owner TOTP factor.

### Platform-owner navigation

- Added a dedicated `/platform-owner` link to desktop and mobile navigation.
- Link is rendered only when the server-side `is_platform_owner` predicate confirms the signed-in admin principal.
- Admin role and platform-owner authority remain separate; no role or owner-principal records are changed.
- Added `tests/platform-owner-navigation.test.ts`.

## Canonical CI verification

- Canonical commit checked: `4f420cef46b628e09fc48186d94e569dccd7f22c`.
- GitHub Actions run: `52433474162`, Application CI, run #123.
- Overall run: completed successfully.
- The single CI job completed all steps successfully: locked dependency install, dependency security audit, applied-migration source manifest verification, type check, lint, unit tests and production build.
- Vercel's separate commit status remains failed due to the account's build-rate-limit response. This is a hosting capacity/status failure, not a failed GitHub Actions test or build.
- A green CI run does not constitute authenticated browser acceptance, live database acceptance, or production release approval.
- A documentation-only checkpoint was committed after that run; rerun CI against the latest branch tip before treating the current tip as fully verified.

## Notification hardening: held for selective reconciliation

- PR #9 remains open and targets `feature/salon-operations-workforce-redesign`, not the canonical branch.
- PR #9 changes 20 files and its CI run #2777 passed on its own head. That does not prove compatibility with the canonical branch.
- The canonical notification dispatcher is materially newer than PR #9's base: it handles independent-provider notification jobs, callback replay, provider acceptance persistence, and a different claim/complete RPC contract.
- PR #9 replaces the dispatcher with an email-only pipeline and changes the claim RPCs. Applying that route wholesale would remove or regress canonical independent-provider dispatch and callback-replay behavior.
- PR #9's migration `20261214133000_appointment_transactional_email_reliability.sql` replaces appointment-status SECURITY DEFINER functions and the notification enqueue trigger. The canonical branch does not contain that migration; its applicability and function-body compatibility have not been proven against the current schema.
- The webhook idempotency and bounded-body-reader components may be candidates for a new, narrowly scoped integration, but they must first be reconciled with the canonical notification event ledger, independent-provider callbacks, suppression model, grants, and migration manifest.
- Therefore PR #9 is not merged. Do not merge the PR wholesale or apply its migrations to the live database.

## Marketing email: separate review required

- PR #8 remains open and unvalidated; its description explicitly says CI/build/typecheck have not been run.
- It adds marketing consent, subscriber confirmation/unsubscribe, global suppression and soft-bounce migrations, plus signup/newsletter UI and campaign endpoints.
- It overlaps notification suppression and footer/signup surfaces; the two newsletter components in the PR also need deduplication review.
- The live Supabase migration history already records the marketing-consent and soft-bounce migrations (`20261213140829` and `20261213140844`). This is migration-history evidence only; it does not prove that PR #8's current route/UI code is integrated or accepted.
- Do not replay those migrations. Reconcile the live schema and canonical migration source before further changes. Require consent/privacy, unsubscribe, suppression, authorization, tenant isolation, rate limiting and migration dependency tests before selective code integration.

## Verified present on canonical branch

- Platform-owner control centre and account, subscription, capability and security-audit routes.
- Workforce and workforce-schedule pages under `app/app/[role]/`.
- Public Marketplace entry route and independent-provider foundations.
- Platform capability authorization migrations, including the 2026-12-23 foundation set.
- Canonical notification dispatch includes Salon and independent-provider queues and callback replay.
- CI verified the applied-migration source manifest on commit `4f420cef...`.
- Route or migration presence alone is not evidence of browser acceptance or live database application.

## Inventory: live schema present; acceptance incomplete

- Important correction: although inventory application/UI integration was previously being held out of the canonical branch, the live Supabase migration history already contains the 17-table inventory foundation and subsequent transfer, reconciliation, quarantine and wrong-item workflow migrations (versions beginning `20261228090734` through `20261228090900`). Do not describe inventory as absent from the live database.
- Read-only inspection found 18 public tables whose names begin `inventory_`: 17 operational inventory tables plus `inventory_authorization_policies`. All 18 have RLS enabled; none has a direct table RLS policy. Direct table grants are not present for `authenticated`; `service_role` has SELECT only on 18 tables.
- Inventory operations are exposed through public invoker wrappers and private SECURITY DEFINER executors. The inspected private functions derive the actor from `auth.uid()`, use an empty search path, and check branch-scoped capability policies. Authenticated has EXECUTE on those private functions, so their actor/capability checks remain security-critical.
- The live capability catalogue contains 24 capability rows. It maps roles as `owner`, `admin`, `manager`, `receptionist`, and generic `staff`; it does not separately represent the agreed Stylist and Customer roles. All observed manager approval limits are zero and owner approval is required. This requires explicit role mapping and business-policy acceptance rather than assumption.
- The read-only checks have not yet established all FK/tenant constraints, every SECURITY DEFINER body, the full 36-scope-area coverage, procurement 3-way matching, reservations, refunds, or complete actor-negative test behavior. Do not mark inventory accepted or expose it as a completed application module.
- Preserve the live schema; do not drop, reset, replay, or reverse migrations. Keep application/UI integration and any corrective migration work gated until the full audit and separately approved change plan are complete.

## Render preview

- Existing service: `lilland-salon-mfa-preview`, service ID `srv-dcphdumi0phs73cvliig`.
- Current configured branch at last read: `fix/platform-owner-mfa-flow`.
- Current live deployment commit at last read: `42265a65f91f190aba242e7cb40bc696828d9a82`.
- The available Render integration exposes service inspection and deploy operations but no web-service branch-update operation. Do not claim that the service has been retargeted.
- Do not trigger a deploy of the old branch as a substitute for retargeting. Retargeting requires a supported Render Dashboard change or a confirmed service-update capability, then a new deploy from the canonical branch.
- The preview was observed to route the signed-in admin to `/app/admin`. The owner navigation code has not yet been verified in a deployment built from the canonical commit.

## Remaining acceptance gates

1. Selectively port notification webhook hardening without replacing the canonical dispatcher or appointment authorization functions.
2. Review PR #8's current application code separately; reconcile already-applied marketing migrations without replay.
3. Reconcile Marketplace and security branch changes by exact paths and migration dependencies; no wholesale merges.
4. Retarget the Render preview to `integration/full-reconciliation` using a supported service setting, then deploy only the preview and verify the deployed SHA.
5. Run authenticated browser acceptance for customer, receptionist, manager, admin, platform owner, Salon and Marketplace journeys.
6. Verify Allan's owner identity, MFA enrollment/challenge, AAL2-protected owner actions, and negative authorization paths in the browser.
7. Complete read-only live Supabase schema/RLS/grant/function/FK/tenant checks. Any migration or data write requires separate approval.
8. Keep inventory acceptance and payment acceptance gates closed until their dedicated verification is complete.
9. Production merge/deployment remains separately gated and is not authorized here.

## Branch disposition

- Keep `integration/full-reconciliation` as the sole integration destination.
- Preserve source branches as audit/recovery references.
- Never merge a divergent source branch wholesale based only on commit counts or capped compare output.
- Require selective dependency-aware integration, full CI, and browser/database acceptance for each critical workstream.
- Do not merge to `main` or deploy production without separate explicit approval.
