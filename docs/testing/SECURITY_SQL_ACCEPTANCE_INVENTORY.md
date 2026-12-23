# Security Remediation SQL Acceptance Inventory

**Reviewed source:** 367805db4f0edd67ce248fa7533071dc7cdcc565  
**Scope:** SQL acceptance files under supabase/tests/ relevant to the nine platform-security forward migrations.

## 1. Structural/read-only checks

These files inspect catalog metadata, function definitions, grants, RLS, policies, triggers, constraints, and indexes. Their current contents do not insert or update application rows.

| File | Coverage | Fixture requirement |
|---|---|---|
| platform_security_foundation_acceptance.sql | Capability/audit tables, RLS, ACLs, append-only guards, partial unique index, audit event contract | Migrated schema and Supabase roles |
| platform_capability_authorization_acceptance.sql | SECURITY DEFINER, fixed search_path, owner/MFA guard patterns, wrapper ACLs | Migrated schema and roles |
| marketplace_moderation_capability_acceptance.sql | Seven moderation RLS policies, five preserved provider policies, moderation RPC/trigger capability checks | Migrated schema and roles |
| subscription_catalogue_capability_acceptance.sql | Catalogue editor RPC authorization, owner publication checks, publication trigger guards | Migrated schema and roles |
| platform_global_suspension_acceptance.sql | Owner/MFA ACL, row lock, audit call, protected owner, no Salon booking/staff mutation | Migrated schema and roles |
| marketplace_global_suspension_booking_acceptance.sql | Checks both confirmation function definitions contain active-customer guards | No fixtures; despite its header, it does not create a hold or exercise confirmation |
| marketplace_global_suspension_provider_acceptance.sql | Checks public profile, service discovery, slot preview, slot core, search and confirmation definitions | No fixtures; does not perform anonymous discovery or booking behavior |
| authenticated_security_definer_access_acceptance.sql | 14 authenticated SECURITY DEFINER application RPCs, ACLs, fixed search_path and selected authorization guards | Migrated schema and roles |
| professional_application_submission_review_acceptance.sql | Submission/review RPC structure, capability requirement, event triggers | Migrated schema and roles |

Run these after schema restoration and the nine forward migrations. Execute each with psql -v ON_ERROR_STOP=1 against the verified local container. A passing structural test is not proof of runtime RLS behavior.

## 2. Data-dependent rollback test

### provider_subscription_catalog_admin_acceptance.sql

This is a transaction-wrapped behavioral test with a final rollback. It is not self-contained on an empty schema:
- Requires a row in private.platform_owner_principal.
- Requires at least one active, non-deleted non-owner row in public.profiles.
- Uses those existing rows as owner and editor.
- Sets authenticated role/JWT claims to simulate aal2 sessions.
- Creates plan, feature, version, feature mapping, catalogue events and capability audit events, then rolls the transaction back.

Do not run it against an arbitrary database or create its actors by copying production data. Before execution, seed deterministic synthetic local-only owner/editor actors, establish the local owner-principal row, and verify all required profile/auth relationships. If the local schema's owner-principal creation process is not fully understood, stop and inspect the relevant migrations and bootstrap mechanism first.

## 3. Runtime acceptance still missing

The current SQL suite does not provide full end-to-end runtime coverage for several critical behaviors. Add deterministic fixture-driven tests before calling the security phase accepted:

1. Capability authorization: owner with aal2 can grant/revoke; non-owner, owner without aal2, self-grant, inactive/deleted recipient, unknown capability and revoked grant are denied. Confirm audit event atomicity.
2. Marketplace moderation: moderator capability can perform permitted review transitions; ordinary Salon admin, provider, customer, revoked moderator and unauthenticated actor cannot. Exercise RLS SELECT, INSERT, UPDATE, and DELETE against provider-owned rows.
3. Global suspension: owner with aal2 can suspend/restore an eligible account; self and protected platform owner cannot be suspended; ordinary Salon owner/admin cannot globally suspend. Confirm audit event and profile mutation commit or roll back together.
4. Customer booking guard: create a genuine local booking hold, then suspend/delete the customer and prove both confirmation RPC versions reject. Prove active customer confirmation still works.
5. Provider suspension: anonymous discovery, profile/media access, service discovery, slot preview, and booking confirmation all exclude suspended/deleted provider owners; active provider remains discoverable/bookable.
6. Catalogue editor: editor can create drafts only; cannot activate features/plans or publish versions. Owner with aal2 can publish only after every mapped feature is active. Revocation takes effect immediately.
7. Cross-context identity regression: a person with both customer and provider contexts must retain correct Marketplace customer booking access; test the current get_my_independent_bookings role predicate before identity separation.
8. Audit integrity: failed authorization and failed business operations do not leave partial capability, profile, catalogue, or audit writes; successful paired operations write their audit event atomically.

## 4. Execution order

1. Verify restored schema objects, Supabase roles, extensions, and privileges.
2. Apply only the nine reviewed forward migrations to the local disposable database, in timestamp order.
3. Run the nine structural/read-only SQL files in Section 1.
4. Create deterministic synthetic Auth/profile/provider/booking fixtures locally.
5. Run the rollback-only catalogue behavior test after its fixture preconditions are asserted.
6. Add and run the missing runtime SQL/RLS behavior tests in Section 3.
7. Run authenticated API/browser acceptance with local Supabase URL and local keys only.
8. Run CI-equivalent TypeScript, lint, Vitest and production build checks.

Stop at the first failure. Preserve the SQL output and exact source commit. Never interpret a skipped or fixture-blocked test as a pass.

## 5. Schema-dump boundary

Supabase CLI db dump defaults to schema-only, but it excludes Supabase-managed schemas such as auth and storage, and does not include custom roles. A local Supabase stack supplies its own managed schemas and standard roles, but this means the restored database is a schema baseline, not a byte-for-byte clone of the hosted project. Review custom role requirements, extension availability, grants, and default privileges before applying migrations or trusting authorization results. Do not export or restore production application rows.

## 6. Acceptance status

At the time this inventory was prepared:
- CI typecheck, lint, Vitest, build and anonymous/mock browser checks passed on the reviewed implementation commit.
- No SQL acceptance file has been executed against PostgreSQL in the local environment.
- No authenticated database/RLS behavior suite has passed.
- No authenticated browser acceptance suite has passed.
- No hosted Supabase migration or production deployment has occurred.
