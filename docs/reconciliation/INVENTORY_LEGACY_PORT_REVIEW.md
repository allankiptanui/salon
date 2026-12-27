# Inventory Legacy Port Review

**Review branch:** `integration/full-reconciliation`  
**Reviewed source:** `feature/inventory` (inventory/workforce source snapshot `d18bef9ff6c7ce64d9845231fd6453d8c996b227`)  
**Integration head reviewed:** `223009f8d9fd42a5e2f0efdcae4388860a99eddd`  
**Review type:** source comparison only; no tests, SQL execution, database writes, or browser acceptance.

## Decision

Do **not** merge or cherry-pick the legacy inventory migration, API routes, server helper, permission additions, or inventory pages as a unit. The branch contains useful UI and workflow concepts, but its data model and authorization assumptions are incompatible with the approved 17-table inventory foundation now on this branch.

## Confirmed incompatibilities

### 1. Two competing schemas use the same table names

The legacy migration `20261214100000_inventory_foundation.sql` creates eight tables, including:

- `inventory_categories`
- `inventory_products`
- `inventory_locations`
- `inventory_stock_balances`

The new foundation migration `20261227121000_inventory_17_table_foundation_v1.sql` also creates those four names, but with different column contracts and relationships. The legacy model stores SKU, barcode, unit, price and reorder data directly on `inventory_products`, and holds stock against a product. The approved model stores catalogue identity on products, stock identity on variants, and supports units, packaging conversion, batches, custody, quality events, multi-line movements and idempotency.

Applying both migrations would fail on duplicate table creation; adapting the legacy API unchanged would produce missing-column and wrong-stock-identity failures even if the duplicate migration were omitted.

### 2. Legacy API and pages are coupled to the old schema

Reviewed source files include:

- `app/api/v1/salon/inventory/products/route.ts`
- `app/api/v1/salon/inventory/transfers/route.ts`
- `lib/salon/inventory-server.ts`
- `lib/salon/inventory.ts`
- `app/app/[role]/inventory/page.tsx`
- `components/inventory/api.ts`

The API and server helper query legacy fields such as `sku`, `barcode`, `unit_of_measure`, `purchase_cost_minor`, `retail_price_minor`, and `product_id` balances. Those fields do not form the new product/variant/price-history contracts. The page also assumes product-level stock and old movement records. These files need a deliberate adapter/rewrite against variants and the new ledger, not direct copying.

### 3. The old permission changes are not approved

The legacy branch adds `inventory:view`, `inventory:view_cost`, `inventory:view_ledger`, `inventory:manage`, `inventory:adjust`, and `inventory:transfer` to the global permission map. It grants inventory visibility to stylists and receptionists and operational permissions to managers/admins.

That is a proposed policy, not user approval. The current integration branch does not contain those permission keys. Do not port the permission map or expose inventory routes until the user confirms the role matrix and the implementation maps each permission to the new tenant/branch model.

### 4. Legacy stock RPCs do not meet the new transfer and audit requirements

Source review of the legacy SQL found:

- Idempotency hashes use MD5 over concatenated text, not the approved actor/operation/payload SHA-256 scheme.
- The transfer RPC checks that the actor can access the source branch, but does not independently authorize the destination branch.
- A transfer posts both legs immediately as a completed paired movement; it does not support draft, request, approval, dispatch, partial receipt, discrepancy reconciliation and completion.
- RPCs accept `p_actor` and `p_salon` arguments. The server routes currently supply them from the verified session and the RPCs are service-role-only, but the database functions do not derive the actor directly from `auth.uid()`; the new write layer should bind actor identity at the trusted boundary and independently validate the tenant and operation.
- The legacy server audit helper logs audit-write errors and continues, rather than aborting the protected operation. Stock RPC audit inserts are transactional, but catalogue create/update routes write audit separately and can return success after audit failure.

These are blockers for reusing the old write path.

## Reusable material

The following may be used as design references after reconciliation, not as drop-in production code:

- Product/category/location form layouts and user-facing validation messages.
- Pagination and filter interaction patterns.
- Stock status presentation and Nairobi-localized timestamps.
- Branch-filter UX and cost-redaction intent.
- Inventory test scenarios, rewritten against the new domain and database model.

The existing `inventory-domain.ts`, `inventory-idempotency.ts`, and `inventory-schemas.ts` on the integration branch remain the intended new domain boundary.

## Integration actions

