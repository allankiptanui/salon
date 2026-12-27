# Migration History Source Reconciliation

**Target project:** `lilland-salon` (`tqcrorcnawcdlvscztfr`)  
**Working branch:** `integration/full-reconciliation`  
**Inspection date:** 2026-12-27  
**Scope:** read-only comparison of selected branch migration directories and the live Supabase migration ledger. No migrations or database writes were performed.

## Executive result

The working integration branch contains only **9 migration files**: the seven original numbered files plus two new inventory migrations. It is not a complete migration source tree for the selected live project.

The selected live Supabase project reports **249 unique migration-ledger records**. The reviewed source branches contain materially larger histories:

| Source branch | Migration files |
|---|---:|
| `feature/salon-operations-workforce-redesign` | 129 |
| `security/platform-capability-remediation` | 250 |
| `feature/independent-marketplace-booking` | 237 |
| `integration/full-reconciliation` | 9 |

A normalized filename comparison across the three source branches produced **254 distinct logical migration filenames**. This is a source-history inventory only; matching filenames are not proof that the live database has the same SQL effects.

## Source-only history and ledger aliases

### Original baseline migrations

The first 14 numbered source migrations (`0001`–`0014)) do not have corresponding version/name records in the current 249-entry live ledger. However, the live database already contains the core salon and tenant tables. These migrations must not be replayed and must not be inserted into the migration ledger as fabricated history.

The correct resolution is to retain them as historical source references and validate their effects against the live schema. The actual schema, not a fabricated ledger repair, is authoritative for current object existence.

### Reception handover alias

The source branches contain `20261207200713_reception_shift_handover_log.sql`; the live ledger records version `20261207200713` under the name `add_reception_shift_handover_log`. This is a same-version naming alias, not evidence of an unapplied migration. Preserve the live ledger record; do not create another migration or duplicate ledger entry.

### Inventory and guest-account migrations

The workforce/operations source branches contain:

- `20261214100000_inventory_foundation.sql` — legacy eight-table inventory implementation; incompatible with the approved 17-table design and must not be replayed.
- `20261214120000_guest_booking_compulsory_account_completion.sql` — source migration not found in the live ledger by matching version/name.

The live public schema currently has no `inventory_*` tables, and the live migration ledger has no inventory migration record. The legacy inventory migration is therefore not installed under that migration identity; the new 17-table foundation remains a separate, unreleased implementation.

The guest-account migration needs a separate object/behavior check before any conclusion about whether its effects are absent. Do not apply it solely because the ledger entry is missing.

## Live-ledger source recovery gap

The live ledger contains ten subscription-catalogue/usage migrations that were not found by name in the reviewed migration directories:

1. `platform_owner_subscription_catalog_publication_authority_v1`
2. `platform_owner_catalogue_draft_defaults_v1`
3. `atomic_subscription_usage_metering_v1`
4. `subscription_usage_atomic_idempotency_foundation_v1`
5. `subscription_usage_duplicate_rpc_cleanup_v1`
6. `platform_owner_feature_classification_drafts_v1`
7. `platform_owner_feature_classification_null_guard_v1`
8. `platform_owner_subscription_rollout_draft_foundation_v1`
9. `platform_owner_subscription_rollout_draft_alias_fix_v1`
10. `platform_owner_subscription_rollout_draft_read_model_v1`

These are not safe to reconstruct from migration names or later function state alone. Recover the exact historical SQL from repository commits/objects or another authoritative source before treating the migration source tree as complete. Do not synthesize replacements with the same version, replay them, or mark them applied.

The live ledger also contains the two platform-owner foundation migrations whose source filenames have nested timestamp prefixes in the security/marketplace branch trees. Their normalized logical names are present in source; this is a filename-format difference, not a missing migration.

## Interpretation

The difference between the 254 logical source filenames and 249 live ledger records is not a simple count-based migration backlog. It contains:
- original baseline migrations whose effects predate or are absent from the current ledger record set;
- a known same-version handover name alias;
- a legacy inventory migration not present in the live ledger;
- a guest-account migration whose effect needs schema/behavior verification;
- ten live subscription migrations whose exact source files were not recovered in the reviewed branch trees;
- source files whose filenames contain nested timestamp prefixes.

No migration should be selected for application based on a filename-only diff.

## Required next reconciliation work

1. Recover the exact SQL source for the ten live subscription migrations from Git history or authoritative backups.
2. Inspect the guest-account migration's expected tables, columns, functions, triggers and policies against the live catalog.
3. Complete object-level comparison of the 17-table inventory migration against live Postgres types, constraints, indexes, RLS policies, triggers, functions and grants.
4. Record a forward-only migration plan containing only verified missing inventory objects. Keep the tenant dependency preflight validation-only.
5. Run migration verification in a disposable environment before requesting separate approval for any live write.

## Safety and verification status

- Branch migration directories inspected: yes.
- Live migration ledger read: yes (249 unique records).
- Public inventory table presence checked: yes (zero).
- Migration source SQL executed: no.
- Live migration applied: no.
- Migration ledger modified: no.
- Full schema/object comparison completed: no.
- Tests, typecheck, build or browser acceptance executed: no.

**Do not replay historical migrations. Do not modify the live migration ledger to make source history appear complete.**


## Follow-up: exact-path source-history recovery attempt

For each of the ten subscription migration names listed above, the GitHub commit-history endpoint was queried using its exact expected path under `supabase/migrations`. All ten queries returned **zero commits**. This confirms that the exact named files are not recoverable through the repository's path history under those paths. It does not prove that equivalent SQL never existed under another filename, in a private backup, or in an unreviewed commit/tree.

No replacement SQL has been authored. The next recovery path is to inspect the Git objects/trees and the original pull-request/commit artifacts around the live migration timestamps, then compare any candidate SQL with the live function/table/policy definitions.

## Inventory migration external dependency preflight

The new 17-table inventory migration was source-scanned for external foreign-key dependencies. Its external references are limited to:

- `public.salons(id)`
- `public.profiles(id)`
- `public.salon_branches(salon_id,id)`

Read-only live catalog inspection confirms that these referenced key columns are UUID and non-null, and the required `salon_branches(salon_id,id)` unique constraint exists. The tenant preflight additionally confirms the branch-assignment composite FKs and existing five-role membership constraint.

This is a positive dependency check, not a full migration approval. Remaining checks include exact RLS policy/grant interaction, extension/function availability, trigger and index semantics, SQL execution in a disposable database, and acceptance tests.


## Follow-up: guest account-completion function verification

The source migration `20261214120000_guest_booking_compulsory_account_completion.sql` was recovered from both the operations and Phase 3 branch trees. It adds one object: the server-only RPC `public.get_guest_booking_claim_for_signup(text)`. The function returns the guest email, claim expiry and appointment ID only for an unclaimed, pending guest appointment whose claim and payment hold remain valid. Its execute privilege is revoked from `PUBLIC`, `anon` and `authenticated`, and granted to `service_role`.

The live schema was checked read-only:
- `public.guest_booking_claims` exists and has eight columns.
- The three guest-related appointment columns checked (`guest_email`, `customer_id`, `payment_hold_expires_at`) exist.
- `to_regprocedure('public.get_guest_booking_claim_for_signup(text)')` returns NULL: the exact lookup RPC is absent.
- Other guest-booking RPCs, including `claim_guest_booking_for_customer(text,uuid)`, are present.
- No user-defined trigger is attached to `guest_booking_claims` in the live schema.

The source application routes `app/api/v1/public/guest-booking/restore/route.ts` and `app/api/v1/auth/guest-booking/resend/route.ts` both call this missing RPC. Therefore, if these routes are deployed against the current live database, restore/resend validation will return a 503 rather than completing. This is a confirmed schema-to-application integration gap, not a reason to replay the full historical migration.

**Forward-only remediation candidate:** prepare a narrowly scoped migration that creates only this exact RPC and its explicit ACL after confirming the deployed route versions and function dependencies. Before any live application, run it in a disposable database, verify the no-row behavior for invalid/expired/claimed tokens, verify service-role execution and denial for browser roles, and run the restore/resend route tests. Do not create or change the live object now.

## Updated verification status

- Guest-account base tables/appointment fields: present.
- Guest account-completion lookup RPC: absent.
- Dependent source routes identified: yes.
- Live schema modified: no.
- Migration ledger modified: no.
- Remediation migration created or applied: no.


## Follow-up source recovery — 2026-12-27

The following five migration files were restored to `integration/full-reconciliation` from the security remediation branch because their versions are present in the live ledger but their files were absent from the integration tree:

- `20261223101000_platform_security_audit_foundation_v1.sql`
- `20261223106000_platform_global_suspension_v1.sql`
- `20261223107000_marketplace_global_suspension_booking_guard_v1.sql`
- `20261223108000_marketplace_global_suspension_provider_guard_v1.sql`
- `20261223109000_marketplace_legacy_discovery_suspension_guard_v1.sql`

This is exact source-file recovery only. None of these migrations was replayed or applied. The stale statement above that the integration branch contains only nine migration files is historical; the five recovered files and the new inventory/forward-only source migrations increase the current count. The ten subscription migration source gaps and the guest booking claim lookup RPC gap remain unresolved.

The Marketplace UI and provider-facing route tree also remains incomplete in the integration branch. The donor Marketplace branch contains public discovery/profile pages, provider signup, provider setup/booking screens, and moderation/review/notification operations pages and components not yet ported. These require selective dependency and authorization review; do not wholesale merge the donor branch.
