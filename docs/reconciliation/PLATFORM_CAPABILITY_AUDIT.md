# Platform Capability, MFA and Audit Integrity Review

**Review target:** `security/platform-capability-remediation` at `d679b5e8ffeae2414e46d9f37cdcce64c3fc9563`  
**Integration destination:** `integration/full-reconciliation`  
**Review type:** source and migration inspection only; no database or application writes.

## Executive assessment

The platform control-plane security model is materially stronger than the legacy global-admin role model. It separates platform capabilities from Salon membership roles, requires a verified `aal2` session for privileged platform operations, derives actors from the request JWT using `auth.uid()`, and keeps grant/audit ledgers outside tenant-scoped Salon audit records.

The reviewed source contains no confirmed direct bypass of the principal platform-owner or Marketplace-moderator gates. The strongest remaining release blocker is verification: the acceptance files are predominantly structural catalog/ACL assertions, and their comments explicitly defer behavioral allow/deny checks to a disposable Supabase environment. No such tests were run in this review, and no live schema, grants, JWT, MFA, or audit behavior was verified.

## Positive controls confirmed in source

### 1. MFA and identity binding

- `lib/platform-owner.ts` calls request-bound `supabase.auth.getClaims()`, rejects missing subjects, requires `claims.aal === 'aal2'`, then checks the platform-owner principal using a server-only service-role client and the verified subject.
- `lib/platform-capabilities.ts` applies the same verified-claims and AAL2 gate, then calls the request-bound `public.has_platform_capability` wrapper. The SQL helper independently checks `auth.uid()`, `auth.jwt()->>'aal'`, active profile state and the active grant.
- Privileged SQL operations independently repeat the actor, AAL2 and platform-owner checks. The application gate is therefore not the sole authorization boundary.
- The global suspension RPC prevents self-suspension and protects the singleton platform-owner principal.

### 2. Capability grant ledger

- `20261223100000_platform_capability_grants_foundation_v1.sql` creates a private ledger with grant reason, grant actor, grant timestamp, revocation actor, revocation timestamp and revocation reason.
- A partial unique index permits only one active grant per user/capability.
- RLS is enabled and all table privileges are revoked from `public`, `anon`, `authenticated` and `service_role`.
- A trigger rejects DELETE and prevents rewriting original grant facts. It permits only a complete active-to-revoked transition.
- Grant/revoke operations are SECURITY DEFINER functions with an empty search path, actor/MFA/owner checks and audit writes in the same transaction.

### 3. Platform security audit ledger

- `20261223101000_platform_security_audit_foundation_v1.sql` creates a platform-wide audit table separate from tenant-scoped `audit_logs`.
- The audit table has RLS enabled and no direct table grants to browser or service-role database clients.
- UPDATE and DELETE are rejected by an append-only trigger.
- The only application writer is a SECURITY DEFINER function that derives the actor from `auth.uid()`, requires AAL2 and the platform-owner principal, validates event type/reason/metadata, and inserts the event.
- Grant, revoke and global-suspension functions invoke the writer inside the same transaction as the protected mutation. A writer failure therefore aborts the protected mutation rather than silently dropping its audit record.
- The owner-only reader independently checks authenticated actor, AAL2 and owner status and caps the returned rows.

### 4. Global suspension

- `20261223106000_platform_global_suspension_v1.sql` is a request-bound authenticated RPC, not a service-role write endpoint.
- It locks the target profile row, rejects missing/deleted targets and unchanged transitions, protects the platform-owner principal, and writes suspension state plus an audit event atomically.
- The function deliberately does not alter Salon memberships, staff records or appointments. This preserves tenant operations and confirmed bookings while applying platform account controls.
- `lib/platform-global-suspension.ts` validates the request and calls the user-bound RPC; the route delegates to that helper.

### 5. Subscription catalogue authority

- The intermediate `20261223105000_subscription_catalogue_editor_capability_v1.sql` introduces catalogue-editor paths. Those paths are not the final authority model.
- Later migrations `20261224101500_subscription_price_owner_authority_v1.sql` and `20261224110000_subscription_owner_catalogue_authority_v1.sql` move price and catalogue writes to owner/MFA-only RPCs, revoke the legacy catalogue-editor write RPCs, and narrow `private.has_platform_capability` and grant operations so `catalogue_editor` fails closed.
- The revoke path retains support for revoking historical `catalogue_editor` grants. The owner capability UI presents only Marketplace moderator as a grantable capability and retains legacy revocation history.
- The subscription catalogue acceptance file checks the owner/MFA guards, legacy RPC revocations and direct-write guards. Do not cherry-pick the intermediate migration without its later corrective migrations.

## Findings and release gates

### P1 — Runtime security acceptance remains unproven

