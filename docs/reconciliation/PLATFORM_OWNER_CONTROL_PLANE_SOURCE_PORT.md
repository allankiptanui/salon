# Platform-owner control-plane source port

Date: 2026-12-27  
Target branch: `integration/full-reconciliation`  
Donor branch: `security/platform-capability-remediation`

## Scope

Ported the platform-owner application source and its TypeScript/Vitest acceptance tests from the security-remediation branch into the integration branch. The port contains 18 application/library files and 9 test files.

Application source:
- Platform-owner server gate and platform-capability gate.
- Platform-owner control-centre and subscription catalogue pages.
- Global account directory and suspension API route.
- Capability-management and security-audit pages.
- Subscription management, rollout-draft and catalogue controls.
- Global-suspension service helper and non-authorizing subscription-enforcement readiness assessment.

Tests:
- Global-suspension route.
- Catalogue actions.
- Owner control centre and principal gate.
- Feature classification and price-version controls.
- Rollout draft and editor.
- Subscription-enforcement readiness.

All 27 expected files were independently confirmed present on the integration branch after the port. The branch head at verification was `6ef4cd94c3337d72a193f0710e14349551b8d0b0`.

## Security review

The donor application code consistently calls `requirePlatformOwner()` before privileged owner reads or mutations. The gate obtains request-bound Auth claims, requires AAL2, and checks the explicit database owner principal through the server-only admin client. It does not infer platform ownership from a Salon role.

The global-suspension route delegates to a server-only helper. That helper rechecks the owner gate, validates target UUID, boolean state and a 12–1000 character reason, then calls the request-bound `platform_owner_set_global_suspension` RPC. It does not mutate profile rows directly.

Live database inspection of project `tqcrorcnawcdlvscztfr` confirmed:
- `private.platform_owner_principal`, `private.platform_capability_grants` and `private.platform_security_audit_events` exist with RLS enabled (not forced).
- `platform_owner_set_global_suspension` is SECURITY DEFINER with an empty search path. It derives the actor from `auth.uid()`, requires JWT AAL2 and the explicit owner predicate, rejects self-suspension and protects the owner principal, locks the target profile, rejects deleted accounts and invalid transitions, and appends the security audit event in the same transaction.
- Capability grant/revoke private functions are SECURITY DEFINER with an empty search path. They derive the actor from `auth.uid()`, require AAL2 and explicit platform-owner authority, validate recipient and reason, lock the target/grant row and append the audit event transactionally.
- The public wrappers are executable by authenticated users, but the underlying private functions enforce owner and MFA authority. This is intentional defense in depth, not proof that UI gating alone secures these operations.
- `has_platform_capability` derives the caller from `auth.uid()`, requires AAL2 and an active, non-deleted, non-suspended profile, and recognizes only the Marketplace moderator capability.

## Migration-source boundary

The live migration ledger confirms these platform-owner and capability migrations are already applied:
- `20261220072311` — platform-owner principal foundation.
- `20261220072344` — platform-owner RPC privilege hardening.
- `20261220072520` — platform-owner server RPC hardening.
- `20261223100000` through `20261223109000` — capability grants, audit, authorization, Marketplace moderation, catalogue-editor capability, global suspension and Marketplace suspension guards.

The migration SQL files and SQL acceptance scripts were deliberately not copied or executed in this port. Their source must be reconciled separately against the live ledger and the actual deployed definitions before they are restored to the integration migration history. Do not replay these migrations against the live project.

## Remaining blockers

1. TypeScript/Vitest tests have been ported but have not been executed in this environment. No typecheck, lint, production build or browser acceptance is claimed.
2. SQL acceptance files remain absent from integration and need source reconciliation; no SQL test was run.
3. The live database migration ledger is ahead of the integration migration source tree. This is a source-history/reproducibility gap, not a reason to apply migrations again.
4. The platform-owner account directory and capability UI have only been source-reviewed. Their behavior must be tested with an MFA-verified owner, moderator, ordinary authenticated user, suspended account and unauthorized session.
5. Global suspension's effects across every Marketplace discovery, booking, provider and legacy RPC path still require end-to-end regression acceptance. The live ledger contains dedicated guards, but source-level and runtime coverage remain outstanding.
6. Owner catalogue UI is now present, but no plans or feature catalogue data were seeded. Subscription enforcement remains blocked by design; no payment, renewal, refund, commission or M-Pesa activation is introduced by this port.

## Change boundary

- Changes were committed only to `integration/full-reconciliation`.
- No changes were made to `main` or the donor branch.
- No live database writes, migrations, cron changes, payments, deployment or production release were performed.
- No tests, typecheck, lint, build or browser acceptance are represented as passing.
