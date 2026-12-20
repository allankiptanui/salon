# Phase 2D Sequence 55 — private trigger function ACL hardening

**Branch:** `feature/independent-marketplace-booking`  
**Supabase project:** existing Lilland Salon (`tqcrorcnawcdlvscztfr`)  
**Migration applied:** `20261220123144_independent_reschedule_trigger_acl_hardening_v1`

## Finding

The residual private-schema SECURITY DEFINER ACL inventory found one function with a null function ACL (therefore default PUBLIC EXECUTE):

`private.release_pending_independent_reschedules()`

The function returns `trigger`, is attached only to `public.independent_appointments` as an AFTER UPDATE OF status trigger, and is not an RPC-style function that can be directly invoked with normal SQL/PostgREST arguments. The trigger cancels pending reschedule requests and associated held slot reservations when an appointment moves away from confirmed.

The table grants show authenticated users have SELECT only on `independent_appointments`; direct UPDATE is service-role-only. No cron job or dependent function calls this trigger function. Thus the PUBLIC EXECUTE default was unnecessary exposure, not a demonstrated direct exploit.

## Remediation

Applied migration `independent_reschedule_trigger_acl_hardening_v1` (version `20261220123144`):

- Replaced the trigger function with the same cleanup behavior.
- Changed to an empty search path and retained schema-qualified table references.
- Revoked EXECUTE from PUBLIC, anon and authenticated.
- Granted EXECUTE to service_role only.
- Preserved the existing trigger attachment and transition semantics.

## Verification

- Catalog confirms SECURITY DEFINER, empty search path, anon EXECUTE false, authenticated EXECUTE false, service_role EXECUTE true.
- The function remains attached to `independent_appointments`.
- A transaction-scoped probe created a temporary table and attached the trigger function, then fired it under service_role. The trigger completed successfully and the transaction rolled back.
- No appointment, reschedule request or slot-hold rows were changed.
- Source-contract tests passed CI run #3564: dependency audit, type check, lint, unit tests, production build and anonymous/mock browser acceptance.

## Exposure configuration limitation

The database does not expose a readable `pgrst.db_schemas` runtime setting or role/database override through the available SQL interface, and project metadata does not include the Supabase API exposed-schema configuration. Therefore, this sequence does not claim that the private schema is or is not PostgREST-exposed. No broad private-schema USAGE or function-grant revocation was attempted because authenticated marketplace RPCs intentionally call private functions.

**Result:** The only private SECURITY DEFINER function with default PUBLIC EXECUTE is now explicitly restricted to service_role; the trigger continues to work under a rolled-back probe.
