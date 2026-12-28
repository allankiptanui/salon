# Inventory PostgreSQL CI harness

## Purpose

The `Inventory PostgreSQL acceptance` workflow executes the inventory migration chain and every inventory structural acceptance SQL file against a disposable PostgreSQL 17 service. It does not connect to Supabase, use production credentials, or deploy the application.

## Why this is an inventory-only harness

The current repository migration directory does not create the tenant prerequisite tables already present in the selected live database: `salons`, `salon_branches`, `salon_memberships`, `salon_customers`, and `salon_branch_assignments`. The broader application migration set also references provider-account tables whose original creation is not represented by this migration chain.

A blind `supabase db reset` would therefore test an incomplete clean-room application history rather than isolate the inventory changes. The CI harness deliberately does not replay unrelated historical migrations or fabricate the rest of the application schema.

Instead, `inventory_ci_tenant_prerequisites.sql` creates only the tenant tables and columns required by the inventory chain. Their columns, role values, composite branch key, and branch-assignment foreign keys were checked read-only against the existing `lilland-salon` project. It adds a minimal `auth.uid()` shim and Supabase database roles required by the inventory authorization functions. These objects exist only in the disposable CI database.

## Workflow

On matching pushes or pull requests to `integration/full-reconciliation`, or on manual dispatch, the workflow:

1. Starts a disposable PostgreSQL 17 service.
2. Creates the isolated tenant prerequisite fixture.
3. Applies every `*inventory*.sql` migration in lexical/timestamp order with `ON_ERROR_STOP`.
4. Runs every `supabase/tests/inventory_*_acceptance.sql` assertion file.
5. Runs the inventory foundation postcondition verifier.

Any SQL error or failed assertion stops the job. No secrets are required.

## Scope and limits

This harness is a real PostgreSQL execution gate for the inventory migration subset and its structural assertions. It does not prove compatibility with every historical application migration, the full Supabase Auth/REST runtime, browser workflows, or concurrency behavior under competing sessions. Those require separate integration and transactional tests.

The fixture is intentionally not a production migration and must never be applied to the linked Supabase project. The live database remains read-only for this sequence. The separate missing clean-room tenant/provider foundation in the repository remains a broader migration-reconciliation item; this CI harness does not conceal or resolve that gap.
