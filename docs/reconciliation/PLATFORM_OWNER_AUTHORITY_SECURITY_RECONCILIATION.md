# Platform-Owner Authority, Authorization and Security Reconciliation

**Integration branch:** `integration/full-reconciliation`  
**Integration head before this report:** `a6e4c9dad3f97863c895f04042b1b0512d28491e`  
**Security source branch reviewed:** `security/platform-capability-remediation` at `d679b5e8ffeae2414e46d9f37cdcce64c3fc9563`  
**Live database inspected:** existing `lilland-salon` project, ref `tqcrorcnawcdlvscztfr`  
**Review type:** branch-tree/source comparison plus read-only live PostgreSQL catalog inspection. No functional code was ported.

## Executive assessment

The security branch contains a coherent platform control-plane model that is materially stronger than the legacy global-admin/tenant-role model. The live database has the principal/capability/audit foundations, the owner/MFA-gated RPCs, and the global-suspension guard migrations already applied. The principal integration problem is therefore source reconciliation: the integration branch does not yet contain the platform-owner application, platform capability libraries, or the corresponding migration source chain. The live schema must not be recreated by replaying those already-applied migrations.

The inspected database catalog supports the intended fail-closed model: the private platform tables have RLS enabled, no policies, and no direct table privileges for anon, authenticated, or service_role; capability/audit mutation is mediated by guarded functions and immutable-history triggers. This was a catalog inspection, not a behavioral security acceptance test.

## Branch comparison

### Integration branch

The integration tree contains the earlier document `docs/reconciliation/PLATFORM_CAPABILITY_AUDIT.md`, but the reviewed tree does not contain the platform-owner app routes/pages, `lib/platform-owner.ts`, `lib/platform-capabilities.ts`, `lib/platform-global-suspension.ts`, or the platform capability/global-suspension migration chain.

### Security branch

The security branch contains:
- Platform-owner control centre, account directory, capability management, subscription management, security-audit UI and server actions.
- Server-only owner and capability gates, plus a global-suspension route helper.
- Capability grant ledger, platform security audit ledger, capability authorization, Marketplace moderation capability/RLS changes and global suspension migrations.
- Structural acceptance SQL for capability authorization, global suspension, security foundation, Marketplace moderation and subscription catalogue authority.

The security branch is the implementation donor. It must be reviewed and ported as a dependency-ordered unit; do not cherry-pick UI or individual migrations in isolation.

## Live database findings

### 1. Migration ledger is ahead of integration source

The live ledger confirms these platform-security migrations are applied:
- `20261223100000_platform_capability_grants_foundation_v1`
- `20261223101000_platform_security_audit_foundation_v1`
- `20261223102000_platform_capability_authorization_v1`
- `20261223103000_marketplace_moderation_capability_v1`
- `20261223104000_marketplace_moderation_rls_capability_v1`
- `20261223105000_subscription_catalogue_editor_capability_v1`
- `20261223106000_platform_global_suspension_v1`
- `20261223107000_marketplace_global_suspension_booking_guard_v1`
- `20261223108000_marketplace_global_suspension_provider_guard_v1`
- `20261223109000_marketplace_legacy_discovery_suspension_guard_v1`

The ledger also contains the later subscription-owner authority migrations `20261224101500` and `20261224110000`, and the provider trial/Free fallback migration `20261224120000`.

**P1 source/ledger reconciliation:** the complete applied chain is not represented in the integration branch. Recover and reconcile exact source and hashes from the security branch. Do not apply or replay any of these migrations against the live database.

### 2. Private control-plane tables are fail-closed at the catalog level

Live catalog inspection found:
- `private.platform_capability_grants`
- `private.platform_owner_principal`
- `private.platform_security_audit_events`

All three have RLS enabled, no RLS policies, and no direct SELECT/INSERT privileges for anon, authenticated or service_role. The two history tables have live BEFORE UPDATE and BEFORE DELETE triggers:
- `platform_capability_grant_history_guard`
- `platform_security_audit_append_only_guard`

RLS is enabled but not forced. The lack of direct role grants is the primary browser/service-role boundary observed in the catalog. These controls do not make the database tamper-proof against a privileged database owner/superuser; operational audit export, retention and incident preservation remain necessary.

### 3. Function ACL and execution model

Catalog inspection found the private capability helper and grant/revoke functions are SECURITY DEFINER with an empty search_path. Their EXECUTE privilege is available to authenticated and denied to anon and service_role. The public grant/revoke wrappers are SECURITY INVOKER and delegate to the private guarded functions. The public capability reader is also an invoker wrapper.