1. Keep the 17-table foundation as the only target schema; do not apply the legacy eight-table migration.
2. Port UI concepts only after API contracts are redesigned around variants, packaging, custody, batches and the new movement lifecycle.
3. Implement permission checks only after the user approves the matrix.
4. Implement stock writes as audited, transactional, idempotent functions with trusted actor identity, independent source/destination authorization, concurrency controls and compensating reversals.
5. Add API and UI acceptance tests only after those contracts exist.

## Verification status

- Source files fetched and compared: yes.
- Duplicate/incompatible table contracts identified: yes.
- Vitest/typecheck/build executed: no.
- SQL parser or database execution: no.
- Live Supabase schema or migration ledger checked: no.
- Browser acceptance: no.
- Any migration applied: no.


## Live Supabase reconciliation update (read-only, 2026-12-27)

The existing project `lilland-salon` (`tqcrorcnawcdlvscztfr`) was reachable and reported `ACTIVE_HEALTHY`.

- The live migration ledger contains **249** records.
- No recorded migration name/version contains `inventory`.
- The live public schema contains **zero** `inventory_*` tables.
- The live database already contains all five tenant/branch dependency tables used by the new inventory foundation: `salons`, `salon_branches`, `salon_memberships`, `salon_customers`, and `salon_branch_assignments`.
- Read-only column inspection confirms these are populated, existing application tables, not absent dependencies. The live schema includes additional/current columns and constraints such as `salon_branches.code`, `salon_memberships.role`, and the existing branch assignment identity.

### Newly identified migration blocker

`20261227120000_inventory_tenant_dependencies_v1.sql` currently issues unconditional `CREATE TABLE` statements for all five existing dependency tables. It is therefore **not compatible with the inspected live schema as written**: its first `CREATE TABLE public.salons` will fail because that relation already exists. The migration must not be applied.

The migration also attempts a standalone one-salon/one-primary-branch backfill, while the live database already has a salon and two branches. That backfill is not a safe substitute for reconciling existing tenant memberships, branch assignments, and primary-branch state. The migration should be replaced with a dependency-validation/no-op or carefully additive migration that targets only verified missing constraints/indexes, if any. It must not recreate or reseed existing tenancy data.

### Updated release gate

Before any inventory migration is proposed for application:

1. Compare the full source migration directory against the 249 live ledger entries; do not infer that the integration branch's source history is complete.
2. Validate exact live columns, constraints, indexes, RLS policies and grants for all five dependency tables.
3. Remove the duplicate tenant table creation/backfill from the proposed inventory migration chain.
4. Reconcile the 17-table inventory foundation against the actual live Postgres catalog and privilege state.
5. Keep the live database unchanged until a separately approved migration plan is ready.

This inspection was read-only. No SQL migration or data write was executed.


### Additional live-schema constraint mismatch

Read-only catalog inspection also confirmed:

- Live `salon_branches` already has the composite unique key `(salon_id, id)` required by the inventory FKs.
- Live `salon_branch_assignments` already has composite foreign keys to both `salon_branches(salon_id,id)` and `salon_memberships(salon_id,user_id)`.
- Live `salon_memberships.role` explicitly permits `owner`, `admin`, `manager`, `receptionist`, and `staff`.
- The proposed dependency migration's `CREATE TABLE salon_memberships` check constraint permits only `owner`, `admin`, `manager`, and `staff`, omitting the existing `receptionist` membership role.

This further confirms that the proposed dependency migration is not an accurate representation of the existing tenant model. The inventory integration should consume the existing membership and branch-assignment tables, preserve the receptionist role, and avoid replacing or narrowing existing constraints.


## Reconciliation corrections committed

Following the live-schema evidence, two source corrections were committed to `integration/full-reconciliation`:

1. `20261227120000_inventory_tenant_dependencies_v1.sql` is now a validation-only preflight. It no longer creates, reseeds, revokes grants on, or changes the five existing tenant tables. It fails closed if the required tenant tables, composite branch key, branch-assignment foreign keys, or existing five-role membership constraint are absent.
2. `lib/salon/inventory-context.ts` now recognizes the existing `receptionist` membership role when resolving tenant/branch context. This is context resolution only; it does not grant inventory permissions or expose inventory routes.

These changes correct the source-level incompatibilities identified in this review. The SQL preflight has **not** been executed against Supabase, and the TypeScript changes have **not** been typechecked or tested.


### Validation-only preflight predicate check

A read-only SQL query evaluated the same dependency predicates used by the revised tenant preflight against the live catalog. All nine checks returned `true`: the five dependency tables, the composite branch key, both branch-assignment foreign keys, and the membership check containing all five existing roles.

