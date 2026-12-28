# Reconciliation technical gate — application CI and migration-source status

**Date:** 2026-12-28  
**Branch:** `integration/full-reconciliation`  
**Verified HEAD:** `70cfcdc69917d9212cf88b58502121d2a7422ed6`

## Application CI result

The latest Application CI run for the verified HEAD completed successfully:

- Run: [52276703545](https://github.com/allankiptanui/salon/actions/runs/52276703545)
- Job: `Typecheck, lint, tests and production build`
- Job conclusion: `success`

The latest Inventory PostgreSQL acceptance run also completed successfully:

- Run: [52276703640](https://github.com/allankiptanui/salon/actions/runs/52276703640)
- Workflow conclusion: `success`

These are CI results for this exact commit, not a claim of authenticated browser acceptance or live-schema application acceptance.

## Migration source inventory correction

The recursive Git tree for the exact HEAD above contains **90 SQL files** under `supabase/migrations/`. This supersedes the earlier 49-file count in the migration audit narrative. The older count was a point-in-time count before subsequent source restorations and inventory migration additions.

The migration ledger audit remains valid as a warning about provenance: a matching filename or normalized migration name is not proof of SQL-content equivalence. The CSV manifest must be refreshed against the current tree before any migration-directory consolidation decision.

## Last missing-source failure

The final missing-source failure in the Marketplace/provider acceptance suite was addressed by commit:

- `70cfcdc69917d9212cf88b58502121d2a7422ed6`
- `fix(db): restore applied independent reschedule RPC source`
- Added `supabase/migrations/20261219204238_independent_reschedule_read_rpc_invoker_wrappers_v1.sql`

The migration version corresponds to an already-recorded live ledger version. This is a source-history restoration only; it was not applied to the live database.

## Current gate decision

**Application CI: PASS.**  
**Inventory PostgreSQL acceptance: PASS.**  
**Migration provenance and source equivalence: NOT YET PASSED.**  
**Authenticated browser acceptance: NOT YET PASSED.**  
**Live database writes: NOT performed.**

The migration audit still identifies ten historical SQL sources absent from all inspected branch trees, plus 93 name-only matches requiring content/schema equivalence review. These must not be recreated as replayable historical migrations or applied merely to make the repository's migration count match the live ledger.

The six pending provider/signup/cleanup/booking-window migrations documented in `migration-ledger-audit.md` remain a separate forward-migration acceptance issue. In particular, worker scheduling requires provisioned Vault credentials and a worker endpoint. Do not apply these migrations to the existing Supabase project without separate approval.

## Next technical gate

Proceed to the authorization and API-boundary audit:

1. Inventory all server routes, RPC callers and privileged Supabase clients.
2. Trace each route to its actor, tenant/provider scope, branch scope and capability check.
3. Check SECURITY DEFINER functions, grants, search paths and RLS policies against those call paths.
4. Add or correct automated tests for cross-tenant access, suspended users, missing membership, branch mismatch and unauthorized platform-owner access.
5. Keep any database changes forward-only and separate from live application; request explicit approval before applying them to the existing project.
