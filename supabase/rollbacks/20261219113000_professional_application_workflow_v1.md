# Rollback guidance — professional application foundation v1

Migration: `20261219181048_professional_application_workflow_v1.sql`

## Forward validation
Run `supabase/tests/professional_application_workflow_security_acceptance.sql` on an isolated Supabase branch after applying the migration. Also verify that a service-role call to `create_professional_application(uuid,text[])` creates one draft application, seven initial section markers, and an append-only creation event.

## Application behaviour
The professional signup route now initializes a draft application after it creates the auth identity and records legal consent. If consent recording or application initialization fails, the route deletes the newly created auth user; the user foreign-key cascade removes any partial consent/application rows.

## Rollback
Do not apply this rollback after real applications or qualification/policy data have been recorded. Preserve/export application history first. Disable the professional signup route and any application workflow endpoints before considering a schema rollback. If a rollback is approved on an isolated database with no retained data, drop the service-only initializer function first, then the event trigger/function, then the dependent tables in this order: `professional_application_events`, `professional_application_sections`, `professional_qualifications`, `professional_booking_policies`, `professional_payout_readiness`, `professional_applications`. Never remove or rewrite historical migrations.
