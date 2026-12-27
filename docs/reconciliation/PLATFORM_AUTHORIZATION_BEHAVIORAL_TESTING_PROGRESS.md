# Platform Authorization Behavioral Testing and Hardening — Progress

Date: 2026-12-27  
Branch: `integration/full-reconciliation`  
Scope: source review plus read-only inspection of the existing `lilland-salon` database. No application code or database objects were changed in this sequence.

## Executive result

The current authorization implementation has strong server-side and database-side controls in the reviewed paths. The live database function bodies confirm request-actor binding through `auth.uid()`, MFA assurance-level checks (`aal2`), explicit platform-owner or moderator-capability checks, fixed empty search paths on privileged functions, and authenticated-only execution for the reviewed RPCs.

**Release acceptance is still blocked by missing behavioral test evidence.** The existing Vitest coverage is predominantly source-text assertion; the global-suspension route test mocks the owner gate and RPC. The SQL acceptance scripts explicitly state that owner/MFA/grant/revoke allow-deny testing requires authenticated JWT fixtures in a disposable Supabase environment. No such fixture suite was run in this pass.

## Reviewed application source

- `lib/platform-owner.ts`: obtains request-bound Auth claims, requires a subject and `aal2`, then calls the service-role-only owner predicate with the subject from verified claims.
- `lib/platform-capabilities.ts`: obtains request-bound Auth claims, requires `aal2`, and calls the request-bound `has_platform_capability` RPC.
- `lib/platform-global-suspension.ts`: requires the platform-owner gate before parsing the request and invokes the global-suspension RPC through the request-bound Supabase client.
- `app/platform-owner/actions.ts`: capability grant/revoke and catalogue actions call the owner gate before mutation; grant rejects self-grant and accepts only `marketplace_moderator`; revoke also supports retiring legacy `catalogue_editor` grants.
- `app/platform-owner/capabilities/page.tsx`: requires the owner gate before system-wide account reads and obtains grants through the owner-only listing RPC.

## Live database inspection (read-only)

Reviewed function definitions, security mode, search-path configuration and effective EXECUTE privileges in project `tqcrorcnawcdlvscztfr`.

### Platform-owner authority

- `platform_owner_grant_capability` and `platform_owner_revoke_capability` derive the actor from `auth.uid()`, require JWT `aal2`, require `public.is_platform_owner(v_actor)`, reject self-targeting, validate capability and reason, and append a security-audit event in the same database transaction.
- Grant additionally requires an existing Auth user with an active, non-suspended, non-deleted profile and locks the target profile row.
- `platform_owner_list_capability_grants` and `platform_owner_list_security_audit_events` are SECURITY DEFINER, use an empty search path, derive the actor from `auth.uid()`, require `aal2` and the owner predicate, and bound the audit-list limit.
- `platform_owner_set_global_suspension` is SECURITY DEFINER with an empty search path. It derives the actor from `auth.uid()`, requires `aal2` and owner authority, rejects self-suspension and protected-owner targets, locks the target profile, rejects invalid state transitions, and appends the audit event transactionally.

### Marketplace moderation

- `private.has_platform_capability` derives the caller from `auth.uid()`, accepts only the Marketplace moderator capability, requires `aal2`, rejects suspended/deleted profiles, and permits the platform owner or a non-revoked explicit grant.
- Application review and independent-review moderation derive the actor from `auth.uid()` and use the capability helper. The helper supplies the MFA check for these paths.
- The moderation queue function checks the same capability helper before returning pending review data.
- Reviewed public wrappers and privileged functions have fixed search paths. The inspected public RPCs deny EXECUTE to `anon` and `service_role` and allow `authenticated`; private privileged functions also deny `anon` and `service_role` and allow `authenticated` where required by the wrapper/RPC design.

## Test coverage findings

Existing tests inspected:

- `tests/platform-owner-principal.test.ts`
- `tests/platform-global-suspension-route.test.ts`
- `tests/platform-owner-control-centre.test.ts`
- `tests/platform-owner-catalogue-actions.test.ts`
- `tests/platform-owner-price-version.test.ts`

The first, third, fourth and fifth tests primarily assert source strings and ordering. The suspension route test verifies request validation and that the mocked owner gate is called before the mocked RPC, but it does not exercise actual JWT claims, MFA assurance, database owner identity or RPC authorization.

The two SQL acceptance scripts inspected are structural checks. Their own comments reserve behavioral owner/MFA/grant/revoke and moderation allow/deny checks for authenticated JWT fixtures in a disposable Supabase environment.

## Findings and status

| Priority | Finding | Status |
|---|---|---|
| P1 | No executed authenticated JWT fixture suite proves owner vs non-owner, AAL1 vs AAL2, suspended/deleted actor, moderator grant/revocation and global-suspension allow/deny behavior. | Open — release acceptance blocker |
| P1 | Existing route/unit tests mock the authorization boundary, so they do not prove the real server gate or database ACL/body behavior. | Open — add integration coverage |
| P2 | Current static source tests are brittle and can pass without exercising runtime behavior. | Open — retain as supplementary tests, not acceptance evidence |
| Positive | Reviewed grant/revoke, owner-list, global-suspension and moderation RPC bodies derive actor identity from `auth.uid()` and enforce owner/capability plus MFA checks. | Source and live catalog verified |
| Positive | Reviewed privileged functions use fixed empty search paths and the inspected RPC ACLs deny anon/service-role execution. | Live catalog verified |

## Required next acceptance work

1. Build a deterministic disposable Supabase test environment with owner, ordinary authenticated user, moderator, revoked moderator, suspended profile and deleted profile fixtures.
2. Exercise both AAL1 and AAL2 JWTs. Assert that owner-only reads and mutations reject non-owner and AAL1 actors.
3. Assert grant/revoke success only for the AAL2 owner; reject self-grant, inactive recipients, invalid capabilities and invalid reasons; verify grant history and audit rows are atomic.
4. Assert moderator RPCs and protected profile/portfolio/verification transitions allow an active AAL2 moderator and deny ordinary, revoked, AAL1, suspended and deleted actors.
5. Assert global suspension rejects non-owner, AAL1, self-target, protected-owner target, deleted target and invalid transitions; verify the state change and audit record commit or roll back together.
6. Run the Vitest suite and SQL acceptance scripts only in the disposable environment, record exact commands/results, then add focused runtime tests where the current suite only checks source text.

## Execution boundary

- Live Supabase was queried read-only. No rows or schema objects were changed.
- No migration was applied; no live authorization action was invoked.
- No Vitest, SQL acceptance script, typecheck, build or browser acceptance was executed in this pass.
- No production deployment or merge to `main` was performed.
- Production deployment and live database writes remain separately gated by explicit approval.
