# Professional application submission and review — static audit

**Scope:** source-only review of `20261219181048_professional_application_workflow_v1.sql`,
`20261219181057_professional_application_submission_review_v1.sql`,
`20261219181102_professional_application_submission_authorization_hardening_v1.sql`, the submission/review
routes and the two relevant UI components on `feature/independent-marketplace-booking`.

**Execution status:** all five onboarding migrations were applied successfully to the Lilland Salon Supabase project on 2026-12-19. Supabase recorded versions `20261219181043`, `20261219181048`, `20261219181052`, `20261219181057`, and `20261219181102`; feature-branch migration filenames now match those recorded versions. The structural SQL acceptance script ran successfully against the live schema. No authenticated professional/admin lifecycle was executed because dedicated test identities are not yet available.

## Positive controls observed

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
  `private.is_platform_admin()` in the database. Its existing definition was inspected in
  `20261217102159_professional_verification_and_moderation_workflows_v1.sql`: it requires
  `profiles.role='admin'`, `suspended_at is null`, and `deleted_at is null`. The HTTP route
  independently checks the active admin profile and calls the RPC through the session client.
- Both functions revoke execution from `PUBLIC` and `anon`, then grant execution to
  `authenticated`. The review RPC has a database-side admin gate; route-only authorization
  is not the sole control. The new submission-hardening migration retains the same grants.
- The application tables introduced in the foundation migration have RLS enabled and direct
  access revoked from `public`, `anon` and `authenticated`; server-side service-role
  access is used for application progress and moderation context.
- Application events are protected against direct update/delete. The trigger explicitly
  permits a cascade delete path when the parent application/account is deleted.
- Request-changes and final-rejection are distinct application statuses. The submission RPC
  permits only `draft` and `changes_requested`; it rejects `rejected`, approved and
  in-review states. The provider UI also hides the resubmit action for final rejection.

## Remaining acceptance items

1. **Confirm the deployed helper matches the migration source.** The repository definition
   of `private.is_platform_admin()` is sound: it reads `public.profiles` and requires the
   admin role plus null suspension/deletion timestamps. Confirm the deployed database has
   applied that exact helper definition before isolated acceptance.
2. **Partially verified; lifecycle test remains.** The live acceptance script confirmed the
   existing profile moderation audit trigger is present. Authenticated approval and
   request-changes transitions still need to be exercised with isolated test identities.
3. **Schema linkage verified; runtime lifecycle remains.** The live database has the profile
   link column, unique partial index, and server-side link guard. The authenticated setup and
   submission flow still needs a dedicated end-to-end run.
4. **Grants and RLS verified; ownership review remains.** Live checks confirmed the workflow
   tables have RLS enabled, no direct `anon`/`authenticated` SELECT access, and service-role
   SELECT access. The acceptance script confirmed the submission/review RPC execution grants.
   Both RPCs are owned by `postgres`, use `search_path=pg_catalog, public, auth, private`,
   deny `anon` execution, and allow `authenticated` execution as intended. The review RPC
   performs the platform-admin check inside the database function.
5. **Review-queue visibility remains to be exercised.** Confirm the queue displays submitted
   applications, removes approved/rejected applications from pending review, and shows
   changes-requested feedback without duplicate queue entries.
6. **Resolved in `20261219181102`.** The replacement submission RPC now checks
   `provider_accounts.provider_type='independent'`, active account status, active owner
   membership, and the owner's non-suspended/non-deleted profile inside the SECURITY DEFINER
   function itself. This closes the direct-RPC bypass identified in the earlier audit.
7. **Resolved in `20261219181102`.** The RPC derives the normalized union of delivery modes
   from active services and rejects a mismatch with the application-level delivery-mode cache
   before validating locations and service areas. The API maps both new database errors to
   actionable feedback.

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

## Additional database validation queries

These are read-only inspection queries for a follow-up audit; they are not migration statements.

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

The initial workflow migration and the later authorization-hardening migration have different
rollback implications:

- `20261219181057` defines both the submission and review RPCs.
- `20261219181102` replaces only the submission RPC body. It does not add tables or change
  application rows, and it leaves the review RPC untouched.

If the hardening migration fails isolated acceptance, do not drop the submission RPC: it
existed before this migration and the application still calls it. Instead, prepare a reviewed
forward-only `CREATE OR REPLACE FUNCTION` migration restoring the prior
`20261219181057` submission function body, then apply that rollback only in the isolated
environment. Preserve all application, event, profile, service, location, availability and
verification rows for diagnosis. Never edit or delete historical migration files.

The rollback procedure is documentation only; it has not been executed.

## Acceptance gate

The database migration gate is complete: all five migrations applied and the structural SQL
acceptance checks passed. The remaining acceptance gate is the authenticated lifecycle using
dedicated test-only professional and administrator accounts; do not substitute live customer
or administrator identities.


## Follow-up hardening migration

The feature branch now includes
`20261219181102_professional_application_submission_authorization_hardening_v1.sql`.
It replaces only the submission RPC body; it does not alter table structures, existing
application lifecycle states, or the administrator review RPC. It adds database-side active
owner/account authorization and derives delivery modes from active services. The existing
`private.is_platform_admin()` helper was verified in repository migration source and is
already correct; no redundant helper replacement was introduced.

The structural SQL acceptance file was executed successfully against the Lilland Salon database.
Live RLS/table privilege checks also passed. Unit tests cover the new error-to-response mappings;
authenticated browser lifecycle acceptance remains outstanding.