The live global-suspension RPC is SECURITY DEFINER with an empty search_path, executable by authenticated and denied to anon/service_role. Its body derives the actor from `auth.uid()`, requires JWT AAL2 and the platform-owner principal, locks the target profile, protects the singleton owner, rejects deleted accounts and invalid state transitions, and writes the security audit event in the same transaction.

### 4. Global suspension reaches Marketplace discovery and booking paths

The live private SECURITY DEFINER implementations for:
- `get_independent_professional_booking_options`
- `search_independent_marketplace`
- `get_independent_professional_reputation`
- `filter_independent_marketplace_available_services`
- `preview_independent_marketplace_service_slots`

contain active-owner checks against `profiles.suspended_at` and `profiles.deleted_at`. The private `confirm_independent_booking` implementation also requires an active, non-deleted customer. Public SQL wrappers delegate to these private implementations; checking the wrapper text alone would incorrectly suggest the guards are absent.

**P1 source gap:** the three global-suspension guard migrations (070/080/090) are live and present in the security branch, but their source is absent from integration. Preserve the exact implementations and signatures when reconciling.

### 5. MFA and actor binding

The security-branch TypeScript gates use request-bound `supabase.auth.getClaims()`, derive the subject from verified claims, require `aal2`, and then check owner/capability authority. Privileged database functions independently repeat actor/AAL2/owner checks. The global suspension route uses the request-bound user client for the mutation rather than passing a browser-supplied actor ID.

The grant UI action rejects self-grant and restricts new grants to `marketplace_moderator`; legacy `catalogue_editor` is retained only for historical revocation. Later subscription-owner authority migrations narrow catalogue write authority back to the platform owner. Preserve that final state; do not restore intermediate catalogue-editor write access.

## Findings and release gates

### P1 — Integration branch is missing the platform control plane

The platform-owner UI/actions, server-only authorization helpers, global suspension route, and associated migration sources are absent from integration. This blocks a complete Salon/Marketplace owner workflow even though much of its database foundation is already live.

**Required:** reconcile the exact donor files and dependencies into integration after the source-level review; retain the existing branch and do not merge to main.

### P1 — Live schema and integration migration source are divergent

The live database already has the platform authority and suspension chain, including the three later Marketplace suspension guard migrations. Replaying the chain is unsafe and unnecessary.

**Required:** restore source history in integration without applying DDL. Compare each migration's exact body and live function definition before any future migration decision.

### P1 — Behavioral authorization acceptance has not been executed

The donor acceptance SQL explicitly describes structural checks and defers behavioral owner/non-owner/MFA/grant/revoke/suspension tests to authenticated JWT fixtures in a disposable environment. No such runtime test was performed in this sequence.

**Required before release:** exercise owner AAL2, owner AAL1, moderator AAL2, ordinary authenticated users, suspended/deleted users, anon and service_role. Test direct table access, grant/revoke, audit read/write, moderation, global suspension/restoration, and audit-failure rollback. Include cross-tenant and unauthorized target cases.

### P2 — Audit operations and retention need an operational runbook

The append-only triggers and transactional writer protect ordinary application mutation paths. They do not provide cryptographic tamper evidence against a database superuser.

**Required:** define retention, export cadence, backup/restore, alerting for privileged events, and incident-response access to independently preserved audit copies.

### P2 — Keep platform authority distinct from Salon tenant roles

Do not model platform owner or Marketplace moderator as Salon owner/admin/manager roles. Platform capabilities must remain separate from salon memberships and branch assignments. Moderator authority must not imply subscription catalogue authority, global suspension authority or platform audit-reader access.

## Reconciliation disposition

1. Use `security/platform-capability-remediation` as the source donor for the platform control plane.
2. Port the full dependency set into `integration/full-reconciliation`: owner UI/actions, server-only gates, global suspension route, tests, and all required source migrations including 070/080/090.
3. Preserve the live migration ledger. No migration replay, schema write or seed operation is authorized by this report.
4. Keep MFA/AAL2 checks and actor derivation in both application and database layers.
5. Keep platform capability and security audit ledgers private, append-preserving and separate from tenant audit logs.
6. Keep subscription catalogue mutation owner-only; historical catalogue-editor grants must remain ineffective and revocable.
7. Do not call this subsystem release-accepted until disposable behavioral tests and authenticated browser acceptance pass.

## Verification boundary

- Reviewed integration and security branch trees and selected source files.
- Queried the existing live database migration ledger, function definitions/ACLs, RLS flags, direct table privileges and history triggers using read-only SQL.
- No live rows were changed.
- No migration was applied, replayed or generated.
- No application code was ported in this sequence.
- No tests, typecheck, build, browser acceptance or deployment were run.
- No merge to main was performed.
