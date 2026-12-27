# Subscription Migration Source Recovery and Live Schema Audit

**Review branch:** `integration/full-reconciliation`
**Live project:** `lilland-salon` (`tqcrorcnawcdlvscztfr`)
**Review date:** 2026-12-27
**Review type:** GitHub history search and read-only Postgres catalog/function inspection. No schema changes or data writes.

## Executive finding

Ten subscription migrations are present in the live migration ledger but their SQL source was not found in the reviewed branch set. Targeted GitHub commit and pull-request searches using the migration identifiers and descriptive terms returned no matching records; a branch-name search for subscription also returned no matching branch. This does not prove that no source exists in an unreviewed fork, deleted branch, local backup, release artifact, or PR patch.

The live schema confirms that substantial subscription catalogue, provider lifecycle, billing, usage-metering, and rollout-draft objects exist. This is evidence of live effects, not a substitute for the exact migration source or a proof that every object matches its intended historical revision.

## Live objects confirmed

### Tables

- `public.provider_subscription_entitlements`
- `public.provider_subscription_lifecycle_operations`
- `public.provider_subscription_trial_claims`
- `public.provider_subscriptions`
- `public.subscription_catalog_events`
- `public.subscription_events`
- `public.subscription_features`
- `public.subscription_invoice_lines`
- `public.subscription_invoices`
- `public.subscription_payment_events`
- `public.subscription_payments`
- `public.subscription_plan_version_features`
- `public.subscription_plan_versions`
- `public.subscription_plans`
- `public.subscription_usage`
- `private.subscription_enforcement_rollout_cohorts`
- `private.subscription_enforcement_rollout_drafts`
- `private.subscription_enforcement_rollout_events`
- `private.subscription_usage_events`

### Important live functions

The catalog includes owner-controlled plan/feature creation and update functions, plan versioning, rollout-draft read/write functions, trial lifecycle functions, and `record_provider_subscription_usage_event`.

Read-only inspection also confirmed:
- Public catalogue reads are policy-scoped to active plans/features and sales-enabled plan versions within their sales windows.
- Provider billing reads are scoped through `provider_account_can_manage_billing(provider_account_id)`.
- Provider subscription, entitlement, lifecycle and trial-claim rows have trusted-write guard triggers.
- Catalogue events and subscription events have immutability triggers.
- The rollout draft reader reports the active enforcement mode as `compatibility` and `activation_available=false`; the rollout write function stores a draft and audit event rather than activating enforcement.

These are catalog-level observations only; no end-to-end behavior was exercised.

## Security finding: usage-metering actor is caller-supplied

The live definition of `public.record_provider_subscription_usage_event` is SECURITY DEFINER with an empty search_path. Its signature accepts `p_actor_id uuid`. The function checks that the supplied actor profile exists and is not suspended/deleted, and then checks that this supplied actor is a member of the target provider account. However, the function body does not compare `p_actor_id` with `auth.uid()`.

The live function ACL is restricted to `postgres` and `service_role`; there is no direct EXECUTE grant to `anon` or `authenticated`. This materially limits direct external invocation, but does not bind the actor to the authenticated request. Any trusted service-role caller that forwards an untrusted or incorrectly resolved actor ID could cause usage events to be attributed to another active provider member. Treat this as a server-boundary / confused-deputy risk until every call site is reviewed.

**Required remediation before relying on this RPC:** recover its exact migration source and inspect all backend call sites. Prefer deriving actor identity from a request-bound authenticated context where possible. If a service-role-only execution model is retained, the trusted server boundary must derive the actor from verified claims rather than accept a user-controlled actor ID, and the database function should independently enforce the intended actor-binding contract. Add negative tests for cross-user attribution, inactive/suspended actors, cross-provider membership, duplicate idempotency keys with changed payloads, and concurrent increments. Do not alter the live function in this audit.

## Source-recovery status

The following ten ledger entries remain **applied in the live ledger, source not recovered in the reviewed branch set**:

- `20261220093856_platform_owner_subscription_catalog_publication_authority_v1`
- `20261220095215_platform_owner_catalogue_draft_defaults_v1`
- `20261220100904_atomic_subscription_usage_metering_v1`
- `20261220101452_subscription_usage_atomic_idempotency_foundation_v1`
- `20261220101531_subscription_usage_duplicate_rpc_cleanup_v1`
- `20261220101629_platform_owner_feature_classification_drafts_v1`
- `20261220101636_platform_owner_feature_classification_null_guard_v1`
- `20261220102545_platform_owner_subscription_rollout_draft_foundation_v1`
- `20261220102600_platform_owner_subscription_rollout_draft_alias_fix_v1`
- `20261220102632_platform_owner_subscription_rollout_draft_read_model_v1`

Targeted GitHub commit searches for exact migration identifiers and descriptive terms returned no results. Targeted pull-request searches returned no results. A branch-name search for `subscription` returned no matching branch. These searches are not exhaustive proof of absence.

## Next required work

1. Recover the original migration SQL from a local clone, archived branch/ref, PR patch, release artifact, or maintainer backup. Preserve exact contents and original migration filenames.
2. Review every call site of `record_provider_subscription_usage_event`, including the trusted server code and any scheduled/background jobs.
3. Compare exact live function definitions, ACLs, trigger definitions, table constraints, indexes, RLS and grants against recovered source.
4. Reconcile owner catalogue writes and rollout-draft behavior against the user's requirement that routine commercial settings remain owner-controlled, MFA-authorized and audited.
5. Keep all future database changes forward-only and separately approved. Do not replay these ten ledger entries.

## Verification and safety

- Live Postgres catalog/function inspection: completed read-only.
- Live function ACL inspection: completed read-only.
- Targeted GitHub commit/PR/branch searches: completed; no matching source found.
- Source migration contents recovered: no.
- Function call sites comprehensively audited: no.
- Tests, typecheck, build, browser acceptance: not run.
- Live SQL changes or migrations applied: none.
- Production deployment: none.
