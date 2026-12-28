# Live Supabase migration ledger reconciliation

**Audit date:** 2026-12-28  
**Repository:** `allankiptanui/salon`  
**Working branch:** `integration/full-reconciliation`  
**Working branch before this audit record:** `e5b75a9d95c2e24bd1912aaa2ccc84a98ae8b02d`  
**Live Supabase project:** `lilland-salon` (`tqcrorcnawcdlvscztfr`)

## Scope and safety

This audit is read-only against Supabase. It does not apply migrations, change database data, enable M-Pesa, create a Supabase branch, or deploy an application.

The companion `migration-ledger-manifest.csv` contains one row for each of the 266 live migration ledger records and records the best repository-file correspondence found across the 15 distinct branch trees.

## Reconciliation counts

| Measure | Result |
|---|---:|
| Live Supabase migration records | 266 |
| Distinct repository branch trees inspected | 15 |
| Unique migration filenames across those trees | 286 |
| Exact migration-version filename matches | 163 |
| Name-only matches where filename version differs | 93 |
| Live migration records with no source SQL file found | 10 |
| Timestamped alias files whose filename version is not in the live ledger but whose name matches a live record | 49 |
| Files with no live-ledger version or name correspondence | 26 |

A version-prefix match is stronger than a name-only match, but neither is a SQL checksum: the Supabase migration ledger exposes version and name, not a content hash. Therefore, even the 163 exact filename matches still need source-content/schema validation before they can be declared fully reconciled.

## Ten missing source migrations

These records exist in the live ledger, but no matching SQL source file was found in any inspected branch tree:

| Live version | Ledger name |
|---|---|
| `20261220093856` | `platform_owner_subscription_catalog_publication_authority_v1` |
| `20261220095215` | `platform_owner_catalogue_draft_defaults_v1` |
| `20261220100904` | `atomic_subscription_usage_metering_v1` |
| `20261220101452` | `subscription_usage_atomic_idempotency_foundation_v1` |
| `20261220101531` | `subscription_usage_duplicate_rpc_cleanup_v1` |
| `20261220101629` | `platform_owner_feature_classification_drafts_v1` |
| `20261220101636` | `platform_owner_feature_classification_null_guard_v1` |
| `20261220102545` | `platform_owner_subscription_rollout_draft_foundation_v1` |
| `20261220102600` | `platform_owner_subscription_rollout_draft_alias_fix_v1` |
| `20261220102632` | `platform_owner_subscription_rollout_draft_read_model_v1` |

Read-only catalog inspection confirms that relevant subscription catalogue, usage-event, rollout-draft and platform-owner database objects currently exist. This is evidence that related functionality is present in the live schema; it does **not** recover the original historical SQL. These ten migrations must not be recreated as executable historical migrations or replayed. Their definitions should be reconstructed as a clearly labelled schema reference from the live database, with provenance notes, or recovered from a verified backup if one exists.

## Alias and duplicate migration hazards

1. There are 49 timestamped SQL filenames whose version prefixes are not present in the live ledger but whose normalized names correspond to a live migration. They are not safe to run merely because they are present in a donor branch.
2. Two later filenames are explicit no-op mirrors of earlier applied migrations:
   - `20261220114000_independent_notification_retry_authorization_v1.sql` points back to applied version `20261220112614`.
   - `20261220114230_qr_checkin_and_balance_payment_boundary_v1.sql` points back to applied version `20261220114138`.
3. The `0012_mpesa_deposits.sql` file has two different SQL contents across branches. The security branch version adds a payment-hold expiry column and additional payable-state checks; the `phase-2-payments-notifications` version does not. Neither has a matching live migration ledger record. Do not choose one by branch age or merge both. M-Pesa remains disabled pending its separate acceptance and approval.
4. `0030_operations_workforce_engagement.sql` and `0031_operations_workforce_engagement.sql` are separate legacy files; their relationship must be resolved against the two distinct ledger records, not collapsed by a simplistic filename normalizer.

## Twenty-six files without a live-ledger correspondence

These are not evidenced as applied by the current live ledger and must not be automatically pushed:

- 14 legacy files `0001`–`0014` (including the conflicting M-Pesa/payment files).
- `20261214100000_inventory_foundation.sql` and `20261214120000_guest_booking_compulsory_account_completion.sql`, older branch files that require separate review; the former is not the approved final inventory design.
- Six later professional-signup / rate-limit cleanup files on the current integration branch (`20261227150000` through `20261227200000`).
- Four Resend delivery pipeline files from the notification-hardening branch (`20261214121000` through `20261214133000`).

The six current-branch cleanup migrations and four notification migrations need CI validation and explicit review. Live application requires separate database-write approval. The 14 legacy files may represent pre-ledger baseline history; their absence from the current ledger does not prove that their effects are absent from the database.

## Recommended resolution sequence

