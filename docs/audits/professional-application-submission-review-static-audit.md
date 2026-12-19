# Professional application submission and review — static audit

**Scope:** source-only review of `20261219113000_professional_application_workflow_v1.sql`,
`20261219140000_professional_application_submission_review_v1.sql`, the submission/review
routes and the two relevant UI components on `feature/independent-marketplace-booking`.

**Execution status:** static inspection only. No SQL was executed, no live Supabase schema
was queried or changed, and no migration was applied.

## Findings

### Positive controls observed

- Submission derives the actor from `auth.uid()`; it does not accept a caller-supplied user ID.
- Submission requires a confirmed email, an application owned by the actor, a profile owned by
  the actor, and an exact application/profile/provider-account link.
- Submission validates active services, delivery-mode-specific locations/service areas,
  active availability and an eligible verification record before changing either lifecycle
  record. The profile and application updates plus the append-only event insert occur in one
  PostgreSQL function transaction.
- Review accepts only `approve`, `request_changes` or `reject`; it requires a meaningful
  note for the latter two decisions, locks the application and profile, and rejects stale
  lifecycle states.
- Review derives the reviewer from `auth.uid()` and calls
  `private.is_platform_admin()` in the database. The HTTP route independently checks the
  active admin profile and calls the RPC through the session client, preserving the JWT actor.
- Both functions revoke execution from `PUBLIC` and `anon`, then grant execution to
  `authenticated`. The review RPC has a database-side admin gate; route-only authorization
  is not the sole control.
- The application tables introduced in the foundation migration have RLS enabled and direct
  access revoked from `public`, `anon` and `authenticated`; server-side service-role
  access is used for application progress and moderation context.
- Application events are protected against direct update/delete. The trigger explicitly
  permits a cascade delete path when the parent application/account is deleted.
- Request-changes and final-rejection are distinct application statuses. The submission RPC
  permits only `draft` and `changes_requested`; it rejects `rejected`, approved and
  in-review states. The provider UI also hides the resubmit action for final rejection.

### Items requiring resolution before database acceptance

1. **Verify the exact deployed definition of `private.is_platform_admin()`.** The new review
   RPC depends on this helper, but its definition was not present in the two migration files
   inspected for this audit. Confirm that it reads trusted server-controlled role data and
   does not authorize from user-editable metadata. Also confirm how it treats suspended and
   deleted admins. The HTTP route checks those flags, but a caller can invoke the granted
   authenticated RPC directly, so the database helper must enforce the complete admin
   eligibility rule itself.
2. **Verify the existing professional-profile moderation trigger and status constraints.**
   The review RPC sets `publication_status` to `published` or `rejected`, and expects
   `pending_review` as the source state. Confirm the existing check constraint, discoverability
   guard, audit trigger, and any related side effects accept these exact transitions.
3. **Verify the application/profile linkage constraints against the live migration ledger.**
   The application row is unique per user and provider account; the workflow assumes its
   `professional_profile_id` and `provider_account_id` have been linked by the server-side
   progress synchronizer before submission.
4. **Verify grants and function ownership in the target environment.** The SQL text revokes
   `PUBLIC` and `anon` execution and grants `authenticated`; confirm the resulting ACLs,
   owner, and `search_path` after applying to an isolated test database. Both functions are
   `SECURITY DEFINER`, so their effective owner privileges must be intentional.
6. **Enforce active provider ownership inside the submission RPC.** The HTTP setup route
   checks an active `owner` membership and an active independent provider account before
   calling the RPC. The RPC itself currently verifies profile ownership and application linkage
   but does not repeat those membership/account checks. Because `authenticated` has direct
   EXECUTE permission, a former owner whose membership was revoked may still call the RPC
   directly if they retain a valid session and profile ownership. Add database-side checks for
   an active owner membership and active independent provider account before accepting
   submission.
7. **Keep delivery modes consistent at the database boundary.** The submission RPC reads
   `professional_applications.delivery_modes`, while active services also carry delivery
   modes. Confirm the server-side progress synchronizer always keeps these aligned, or have
   the RPC reject a stale/missing mode set before evaluating locations. A direct RPC caller
   must not be able to submit against an incomplete location checklist by relying on stale
   denormalized application modes.
5. **Confirm review-queue visibility after each decision.** The page reads the existing
   moderation queue and joins application status separately. Confirm the existing queue view
   emits only `pending_review` profiles and that the existing profile status trigger/audit
   does not create duplicate queue rows or expose a returned application as pending.