This validates the inspected prerequisites only. It does not execute the migration, prove the 17-table migration is safe to apply, or replace the required full source-vs-live migration reconciliation.


## Source migration inventory versus live ledger

A directory listing of `supabase/migrations` on `integration/full-reconciliation` returned exactly **9 source files**: the seven original numbered baseline files and the two new inventory migrations. The selected live Supabase project has **249 ledger records**.

The live ledger begins with versioned `0015`–`0028` entries and extends through the platform-owner, marketplace and subscription migrations dated 2026-12-24. The integration branch does not currently contain the complete migration source history corresponding to that live ledger.

This is a separate P0 reconciliation gap. The 249 live migrations must not be replayed, and the seven baseline files must not be reapplied to the populated project. The reconciliation must recover/compare the relevant historical source from the existing branches and produce a forward-only migration plan based on actual schema state. The absence of inventory migrations in the live ledger is confirmed; it does not mean the existing database can safely run the entire current integration migration directory from scratch.


## Expanded source-to-ledger comparison across the branch set

I compared the live 249-entry ledger against the migration source directories available on the reviewed branches (security, operations/workforce, Phase 3, independent marketplace and P0 audit).

- **239 ledger entries** match a source file by exact timestamp version or normalized migration name.
- **10 live ledger entries have no matching SQL source file in the reviewed branch set.** These are subscription-catalogue/usage-rollout migrations:
  - `20261220093856` — `platform_owner_subscription_catalog_publication_authority_v1`
  - `20261220095215` — `platform_owner_catalogue_draft_defaults_v1`
  - `20261220100904` — `atomic_subscription_usage_metering_v1`
  - `20261220101452` — `subscription_usage_atomic_idempotency_foundation_v1`
  - `20261220101531` — `subscription_usage_duplicate_rpc_cleanup_v1`
  - `20261220101629` — `platform_owner_feature_classification_drafts_v1`
  - `20261220101636` — `platform_owner_feature_classification_null_guard_v1`
  - `20261220102545` — `platform_owner_subscription_rollout_draft_foundation_v1`
  - `20261220102600` — `platform_owner_subscription_rollout_draft_alias_fix_v1`
  - `20261220102632` — `platform_owner_subscription_rollout_draft_read_model_v1`

The 10 entries above are recorded as applied in Supabase, but their SQL definitions were not found in the reviewed branch source. Do not recreate or reverse-engineer and replay them. Recover their exact source from the original commit/PR/backup before any future schema change that depends on their behavior.

The source tree also contains **20 migration files with no matching live ledger record**:
- `0001_profiles.sql` through `0014_phase2_payment_hardening.sql` (14 original baseline files);
- `20261214100000_inventory_foundation.sql` (the legacy eight-table inventory migration);
- `20261214120000_guest_booking_compulsory_account_completion.sql`;
- `20261214121000_resend_webhook_idempotency.sql`;
- `20261214121500_process_resend_webhooks_atomically.sql`;
- `20261214122000_email_first_delivery_pipeline.sql`;
- `20261214133000_appointment_transactional_email_reliability.sql`.

The inventory legacy migration is **not** recorded as applied and must not be applied: it conflicts with the new 17-table schema contract. The other five timestamped files are also not to be applied merely because they are absent from the ledger; first compare their effects with live schema and application behavior. The 14 baseline files likewise require schema-state reconciliation, not replay.

This is a source/ledger metadata comparison, not proof that all 239 matching migrations produced the expected live objects. Catalog-level validation is still required for each subsystem.


## Existing tenant-table RLS and grants (read-only catalog inspection)

All five existing tenant/branch tables have RLS enabled. RLS is not forced on these tables.

- `salons`, `salon_branches`, `salon_memberships`, and `salon_customers` have authenticated SELECT grants with scoped SELECT policies.
- `salon_branch_assignments` has no authenticated table grant; its grants are service-role only.
- No `anon` grants were returned for these tables.
- The existing policies scope salon reads to active membership/customer associations, branch reads to active salon membership/customer associations, and membership/customer-link reads to the current user's own records.
- Service role has full table privileges on these existing tenancy tables.

The inventory foundation must continue to use trusted server-side reads for membership and branch assignment resolution. The new migration must not revoke or broaden grants on these existing tables. Because RLS is not forced, future privileged database functions must retain explicit actor, tenant and branch checks and must not rely on RLS as their only authorization boundary.