1. Preserve the CSV manifest as the audit baseline.
2. Restore source files for the 93 name-only matches using the candidate branches in the CSV, then verify each against the live schema before assigning the live ledger version. Do not rename or apply them blindly.
3. Recover or reconstruct the ten missing subscription-owner migration definitions as non-executable reference material, never as replayable historical migrations.
4. Resolve the two explicit no-op mirrors and the two differing M-Pesa file variants; keep M-Pesa disabled.
5. Classify the 26 no-ledger files as historical baseline, superseded, or genuinely pending after checking their schema effects and acceptance tests.
6. Only then consolidate the migration directory on `integration/full-reconciliation`. Preserve the already-applied inventory migrations and do not alter the live migration ledger.

## Current gate status

**Not yet passed.** The ledger-to-file mapping is documented, but SQL-content equivalence is not yet proven for the 93 name-only matches, and ten historical SQL sources are missing from every inspected branch. No database writes were made during this gate.


## Read-only schema verification for the ten missing sources

A targeted catalog inspection of the live database confirmed the following related objects are present:

- Subscription catalogue tables: `subscription_plans`, `subscription_features`, `subscription_plan_versions`, and `subscription_plan_version_features`.
- Usage metering: `subscription_usage`, private `subscription_usage_events`, and `record_provider_subscription_usage_event(...)`.
- Rollout configuration: private `subscription_enforcement_rollout_drafts`, `subscription_enforcement_rollout_cohorts`, and `subscription_enforcement_rollout_events`.
- Owner catalogue controls: functions for feature classification, plan activation, feature activation, sales publication and plan/version creation.

The four commercial catalogue tables checked earlier contain zero rows for plans, features, plan versions and provider subscriptions. No default plans or trial subscriptions were inserted.

Security observations from the same read-only inspection:

- RLS is enabled on the inspected subscription and rollout tables.
- Public catalogue SELECT policies filter to active features/plans and currently published sales windows.
- Provider subscription and entitlement reads are restricted by `provider_account_can_manage_billing(provider_account_id)`.
- The rollout-draft save function checks the authenticated platform-owner principal, active profile and MFA assurance level `aal2`.
- The usage-event writer is SECURITY DEFINER with an empty search path, executable by `service_role` only, and validates active actor, provider membership and subscription-period ownership before writing.
- The rollout-draft read function is executable by `service_role` only. Its calling server route must be checked during the application/API reconciliation to ensure platform-owner authorization is enforced before returning this data.

These checks establish that important database effects of the ten missing migration records are present. They do not reconstruct the original migration scripts or prove that every historical SQL statement is represented in the current schema. Preserve this as a schema-reference/recovery task, not as permission to recreate or replay historical migrations.


## Pending current-branch migrations and live code dependencies

The six later migrations on `integration/full-reconciliation` are not in the live ledger. A read-only catalog check also found no matching signup-cleanup queue table, progress-sync RPC or cleanup-worker RPCs.

| Pending file | Intended change | Live dependency status |
|---|---|---|
| `20261227150000_professional_application_progress_atomic_sync_v1.sql` | Adds actor-bound `sync_professional_application_progress` RPC | RPC absent; provider setup route calls this workflow |
| `20261227160000_professional_signup_auth_cleanup_queue_v1.sql` | Adds durable signup rollback queue | Queue table absent; signup route writes to it if Auth rollback fails |
| `20261227170000_shared_rate_limit_cleanup_schedule_v1.sql` | Schedules retention cleanup | `pg_cron` and `cleanup_api_rate_limits()` exist; named job not present |
| `20261227180000_professional_signup_auth_cleanup_worker_v1.sql` | Adds leased cleanup worker RPCs | Worker RPCs absent |
| `20261227190000_professional_signup_auth_cleanup_schedule_v1.sql` | Schedules Vault-backed cleanup worker | No named job present; requires a provisioned worker token and secure Vault configuration |
| `20261227200000_independent_booking_policy_window_enforcement_v1.sql` | Replaces Marketplace slot core to enforce provider booking windows | Existing core function is present; this forward replacement is not in the live ledger |

The live project has `pg_cron`, `pg_net` and `supabase_vault` installed. No matching cleanup cron jobs were found. The worker scheduler migration explicitly requires Vault-backed credentials and must not be applied until the token and worker endpoint are provisioned and separately approved.

**Release implication:** the current provider signup/setup code is ahead of the live schema. In particular, provider setup's progress-sync RPC is absent. Do not treat a successful frontend build as proof that these routes are operational against the live database. Keep the code and migrations paired, run disposable PostgreSQL acceptance, and obtain separate approval before applying the required forward migrations to the existing project.

## Source restoration progress

Four additional migration SQL files were restored from the security-remediation branch into the integration branch after confirming that each filename version exactly matches a live Supabase ledger version:

- `20261224110000_subscription_owner_catalogue_authority_v1.sql`
- `20261220072311_20261220102200_platform_owner_principal_foundation_v1.sql`
- `20261220122302_workforce_active_appointment_clockout_and_early_start_guards_v1.sql`
- `20261220072344_20261220103000_platform_owner_rpc_privilege_hardening_v1.sql`

The integration branch now has 49 migration files. These four restored files do not alter the live database; they restore source history for already-recorded versions. The ten missing historical source migrations listed above remain unresolved, and the 93 name-only mappings still require SQL/schema equivalence review.

The restored subscription libraries and exact-version migration sources also resolve the missing-source failures in the current unit tests. The full 26-file unit suite now passes.