6. **Enforce active provider ownership inside the submission RPC.** The HTTP setup route
   checks an active `owner` membership and an active independent provider account before
   calling the RPC. The RPC itself currently verifies profile ownership and application linkage
   but does not repeat those membership/account checks. Because `authenticated` has direct
   EXECUTE permission, a former owner whose membership was revoked may still call the RPC
   directly if they retain a valid session and profile ownership. Add database-side checks for
   an active owner membership and active independent provider account before accepting
   submission.
7. **Keep delivery modes consistent at the database boundary.** The submission RPC reads
   `professional_applications.delivery_modes`, while active services also carry delivery
   modes. Confirm the server-side progress synchronizer always keeps these aligned, or have
   the RPC reject a stale/missing mode set before evaluating locations. A direct RPC caller
   must not be able to submit against an incomplete location checklist by relying on stale
   denormalized application modes.
5. **Confirm review-queue visibility after each decision.** The page reads the existing
   moderation queue and joins application status separately. Confirm the existing queue view
   emits only `pending_review` profiles and that the existing profile status trigger/audit
   does not create duplicate queue rows or expose a returned application as pending.

## SQL-specific observations

- Both new functions set `search_path = pg_catalog, public, auth, private`. Table references
  and the admin helper are schema-qualified, and `pg_catalog` is first. Keep schema-qualified
  references if these functions are revised.
- The submission function locks the application before the profile; the review function uses
  the same lock order. This reduces the risk of submit/review deadlocks.
- A request-changes decision intentionally maps the profile to `rejected` while the
  application status becomes `changes_requested`. This relies on the existing profile
  update policy allowing the owner to edit a rejected profile and the submission RPC allowing
  that profile state for resubmission. Test this against the actual profile constraints and
  triggers.
- The submission function requires at least one active service, not necessarily a published
  service. Confirm this is the intended readiness contract: the profile is not discoverable
  until approval, and service publication remains a separate post-approval action.
- The `v_location_count` aggregate is used only for the no-delivery-mode fallback; explicit
  studio/mobile requirements are checked separately. Keep these checks aligned with the
  service delivery-mode editor if that model changes.

## Acceptance gate

Do not apply this migration to the live project based only on this static review. First resolve
items 1–5, apply to an isolated Supabase test environment, run the fixture lifecycle tests,
inspect the resulting ACLs/RLS/advisors, and then run authenticated browser acceptance using
dedicated test-only professional and administrator accounts.

## Isolated-environment validation queries

Run these only against the isolated test project after applying the migration. They are
inspection queries, not migration statements.

```sql
-- Function owner, SECURITY DEFINER flag, and effective search_path.
select
  p.oid::regprocedure as function_signature,
  pg_get_userbyid(p.proowner) as owner,
  p.prosecdef as security_definer,
  p.proconfig as function_settings,
  p.proacl as function_acl
from pg_proc p
where p.oid in (
  'public.submit_professional_application(uuid)'::regprocedure,
  'public.review_professional_application(uuid,text,text)'::regprocedure
);

-- RLS and table ACLs for the application workflow tables.
select
  c.oid::regclass as table_name,
  c.relrowsecurity as rls_enabled,
  c.relforcerowsecurity as rls_forced,
  c.relacl as table_acl
from pg_class c
where c.oid in (
  'public.professional_applications'::regclass,
  'public.professional_application_sections'::regclass,
  'public.professional_application_events'::regclass
);

-- Policies attached to the workflow tables.
select schemaname, tablename, policyname, roles, cmd, qual, with_check
from pg_policies
where schemaname = 'public'
  and tablename in (
    'professional_applications',
    'professional_application_sections',
    'professional_application_events'
  )
order by tablename, policyname;

-- Definition of the database admin predicate and profile status triggers.
select pg_get_functiondef('private.is_platform_admin()'::regprocedure);

select
  t.tgname,
  pg_get_triggerdef(t.oid) as trigger_definition
from pg_trigger t
where t.tgrelid = 'public.professional_profiles'::regclass
  and not t.tgisinternal
order by t.tgname;
```

## Rollback notes

This migration adds/replaces the two lifecycle RPC definitions; it does not create or drop
application data tables. If isolated acceptance fails:

1. First disable the new admin review action and revert the provider submission caller so no
   application code invokes either RPC.
2. Then remove only these new function signatures in the isolated environment:
   `drop function if exists public.review_professional_application(uuid,text,text);`
   `drop function if exists public.submit_professional_application(uuid);`
3. Do not delete application, event, profile, service, location, availability or verification
   rows as part of rollback. The RPCs may already have performed valid lifecycle transitions;
   preserve those records for diagnosis and reconcile them deliberately.
4. Do not edit or delete historical migration files. Any corrected database behavior must be
   delivered in a new forward-only migration after review.

These steps are notes for a future isolated test environment only. They have not been executed.
7. **Keep delivery modes consistent at the database boundary.** The submission RPC reads
   `professional_applications.delivery_modes`, while active services also carry delivery
   modes. Confirm the server-side progress synchronizer always keeps these aligned, or have
   the RPC reject a stale/missing mode set before evaluating locations. A direct RPC caller
   must not be able to submit against an incomplete location checklist by relying on stale
   denormalized application modes.
5. **Confirm review-queue visibility after each decision.** The page reads the existing
   moderation queue and joins application status separately. Confirm the existing queue view
   emits only `pending_review` profiles and that the existing profile status trigger/audit
   does not create duplicate queue rows or expose a returned application as pending.

## SQL-specific observations

- Both new functions set `search_path = pg_catalog, public, auth, private`. Table references
  and the admin helper are schema-qualified, and `pg_catalog` is first. Keep schema-qualified
  references if these functions are revised.
- The submission function locks the application before the profile; the review function uses
  the same lock order. This reduces the risk of submit/review deadlocks.
- A request-changes decision intentionally maps the profile to `rejected` while the
  application status becomes `changes_requested`. This relies on the existing profile
  update policy allowing the owner to edit a rejected profile and the submission RPC allowing
  that profile state for resubmission. Test this against the actual profile constraints and
  triggers.
- The submission function requires at least one active service, not necessarily a published
  service. Confirm this is the intended readiness contract: the profile is not discoverable
  until approval, and service publication remains a separate post-approval action.
- The `v_location_count` aggregate is used only for the no-delivery-mode fallback; explicit
  studio/mobile requirements are checked separately. Keep these checks aligned with the
  service delivery-mode editor if that model changes.

## Acceptance gate

Do not apply this migration to the live project based only on this static review. First resolve
items 1–5, apply to an isolated Supabase test environment, run the fixture lifecycle tests,
inspect the resulting ACLs/RLS/advisors, and then run authenticated browser acceptance using
dedicated test-only professional and administrator accounts.

## Isolated-environment validation queries

Run these only against the isolated test project after applying the migration. They are
inspection queries, not migration statements.

```sql
-- Function owner, SECURITY DEFINER flag, and effective search_path.
select
  p.oid::regprocedure as function_signature,
  pg_get_userbyid(p.proowner) as owner,
  p.prosecdef as security_definer,
  p.proconfig as function_settings,
  p.proacl as function_acl
from pg_proc p
where p.oid in (
  'public.submit_professional_application(uuid)'::regprocedure,
  'public.review_professional_application(uuid,text,text)'::regprocedure
);

-- RLS and table ACLs for the application workflow tables.
select
  c.oid::regclass as table_name,
  c.relrowsecurity as rls_enabled,
  c.relforcerowsecurity as rls_forced,
  c.relacl as table_acl
from pg_class c
where c.oid in (
  'public.professional_applications'::regclass,
  'public.professional_application_sections'::regclass,
  'public.professional_application_events'::regclass
);

-- Policies attached to the workflow tables.
select schemaname, tablename, policyname, roles, cmd, qual, with_check
from pg_policies
where schemaname = 'public'
  and tablename in (
    'professional_applications',
    'professional_application_sections',
    'professional_application_events'
  )
order by tablename, policyname;

-- Definition of the database admin predicate and profile status triggers.
select pg_get_functiondef('private.is_platform_admin()'::regprocedure);

select
  t.tgname,
  pg_get_triggerdef(t.oid) as trigger_definition
from pg_trigger t
where t.tgrelid = 'public.professional_profiles'::regclass
  and not t.tgisinternal
order by t.tgname;
```

## Rollback notes

This migration adds/replaces the two lifecycle RPC definitions; it does not create or drop
application data tables. If isolated acceptance fails:

1. First disable the new admin review action and revert the provider submission caller so no
   application code invokes either RPC.
2. Then remove only these new function signatures in the isolated environment:
   `drop function if exists public.review_professional_application(uuid,text,text);`
   `drop function if exists public.submit_professional_application(uuid);`
3. Do not delete application, event, profile, service, location, availability or verification
   rows as part of rollback. The RPCs may already have performed valid lifecycle transitions;
   preserve those records for diagnosis and reconcile them deliberately.
4. Do not edit or delete historical migration files. Any corrected database behavior must be
   delivered in a new forward-only migration after review.

These steps are notes for a future isolated test environment only. They have not been executed.

## SQL-specific observations

- Both new functions set `search_path = pg_catalog, public, auth, private`. Table references
  and the admin helper are schema-qualified, and `pg_catalog` is first. Keep schema-qualified
  references if these functions are revised.
- The submission function locks the application before the profile; the review function uses
  the same lock order. This reduces the risk of submit/review deadlocks.
- A request-changes decision intentionally maps the profile to `rejected` while the
  application status becomes `changes_requested`. This relies on the existing profile
  update policy allowing the owner to edit a rejected profile and the submission RPC allowing
  that profile state for resubmission. Test this against the actual profile constraints and
  triggers.
- The submission function requires at least one active service, not necessarily a published
  service. Confirm this is the intended readiness contract: the profile is not discoverable
  until approval, and service publication remains a separate post-approval action.
- The `v_location_count` aggregate is used only for the no-delivery-mode fallback; explicit
  studio/mobile requirements are checked separately. Keep these checks aligned with the
  service delivery-mode editor if that model changes.

## Acceptance gate

Do not apply this migration to the live project based only on this static review. First resolve
items 1–5, apply to an isolated Supabase test environment, run the fixture lifecycle tests,
inspect the resulting ACLs/RLS/advisors, and then run authenticated browser acceptance using
dedicated test-only professional and administrator accounts.

## Isolated-environment validation queries

Run these only against the isolated test project after applying the migration. They are
inspection queries, not migration statements.

```sql
-- Function owner, SECURITY DEFINER flag, and effective search_path.
select
  p.oid::regprocedure as function_signature,
  pg_get_userbyid(p.proowner) as owner,
  p.prosecdef as security_definer,
  p.proconfig as function_settings,
  p.proacl as function_acl
from pg_proc p
where p.oid in (
  'public.submit_professional_application(uuid)'::regprocedure,
  'public.review_professional_application(uuid,text,text)'::regprocedure
);

-- RLS and table ACLs for the application workflow tables.
select
  c.oid::regclass as table_name,
  c.relrowsecurity as rls_enabled,
  c.relforcerowsecurity as rls_forced,
  c.relacl as table_acl
from pg_class c
where c.oid in (
  'public.professional_applications'::regclass,
  'public.professional_application_sections'::regclass,
  'public.professional_application_events'::regclass
);

-- Policies attached to the workflow tables.
select schemaname, tablename, policyname, roles, cmd, qual, with_check
from pg_policies
where schemaname = 'public'
  and tablename in (
    'professional_applications',
    'professional_application_sections',
    'professional_application_events'
  )
order by tablename, policyname;

-- Definition of the database admin predicate and profile status triggers.
select pg_get_functiondef('private.is_platform_admin()'::regprocedure);

select
  t.tgname,
  pg_get_triggerdef(t.oid) as trigger_definition
from pg_trigger t
where t.tgrelid = 'public.professional_profiles'::regclass
  and not t.tgisinternal
order by t.tgname;
```

## Rollback notes

This migration adds/replaces the two lifecycle RPC definitions; it does not create or drop
application data tables. If isolated acceptance fails:

1. First disable the new admin review action and revert the provider submission caller so no
   application code invokes either RPC.
2. Then remove only these new function signatures in the isolated environment:
   `drop function if exists public.review_professional_application(uuid,text,text);`
   `drop function if exists public.submit_professional_application(uuid);`
3. Do not delete application, event, profile, service, location, availability or verification
   rows as part of rollback. The RPCs may already have performed valid lifecycle transitions;
   preserve those records for diagnosis and reconcile them deliberately.
4. Do not edit or delete historical migration files. Any corrected database behavior must be
   delivered in a new forward-only migration after review.

These steps are notes for a future isolated test environment only. They have not been executed.