**Evidence:**  
- `supabase/tests/platform_capability_authorization_acceptance.sql` describes itself as structural and says behavioral owner/MFA/grant/revoke tests require authenticated JWT fixtures in a disposable environment.
- `supabase/tests/platform_security_foundation_acceptance.sql` checks RLS, table grants, triggers and selected ACLs, but does not exercise actual insert/update/delete denial under each database role or attempt audit-writer misuse with real JWTs.
- `supabase/tests/platform_global_suspension_acceptance.sql` explicitly requires runtime owner/non-owner JWT tests in a disposable Supabase environment.
- `supabase/tests/marketplace_moderation_capability_acceptance.sql` likewise defers actual allow/deny behavior to authenticated fixtures.

**Required before release:** run the structural suite against the exact migrated schema, then run behavioral tests with owner AAL2, owner AAL1, moderator AAL2, ordinary authenticated AAL2, suspended/deleted users, anon and service-role contexts. Verify grant, revoke, moderation, audit-read, audit-write, global suspension and restoration allow/deny outcomes. Verify that a failed audit insert rolls back the protected change.

### P1 — Migration ordering and schema-ledger verification are release-critical

The final intended behavior depends on the ordered migration chain:
1. `20261223100000_platform_capability_grants_foundation_v1.sql`
2. `20261223101000_platform_security_audit_foundation_v1.sql`
3. `20261223102000_platform_capability_authorization_v1.sql`
4. `20261223103000_marketplace_moderation_capability_v1.sql`
5. `20261223104000_marketplace_moderation_rls_capability_v1.sql`
6. `20261223105000_subscription_catalogue_editor_capability_v1.sql`
7. `20261223106000_platform_global_suspension_v1.sql`
8. `20261224101500_subscription_price_owner_authority_v1.sql`
9. `20261224110000_subscription_owner_catalogue_authority_v1.sql`

The last two migrations materially tighten the intermediate catalogue-editor model. Confirm the live migration ledger and catalog definitions match the complete final chain before treating the source acceptance tests as representative. Do not apply these migrations as part of this reconciliation pass.

### P2 — Test coverage should assert audit and grant invariants behaviorally

The structural tests inspect function definitions and catalog metadata. Add disposable-database behavioral cases for:
- direct table SELECT/INSERT/UPDATE/DELETE attempts as anon, authenticated and service_role;
- attempted UPDATE/DELETE of grant history and platform audit events;
- duplicate active grant, revoke-then-regrant and legacy catalogue-editor revocation;
- failed audit insertion rolling back grant/revoke/suspension;
- AAL1 rejection even for the platform owner, and AAL2 rejection for a non-owner attempting owner-only actions;
- moderator can moderate Marketplace but cannot read owner capability history, change global suspension, or edit subscription catalogue;
- suspended/deleted moderator immediately loses capability;
- platform-owner principal cannot be suspended by another owner-controlled path or self-suspended.

### P2 — Operational audit visibility and retention need a runbook

The source provides an owner-only recent-event reader capped at 200 rows and an append-only table. Before release, define export/retention, alerting for privileged changes, backup/restore behavior, and how an incident responder obtains a tamper-evident copy. Append-only triggers protect ordinary database mutation paths but do not make a superuser-controlled database cryptographically tamper-proof.

## Code-path review

| Area | Reviewed source | Assessment |
|---|---|---|
| Owner gate | `lib/platform-owner.ts` | AAL2 + verified subject + DB owner predicate |
| Capability gate | `lib/platform-capabilities.ts` | AAL2 + request-bound capability RPC |
| Capability UI | `app/platform-owner/capabilities/page.tsx`, `platform-capability-controls.tsx` | Owner-only page; only moderator can be newly granted; legacy grants remain visible/revocable |
| Audit UI | `app/platform-owner/security-audit/page.tsx` | Owner-only page; request-bound audit reader; errors fail closed |
| Grant/revoke SQL | `20261223102000_platform_capability_authorization_v1.sql`, later narrowed by `20261224110000...` | Actor/MFA/owner checks and atomic audit |
| Marketplace RLS | `20261223104000_marketplace_moderation_rls_capability_v1.sql` | Seven moderation policies use capability; five provider/self-service policies are retained |
| Global suspension | `lib/platform-global-suspension.ts`, `20261223106000...` | User-bound RPC; MFA/owner/row-lock/audit |
| Subscription authority | `20261224101500...`, `20261224110000...` | Owner-only price/catalogue authority in final migration state |

## Reconciliation disposition

- Retain the security branch's platform capability model as the authorization baseline.
- Port the complete ordered migration chain, not isolated files.
- Preserve the distinction between platform capabilities and Salon membership roles; do not add a global Salon role to represent platform authority.
- Keep the platform-owner principal and MFA checks in both application and SQL layers.
- Keep platform audit events separate from branch/tenant audit logs.
- Keep subscription catalogue writes exclusive to the platform owner; legacy catalogue-editor grants must remain ineffective and revocable.
- Do not mark the security subsystem accepted until the live migration/catalog comparison and disposable-database behavioral tests are complete.

## Verification boundary

This report is based on source inspection of the named branch and migrations. No test command was executed. No browser acceptance, live Supabase query, migration application, database write, production deployment or runtime authorization test was performed.
