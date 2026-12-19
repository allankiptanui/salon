# Claude handoff — Lilland independent marketplace

**Audit date:** 19 December 2026  
**Repository:** `allankiptanui/salon`  
**Branch:** `feature/independent-marketplace-booking`  
**Supabase project:** `lilland-salon` / `tqcrorcnawcdlvscztfr` / `eu-west-1`

This document records verified branch and live-database facts for a second AI agent. When this document conflicts with an assumption, inspect the live schema and exact SQL files before changing anything.

## 1. Historical migration recovery — completed

The exact SQL for all 41 independent-provider migration records from `20261216220223` through `20261217124025` was recovered from the live database table `supabase_migrations.schema_migrations`, column `statements[1]`. Every record had one stored SQL statement; the `rollback` array was empty.

This was read-only against Supabase. No migration was applied, no schema changed, and no ledger row was modified. Each exact statement was saved verbatim in `supabase/migrations/<version>_<name>.sql`. **Do not replay these files against the already-migrated Lilland project.** They restore the original migration source for clean-environment provisioning.

The 41 file-creation commit SHAs (one commit per recovered file) are:

| Version | File | Commit |
|---|---|---|
| 20261216220223 | `20261216220223_provider_account_ownership_foundation_v1.sql` | `bd49dbf1d70e9b8406d9678460b16baf302445ae` |
| 20261216220302 | `20261216220302_provider_account_rls_membership_helper_v1.sql` | `ed22ce70c2c8f622558740b077045146e0871069` |
| 20261216220538 | `20261216220538_provider_subscription_foundation_v1.sql` | `a908e694b7af0112f8c9d9e6a4f68574322c2a5a` |
| 20261216220603 | `20261216220603_subscription_plan_and_invoice_integrity_v1.sql` | `2f9eba2cdf559dbbf4083f68961aac7719b3faf1` |
| 20261216220813 | `20261216220813_enable_postgis_for_provider_locations.sql` | `de4bcbeec9a59ae9b516369f16bbd652f781b3b7` |
| 20261216220833 | `20261216220833_provider_location_geography_foundation_v1.sql` | `dadec97e7ac9084b126ec10eb1860d13f564359b` |
| 20261216220851 | `20261216220851_provider_service_areas_and_branch_location_mapping_v1.sql` | `03e846551d935e1b24df47a39e611caeaa76d87e` |
| 20261217091736 | `20261217091736_independent_professional_operations_foundation_v1.sql` | `e1d5f8af6f60136a298e0580c5285a94fa363ed0` |
| 20261217091810 | `20261217091810_independent_professional_moderation_hardening_v1.sql` | `53f0ca5c1b9d3654fc7ef09aea17e2c6f87419c1` |
| 20261217091932 | `20261217091932_independent_professional_policy_scope_fix_v1.sql` | `eef112db6e8a39392127ff1f7c21290b9bc18a06` |
| 20261217092009 | `20261217092009_independent_professional_availability_integrity_v1.sql` | `c5532b3f3463360e4c0d88290d086ede7741c05c` |
| 20261217092109 | `20261217092109_move_professional_permission_helper_to_private_schema_v1.sql` | `c9ef06e41ac2aa566df3d6801f84772db87ce3ec` |
| 20261217102159 | `20261217102159_professional_verification_and_moderation_workflows_v1.sql` | `b84adf91457309a23e54ee0ddaf8d37f6486665a` |
| 20261217102221 | `20261217102221_professional_moderation_transition_hardening_v1.sql` | `8e7f69ac7cb6029baa2bfc9d886a8a984601e16a` |
| 20261217102235 | `20261217102235_professional_verification_owner_submission_access_v1.sql` | `6bc75f2b1784138f77e6ee267adbaf493407fb89` |
| 20261217102255 | `20261217102255_professional_verification_submission_guard_fix_v1.sql` | `80ce87abae758adad7020515ea83d4b5a2554d17` |
| 20261217102313 | `20261217102313_professional_moderation_admin_read_access_v1.sql` | `63e06b8f3c6ce998fef0a3834295a51172321698` |
| 20261217102343 | `20261217102343_professional_moderation_queue_and_audit_hardening_v1.sql` | `150f80a58853cd0d69de76863cf7a625125d33c8` |
| 20261217102416 | `20261217102416_professional_moderation_policy_and_index_optimization_v1.sql` | `8669acf11c9b904f12f51eb2cd808915112e02d0` |
| 20261217102631 | `20261217102631_independent_booking_foundation_v1.sql` | `977e23c854584a93eb7ffdc93ba98fe5be308538` |
| 20261217102653 | `20261217102653_independent_booking_slot_and_confirmation_rpcs_v1.sql` | `33002a940b384b9d9a9604ab4d887a69b808b35a` |
| 20261217102729 | `20261217102729_independent_booking_lifecycle_controls_v1.sql` | `3a2104f65d27d4423a0176ecd48b0c9233d08e17` |
| 20261217102807 | `20261217102807_independent_booking_foreign_key_indexes_v1.sql` | `e340422c69ff2980bd717ee651b9590811f36059` |
| 20261217102817 | `20261217102817_independent_booking_provider_lifecycle_v1.sql` | `810799fb11f600ac7c0111b04dac8bf58ef3232e` |
| 20261217104419 | `20261217104419_independent_marketplace_discovery_privacy_v1.sql` | `d1559e5c2c951da6e06bc598475b393c759a8ee1` |
| 20261217104451 | `20261217104451_marketplace_discovery_private_executor_v1.sql` | `dd4e2b62c67391c159a35c3a2654e9162ab7ead2` |
| 20261217104835 | `20261217104835_independent_mobile_service_location_booking_v1.sql` | `df672ec22b5120db823bd898f3c5bbbeedbcd400` |
| 20261217104847 | `20261217104847_mobile_booking_destination_deferred_integrity_v1.sql` | `3dbdd2d5ba17720477a0b5de54c9d7dc87331438` |
| 20261217104913 | `20261217104913_mobile_service_area_hierarchy_and_booking_validation_v1.sql` | `2554950689f7a162d15b60499dc2108654322042` |
| 20261217104935 | `20261217104935_independent_booking_legacy_confirmation_location_guard_v1.sql` | `4775861324f1a483d34ef6aee0749ffb05d8dd18` |
| 20261217105213 | `20261217105213_independent_professional_location_settings_rpcs_v1.sql` | `f85375fdd3c3829328c2a042539a7c53da9ee88c` |
| 20261217105436 | `20261217105436_independent_professional_delivery_configuration_and_settings_read_v1.sql` | `aca47083a183e55a0803b1d0fe0e6d108c7049b0` |
| 20261217105445 | `20261217105445_independent_delivery_validation_draft_service_compatibility_v1.sql` | `4d5ebb4b07a7a30ed28ebfd01b6a05179009f2c6` |
| 20261217123005 | `20261217123005_independent_professional_public_profile_detail_v1.sql` | `344bdf5919cab10a64e7f881fc861cecdf22eb03` |
| 20261217123147 | `20261217123147_independent_marketplace_geographic_search_v1.sql` | `baa0aeeefbe0e139929146c0aa228f00fddaf86c` |
| 20261217123449 | `20261217123449_independent_provider_booking_operations_read_v1.sql` | `21662b8fd545f63a3b49366920b8395feaf50c47` |
| 20261217123505 | `20261217123505_independent_booking_operations_duplicate_index_cleanup_v1.sql` | `6c9504399324162c22ab1c9825f7cbfdc097247b` |
| 20261217123628 | `20261217123628_independent_provider_booking_detail_history_schedule_v1.sql` | `d45db6f6153a3915a639f6f6bd26707c638fd0c8` |
| 20261217123657 | `20261217123657_independent_provider_booking_detail_account_scope_guard_v1.sql` | `76458cf5587e4ecbb08edbd1f71dc798d6deb5e9` |
| 20261217123942 | `20261217123942_independent_booking_action_security_idempotency_destination_guard_v1.sql` | `1cb26ec5679a1ec0cfe43dd98abf02e0ace64391` |
| 20261217124025 | `20261217124025_independent_destination_readonly_function_stability_fix_v1.sql` | `83e15c95a6c0ae5ad72f2f4c0915f38509fd52a3` |

The reconciliation report was updated in commit `b155e411376059ff6a9940dfc4ac9fe87e22ca6b` to record this recovery. The earlier report's claim that these 41 files were unrecovered is superseded. There are still 18 other filename mismatches in the broader historical reconciliation that require separate review.

## 2. Where the requested CREATE TABLE definitions are

These are the authoritative exact SQL files; search for the corresponding `CREATE TABLE` statement:

- `provider_accounts`, `provider_account_memberships`, `provider_account_events`: `supabase/migrations/20261216220223_provider_account_ownership_foundation_v1.sql`.
- Subscription tables: `supabase/migrations/20261216220538_provider_subscription_foundation_v1.sql` and `supabase/migrations/20261216220603_subscription_plan_and_invoice_integrity_v1.sql`.
- `professional_profiles`, `independent_services`, `professional_availability_rules`, `professional_availability_exceptions`, `professional_time_off`, portfolio and verification tables: `supabase/migrations/20261217091736_independent_professional_operations_foundation_v1.sql`.
- `independent_appointments`, `independent_appointment_slot_holds`, `independent_appointment_events`: `supabase/migrations/20261217102631_independent_booking_foundation_v1.sql`.
- `private.independent_booking_destinations`: `supabase/migrations/20261217104835_independent_mobile_service_location_booking_v1.sql`; later integrity/validation changes are in the adjacent 20261217104847, 20261217104913 and 20261217104935 files.

These files contain original DDL and associated indexes, constraints, policies, functions and triggers. Use them as the source, not reconstructed DDL from TypeScript types.

## 3. RLS defect and correction

The five policies were originally created in `20261217091736_independent_professional_operations_foundation_v1.sql`:
- `independent_services_manager_or_owner_delete` (policy SQL around line 364)
- `professional_availability_rules_owner_delete` (around line 385)
- `professional_availability_exceptions_owner_delete` (around line 406)
- `professional_time_off_owner_insert` (around line 415)
- `professional_time_off_owner_or_manager_delete` (around line 426)

They were corrected in `20261218172628_independent_provider_rls_and_verification_resubmission_hardening_v1.sql` (file lines 5, 21, 37, 53 and 72). The corrected owner predicates correlate both `professional_profiles.id` and `professional_profiles.provider_account_id` to the target row. This fixes the tautological same-column comparison.

Test: `supabase/tests/independent_provider_rls_transactional_acceptance.sql`. It creates two independent provider accounts under two different active customer identities, then checks Account A cannot delete Account B's service, availability rule, exception or time-off row. It also checks Account A cannot insert time-off against Account B's profile/provider IDs. Account A can still manage its own records. The test is wrapped in a transaction and rolls back. The added cross-account INSERT assertion was committed as `8cf4d4fa0bc7333908f15c28c03d902b3922594d` and the updated test passed live. This simulates Postgres `authenticated` role/JWT claims; it is not a browser-auth E2E test.

## 4. Milestones A–E

| Milestone | Done | Partial / not done |
|---|---|---|
| A — Provider onboarding and approval | Account/profile/service setup, portfolio and private verification upload, location/delivery and availability settings, admin moderation and publish/reject; SQL rollback tests pass. | Real provider registration, media upload and admin review in browser; zero independent listings exist. |
| B — Discovery, booking and provider operations | Search/profile, public-safe location projection, slot availability, five-minute holds, booking confirmation, customer cancellation, provider accept/decline/start/complete, event history, verified reviews/reputation; SQL acceptance passes. | Real approved-provider/customer browser E2E; live Google Geocoding API call; mobile delivery edge-case testing. |
| C — Payment | Independent payment intent/payment/refund/settlement/webhook ledger, idempotency and audit; rollback ledger test passes. | No gateway adapter, checkout, actual payment, receipt delivery or sandbox test. M-Pesa/Daraja deliberately deferred. |
| D — Subscriptions | Monthly/annual plan catalogue, typed features, admin controls, provider billing read workspace and schema. | No plans/prices seeded; no checkout, renewals, entitlement enforcement, grace policy or approved commission terms. |
| E — Notifications/operations | Private outbox, retry dispatcher, signed Resend/Twilio callback routes, preferences, verified-phone consent gate, idempotent 24h/2h reminder generation, admin dashboard. | No configured delivery credentials/senders/templates, no live send test, no production schedules, no restore/load/monitoring sign-off. |

## 5. UI RPC contract

- Marketplace search: `search_independent_marketplace_nearby` — `components/independent-marketplace.tsx`.
- Batched reputation: `get_independent_professional_reputations` — same component.
- Public booking options: `get_independent_professional_booking_options` — public professional profile page/server route.
- Slot availability: `get_independent_booking_slots` — `components/independent-booking.tsx`.
- Five-minute hold: `hold_independent_booking_slot` — same component.
- Confirm booking: `confirm_independent_booking_v2` — same component.
- Customer cancellation: `cancel_independent_booking` — `components/independent-customer-bookings.tsx`.
- Provider accept/decline: `respond_independent_booking` — `components/independent-provider-bookings.tsx`.
- Provider start/complete: `advance_independent_booking` — same component.
- Provider detail/contact: `get_independent_provider_booking_detail`.
- Customer detail: `get_my_independent_booking_detail`.
- Private mobile destination: `get_independent_booking_destination`.

## 6. Booking and privacy rules actually implemented

- Availability candidates are generated on 30-minute increments in the professional's timezone.
- Slot holds expire after **5 minutes**. They snapshot service duration and before/after buffers. Advisory locks, idempotency and exclusion constraints protect against overlap.
- Booking statuses: `pending`, `confirmed`, `in_service`, `completed`, `cancelled`, `no_show`.
- Provider accepts or declines only a pending booking. Decline requires a reason of at least five characters. Start is blocked before `starts_at`; completion requires a recorded start; no-show is blocked until the appointment window ends.
- Customer self-cancellation is allowed in `pending` or `confirmed`, not once `in_service` or later. It is idempotent and records `booking.customer_cancelled`. No cancellation fee or time cutoff is implemented.
- No per-customer open-booking cap was found in the live schema/functions or current UI. Do not invent one.
- Independent booking has no active deposit/checkout. Confirmation snapshots the full service price and mobile travel fee; it does not charge. The `MPESA_DEPOSIT_PERCENT=30` value in `.env.example` is a deferred placeholder, not an active independent-booking rule.
- **Current privacy behavior to review with owner:** provider detail returns customer name, phone and email as soon as the provider can read a booking. The destination RPC allows the customer or active provider-account member to read a mobile destination for statuses `pending`, `confirmed` and `in_service`. Thus the provider can obtain customer contact and mobile address before accepting. There is no “release address/contact only after acceptance” gate. Do not describe it otherwise. Owner should decide whether to defer contact/address disclosure until acceptance.
- Mobile base address and coordinates are private; marketplace projections do not return exact private base coordinates/address. Public proximity ranking uses only explicitly public studio/meeting-point addresses.

## 7. Subscription schema and actual enforcement

Tables:
`subscription_plans`, `subscription_plan_versions`, `subscription_features`, `subscription_plan_version_features`, `provider_subscriptions`, `provider_subscription_entitlements`, `subscription_invoices`, `subscription_invoice_lines`, `subscription_payments`, `subscription_usage`, `subscription_events`, `subscription_payment_events`.

Important fields:
- Plans: `plan_code`, `plan_name`, `audience` (`salon|independent|both`), `active`, `sort_order`.
- Versions: `version_number`, `billing_interval` (`monthly|annual`), `currency_code`, `amount_minor`, `trial_days`, sales window/enabled.
- Features: `feature_key`, `feature_name`, `value_type` (`boolean|integer|number|text`), `active`; version feature values are JSONB.
- Provider subscriptions: provider account, plan version, status (`pending|trialing|active|past_due|grace_period|incomplete|cancelled|expired`), billing interval, currency/amount snapshots, period start/end, trial/grace dates, cancel-at-period-end, cancelled/ended timestamps.
- Entitlements: subscription/provider IDs, feature key/value, effective start/end; unique per subscription+feature.
- Invoices: invoice number, provider/subscription, status, currency, subtotal/tax/total, period and issue/due/paid timestamps; total must equal subtotal+tax.
- Invoice lines: description, quantity, unit/line amount, JSON metadata.
- Subscription payments: provider, invoice, provider reference, idempotency key, amount/currency/status; unique provider-account+idempotency key.
- Usage: provider/subscription, feature key, period, used value, limit snapshot; unique subscription+feature+period start.

Core SQL and all constraints are in recovered migrations `20261216220538` and `20261216220603`. Admin catalogue RPCs are in `20261218194559_provider_subscription_catalog_admin_controls_v1.sql`.

Current code: `app/app/admin/subscriptions/page.tsx` reads catalogue; `components/subscription-catalog-admin.tsx` calls six admin RPCs; `app/provider/billing/page.tsx` reads provider subscription/invoice/payment records. No subscription checkout, payment, renewal or feature-gate enforcement is wired into discovery/booking. Live row counts for all 12 subscription tables are zero. Discovery currently gates on active provider account + published/discoverable profile + active published service, **not** subscription status. “Provider must be subscribed to be discoverable” is not implemented or approved; ask owner before adding it.

## 8. Favorites and rebooking

There is no independent-professional favorites table. Existing `customer_favorite_stylists` and `components/favorite-stylist-button.tsx` are salon-scoped and point to salon staff, so do not reuse them for independent providers. Proposed separate table: `independent_professional_favorites`, keyed by customer and professional profile (with provider-account composite integrity). This is a proposal, not existing schema.

No independent rebooking-specific table/workflow exists. Rebooking can prefill a new booking from a prior appointment's service/profile, but must re-check current published service, price, availability, delivery mode, location and travel fee; never clone a prior appointment row.

## 9. Notification event routing

Outbox: `public.independent_notification_delivery_jobs`, populated by trigger function `private.enqueue_independent_booking_notifications()` on `public.independent_appointment_events`.

- `booking.created`: customer receives request receipt; provider receives new booking request.
- `booking.accepted`: customer receives confirmation.
- `booking.declined`: customer receives decline/update.
- `booking.customer_cancelled`: provider receives customer cancellation.
- `booking.status_changed` to `in_service`, `completed`, or `cancelled`: customer receives status update.
- `booking.reminder_24h` and `booking.reminder_2h`: customer receives reminder; generated idempotently by `private.enqueue_independent_booking_reminders()`.
- SMS/WhatsApp jobs require explicit channel consent and a Supabase Auth verified phone. Email is enabled by default.
- Dispatcher: `POST /api/v1/notifications/dispatch`, uses `claim_independent_notification_delivery_jobs`; Resend/Twilio delivery and signed callback routes are implemented. The production external dispatcher schedule and reminder Cron schedule are not active.

## 10. Safety boundaries and owner decisions

- Use only existing Supabase project ref `tqcrorcnawcdlvscztfr`; never create/replace a project.
- Existing salon tables/memberships/branches remain authoritative. Independent booking/provider tables remain separate.
- Do not replay recovered historical migrations against the current live database. They are for reproducibility on a clean environment.
- Additive live migrations have previously been applied with owner authorization. Do not run destructive changes, resets, table drops, broad grants or schema rewrites without explicit approval.
- No merge to `main`, no production deployment and no production scheduler activation without explicit owner approval.
- Never put service-role/secret keys in browser code, `NEXT_PUBLIC_*`, Git, docs, logs or chat. Service-role credentials stay server-only.
- Keep RLS and caller-identity checks. Do not revoke legitimate authenticated RPC grants blindly.
- No direct authenticated booking writes; use narrow RPCs and preserve idempotency/locking.
- No public exact mobile-base address/coordinates, auth IDs, private verification documents or private storage paths.
- Verification and portfolio storage stays private; use authorized short-lived server-signed URLs.
- SQL acceptance data must roll back; do not seed persistent fake marketplace identities/bookings/reviews/payments.
- Do not activate M-Pesa, another payment gateway, subscription pricing, commission or deposits until the owner approves commercial rules and gateway.
- Do not activate reminder/dispatcher schedules until production URL, secrets, credentials and release approval exist.
- Keep Google Maps key server-only; don't ask the owner to paste secrets into chat.

Open owner decisions: payment gateway; independent booking deposit/full-payment policy; cancellation fee/cutoff; provider contact/address release timing; per-customer open-booking cap if desired; subscription pricing/features/grace/cancel policy; whether subscription gates discoverability; commission policy; WhatsApp templates/senders; production scheduler activation.

## 11. Environment and tests

Canonical variable names are in `.env.example`; credential instructions are in `docs/LILLAND_ENVIRONMENT_SETUP.md`. Known pending values/configuration at last check: Google `GOOGLE_MAPS_API_KEY`; Resend API key/from-domain/webhook secret; Twilio account/auth/senders/WhatsApp template/status callback; `NOTIFICATION_DISPATCH_SECRET`; guest and Calendar encryption/state secrets if those integrations are enabled. Supabase Auth phone provider is configured in Dashboard, not by the Twilio app env vars. The local `.env.local` cannot be inspected from this GitHub audit; do not assume any key is present. M-Pesa vars stay blank/deferred.

The live database had 9 auth/profile users, 1 salon and 2 branches; zero independent provider accounts, professional profiles, services, appointments, reviews or marketplace payment records. RLS SQL tests used existing active customer profiles and one active admin profile; IDs intentionally not copied here. No dedicated independent-provider browser QA account is known.

Acceptance files:
- `supabase/tests/independent_provider_rls_transactional_acceptance.sql`
- `supabase/tests/independent_mobile_booking_destination_rls_acceptance.sql`
- `supabase/tests/independent_booking_lifecycle_transactional_acceptance.sql`
- `supabase/tests/independent_marketplace_ranking_acceptance.sql`
- `supabase/tests/independent_marketplace_verified_reviews_acceptance.sql`
- `supabase/tests/independent_notification_preferences_acceptance.sql`
- `supabase/tests/independent_payment_ledger_transactional_acceptance.sql`
- `supabase/tests/provider_subscription_catalog_admin_acceptance.sql`
- `supabase/tests/security_advisor_hardening_acceptance.sql`
- `supabase/tests/authenticated_security_definer_access_acceptance.sql`

In this session tests were executed by reading each SQL file from GitHub and passing its contents to Supabase `execute_sql`; no local shell command was used. To run a file locally against a controlled database with `psql`, use:
```bash
psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/independent_provider_rls_transactional_acceptance.sql
```
The test scripts manage their own transaction and rollback. Do not point this at an environment where the test actors/data prerequisites are not understood.

## 12. Private mobile destination RLS — completed 19 December 2026

The prior RLS-disabled finding is resolved. A rollback-only regression was added at `supabase/tests/independent_mobile_booking_destination_rls_acceptance.sql` and passed against the live Lilland Supabase project both before and after the migration.

The test temporarily enables RLS inside its transaction and verifies:
- Mobile booking confirmation inserts the private destination successfully.
- The booking customer reads the exact destination through `get_independent_booking_destination`.
- An active member of the owning provider account reads that appointment's destination through the same RPC.
- An unrelated active customer who also owns a separate provider account is denied; provider membership in a different account does not authorize destination access.
- Anonymous execution of the public destination RPC is denied.
- Authenticated direct SELECT and INSERT on the private table are denied, and the role has no direct table privileges.
- All test fixtures and the test's transaction-scoped RLS change roll back.

Applied live additive migration: `20261219055459_enable_rls_on_private_mobile_booking_destinations_v1.sql`. Supabase migration ledger reports version `20261219055459`, name `enable_rls_on_private_mobile_booking_destinations_v1`. Live verification confirms RLS enabled and FORCE RLS disabled.

The migration deliberately adds no policy, no client grant and no FORCE RLS. Existing `postgres`-owned SECURITY DEFINER RPCs retain their BYPASSRLS execution path; all customer/provider authorization remains in the RPC. Do not add direct table grants or permissive policies without a separate access-model review.

The Supabase security advisor still reports the unrelated Auth setting `auth_leaked_password_protection` disabled; owner should enable leaked-password protection in Supabase Auth settings.

## 13. Inventory branch integration

The inventory work is on `feature/salon-operations-workforce-redesign`, head `d18bef9ff6c7ce64d9845231fd6453d8c996b227`. Inventory commits include `5b9e8e6bfe46acfbdd5efed1d1f77459e8cdc3e2` (ledger/foundation), `c1c60a3639a8a221e7ea05b7dbde319b3e8e85a7` (permissions/API), and `d18bef9ff6c7ce64d9845231fd6453d8c996b227` (dashboard/UI). The feature marketplace branch tree contains no `inventory_*` paths and no inventory module files. The inventory branch contains `supabase/migrations/20261214100000_inventory_foundation.sql` (blob `641191d701a4e9531ed172b3a6d719c6a94934cf`) and inventory API/UI files. That migration is explicitly marked not applied to live Supabase; current live schema inspection showed no inventory tables. It is an eight-table foundation, not proof that the entire Phase 1–4 inventory scope is complete. Prior audit notes flag design gaps requiring review: transfer destination authorization/lifecycle, quarantine stock treatment, procurement/GRNs, batches/expiry/FEFO, service recipe consumption, retail checkout deductions, stocktaking/reservations/reporting and unit conversions/costing controls. `components/site/header.tsx` differs between branches: marketplace branch blob `d92475b17bdb7db559f4a443dff7144908b15478` includes the Marketplace nav link; inventory branch blob `c0c66cbccb47b9d6ab4040123b5501cd3006d5b0` does not. Preserve the Marketplace link when integrating inventory navigation. The owner previously instructed not to merge or cherry-pick inventory until audit/design approval; no merge has been performed. Integration can be proposed after the schema/code audit and owner approval, but is not authorized merely by this handoff request. Do not merge blindly or overwrite the Marketplace link.

## 14. Current release boundary

All changes in this audit were pushed to the feature branch through GitHub. No local Windows working tree was inspected, so local uncommitted files cannot be ruled out. The last completed green CI run before the latest SQL-test/doc commits was commit `564f7ff620a90fb457ffc18d8740d6f63cc13e9c` (run `50449224305`, workflow `CI`, run number `3032`). Later CI runs for the migration/test/doc changes were still running when this handoff was updated; check GitHub Actions for the current branch head before claiming a green result. The rollback-only database regression, including an unrelated user who owns a different active provider account, passed against the live Supabase project after the migration. This is not browser/E2E coverage or a production deployment. No PR merge, `main` update or production deployment has been performed.


## 16. Provider access to customer personal data — owner decision required (19 December 2026)

A live read-only inspection of `private.get_independent_provider_booking_detail(uuid,uuid)`, the public wrapper, and the provider dashboard found the following current behavior:

- The private function is `SECURITY DEFINER`, owned by `postgres`, uses an empty fixed search path, requires an authenticated active profile, verifies the requested provider account is active and independent, verifies the caller has membership/access to that account, and scopes the booking by both appointment ID and provider-account ID.
- After those authorization checks, it returns customer `full_name`, `phone`, and `email`, plus customer booking `notes`, for every booking status. There is no status-based PII disclosure gate.
- The separate destination RPC also authorizes the customer or active provider-account member, but permits access in `pending`, `confirmed`, and `in_service` states. This was explicitly tested in the mobile destination RLS regression.
- `components/independent-provider-bookings.tsx` calls the detail RPC when the provider opens Booking details. For mobile bookings it also calls the destination RPC for pending, confirmed and in-service states. It renders customer phone/email links and the exact mobile destination.
- The authorization model prevents unrelated accounts from reading the details, but an authorized provider can see personal contact information and the exact home/service destination before accepting the booking.

Recommended privacy-minimizing rule for owner approval:
1. Pending: show only operational booking information needed to decide whether to accept (service, date/time, duration, delivery mode, service-area/approximate locality, price/travel fee, and customer first name or a neutral customer label). Hide phone, email, free-text customer notes and exact mobile address/coordinates/access instructions.
2. Confirmed and in-service: reveal contact information and the exact mobile destination to active authorized provider-account members assigned/entitled to manage that booking. Consider restricting to assigned professional and authorized managers if the membership model supports that distinction.
3. Cancelled, declined, completed and no-show: keep contact and destination hidden by default after the active service window, unless a narrowly scoped operational/legal retention workflow requires access and is audited.
4. Customer always retains access to their own booking and destination under existing customer authorization.
5. Apply the disclosure rule in the database RPCs, not only in React; client-side hiding is not an access control.

No function, policy, schema or UI behavior was changed for this finding. This is a product/privacy decision requiring owner approval before implementation. After approval, add rollback-only RPC tests for each status, provider membership and appointment ownership, update provider UI, and migrate the database functions.

## 15. Mobile destination RLS inspection and regression history

The read-only inspection established that the destination table was owned by `postgres` with BYPASSRLS, client roles had no direct table grants, and the two internal destination functions were SECURITY DEFINER with fixed empty search paths. The earlier compatibility assessment was then proven by the rollback-only test described in Section 12 and the live migration recorded there. The prior statement that RLS remained disabled is superseded.

Current product/privacy behavior is unchanged: the customer and active provider-account members can read the mobile destination while the appointment is pending, confirmed or in service. Whether provider address/contact release should be delayed until acceptance remains an owner decision.


## 10. Provider operating-model separation and disclosure gate — 19 December 2026

Verified against the live schema and branch SQL:

- `provider_accounts.provider_type` is constrained to `salon` or `independent`.
- Salon provider accounts are linked one-to-one to an existing `salons` record and use the existing salon membership model. Independent accounts have no `salon_id` and use `provider_account_memberships` with owner/admin/manager/assistant roles. The membership trigger rejects membership rows for salon provider accounts.
- Independent professional profiles/services are guarded to independent provider accounts. Independent services declare `delivery_modes` as `mobile`, `studio`, or both. This supports a professional who offers both modes without creating a second provider account.
- Independent studio appointments use an active `independent_studio` or `meeting_point` provider location and have no customer destination row. Mobile appointments require a private customer destination and service-area validation.
- Salon branches use `salon_branch` locations linked to the salon and branch. Independent booking confirmation does not accept `salon_branch` locations. Salon-employed stylists therefore remain on the existing salon booking and salon RBAC path; they are not automatically independent marketplace providers. Do not merge the two permission systems.
- Provider subscriptions are associated with provider accounts, but subscription prices, limits, commission rules and entitlements remain unapproved/configurable. Do not invent pricing or make salon employees buy separate independent subscriptions.

### Approved provider disclosure rule and live implementation

The owner approved disclosure of customer contact details, customer notes and exact mobile destination only after an independent provider accepts the booking.

Migration applied to live Supabase:
- Live migration ledger version: `20261219062917`
- Repository file: `supabase/migrations/20261219062917_independent_provider_booking_disclosure_gate_v1.sql`
- It updates the provider booking list/detail RPCs and mobile destination RPC.
- Pending requests: provider list shows only a first-name label and does not return notes; detail RPC redacts phone, email, notes and full name; provider destination RPC denies access.
- Confirmed/in-service bookings: authorized members of the same independent provider account can access contact details, notes and mobile destination.
- Cancelled/completed/no-show: provider contact details, notes and mobile destination are redacted/denied.
- Customers retain access to their own mobile destination while their booking is pending, confirmed or in service.
- Studio bookings never use the private customer-destination RPC. Their service location is the professional's studio location.
- Salon provider accounts and salon employee access are unchanged.

Regression:
- Updated `supabase/tests/independent_mobile_booking_destination_rls_acceptance.sql`.
- Test ran successfully inside an outer transaction with the candidate migration applied; outer rollback left no test schema changes or synthetic records.
- Re-ran the updated acceptance test against the live migrated database: PASS. It checks pending redaction, pending provider destination denial, post-acceptance disclosure, cancellation redaction, unrelated provider denial, customer access, anonymous denial, direct-table privilege denial, and rollback.
- Live checks confirm both private RPCs remain SECURITY DEFINER and the acceptance gates are present.
- This is database/RPC acceptance coverage, not browser/mobile end-to-end testing.

### Still required before claiming full product acceptance

- Browser/mobile E2E for independent mobile booking, independent studio booking, salon-employed stylist booking, and the transition between provider account types.
- Verify customer-facing studio address visibility and exact-address visibility settings in the public profile flow.
- Review whether an independent provider account needs an explicit operating-model field for reporting/pricing. Do not add one until the product distinction and migration/backfill behavior are defined; per-service delivery modes currently support mobile, studio, or both.
- Pricing remains a separate commercial design step. Keep independent solo/studio plans and salon SaaS plans configurable and do not charge salon-employed stylists as independent providers.


## 11. Three-provider-model acceptance follow-up — 19 December 2026

Additional verification after the disclosure gate:

- Confirmed the product has three distinct booking contexts: independent mobile professional, independent studio professional, and salon-employed stylist.
- Independent service delivery is configured per service using `delivery_modes` (`studio`, `mobile`, or both). The booking UI only offers modes supported by the selected service and configured active locations/service areas.
- Studio bookings require an active `independent_studio` or `meeting_point` location and no customer destination. Mobile bookings require a private customer destination, no provider studio location, and a matching active service area. The booking confirmation RPC validates these rules server-side.
- The salon provider account is linked to an existing salon. Salon memberships and staff profiles remain the employee identity/authorization path; independent provider memberships and professional profiles are separately guarded.
- Added `supabase/tests/provider_operating_model_separation_acceptance.sql`. Live transactional test PASS: verified account-type ownership constraint, independent delivery-mode and appointment-mode constraints, membership guard trigger, independent professional guard, and rejection of salon provider accounts as independent memberships/profiles. Transaction rolled back.
- Re-ran live `independent_booking_lifecycle_transactional_acceptance.sql`: PASS (provider setup, moderation, booking lifecycle, notification preference/idempotency, cancellation suppression, customer cancellation; rollback).
- Re-ran live `independent_provider_rls_transactional_acceptance.sql`: PASS (own-account operations allowed; cross-account mutations blocked; rollback).
- Latest branch CI run for `ba49d8bc31369751db1eb28e0bc375f82f26b383` passed dependency audit, typecheck, lint, unit tests and production build.
- Improved `/provider/bookings` empty state: users with active salon membership are told salon employment bookings remain in the salon workspace; independent account setup is clearly presented as a separate, optional workspace for private work. No salon membership or booking is copied into the independent marketplace.

### Remaining acceptance boundary

- No browser/mobile E2E runner is installed in the project package scripts; current GitHub CI covers static checks, unit tests and production build, while SQL acceptance tests exercise live Postgres/RLS transactions. Do not claim real-device or browser journey acceptance until a supported E2E environment is configured and executed.
- The latest UI/doc/test commits after the `ba49d8b` run still need their own CI run to complete before calling the latest branch green.
- No production deploy, main merge, gateway activation, subscription activation, or commercial price/commission decisions were made.


## 12. Studio address disclosure — 19 December 2026

A customer-facing studio-address gap was found and fixed:

- The public professional profile correctly omitted exact studio addresses configured as `confirmed_booking_only`, but the customer-owned booking-detail RPC previously returned only a studio label. Customers could therefore book a studio visit without receiving the exact address after acceptance.
- Added live migration `20261219064010_independent_studio_customer_address_disclosure_v1` at `supabase/migrations/20261219064010_independent_studio_customer_address_disclosure_v1.sql`.
- `private.get_my_independent_booking_detail(uuid)` now includes a `studio_location` object for the booking's own studio/meeting point. It returns the exact `public_address` and coordinates:
  - for `public` visibility, to the customer who owns the appointment;
  - for `confirmed_booking_only`, only when appointment status is `confirmed` or `in_service`;
  - never for `private` visibility, and not while a confirmed-only booking is pending or terminal.
- The function never returns `private_address`. It joins the booked provider location by both location ID and provider account ID. Customer ownership is checked before returning details.
- Customer booking UI now displays the studio/meeting-point address and a Google Maps link when allowed; otherwise it explains why the exact address is not yet available.
- Updated lifecycle acceptance test now creates a confirmed-booking-only studio location, asserts the public profile and pending customer detail do not disclose its address, then asserts the customer receives the address and coordinates after provider acceptance.
- Tested the candidate migration and updated lifecycle acceptance in one outer transaction before applying. PASS.
- Applied the additive migration to live Supabase. Re-ran live lifecycle, mobile destination RLS/disclosure, and provider-model separation acceptance tests: all PASS; test records rolled back.
- No mobile destination disclosure behavior changed in this migration.


## 11. Independent provider setup delivery-mode UX — 19 December 2026

- Audited `app/provider/setup`, `components/independent-provider-setup.tsx`, `app/provider/settings`, and the delivery-configuration RPC migration.
- Found that new independent services were always inserted with `delivery_modes=['studio']`, even though the backend and settings UI support `studio`, `mobile`, or both. This made mobile-only providers rely on a later settings correction and could mislead first-time setup.
- Updated the service creation form to require an explicit selection of studio and/or mobile. The selected values are written directly to `independent_services.delivery_modes`; no default provider mode is assumed.
- Added setup guidance that the provider must first configure an active studio/meeting point for studio delivery and/or an active mobile service area for mobile delivery. This reflects the database trigger, which validates the required location/coverage at service insert/update time, including drafts.
- The booking page already filters the available delivery choices against the selected service's configured modes and available studio/mobile options. The provider settings page already allows later changes through the authorized `set_independent_service_delivery_modes` RPC.
- Salon-employed stylists remain on `/app/staff` and the salon booking/RBAC path. `/provider/setup` is a separate, optional independent-business workspace using the same sign-in; the page explicitly describes that account as separate from salon branch membership. Do not auto-create independent accounts for salon employees.
- No database migration was needed for this UI correction.

### Validation boundary

- Existing SQL rollback-only lifecycle acceptance covers a studio booking and customer studio-address visibility before and after provider acceptance.
- Existing mobile destination RLS/disclosure acceptance covers mobile booking and private destination lifecycle.
- The repository does not currently define a Playwright/browser E2E script or dependency. CI validates typecheck/lint/unit tests/build, but it does not simulate authenticated browser journeys for all three provider models. Do not describe those browser journeys as passed until a real E2E harness and fixtures are added and run.
- Current branch CI for the latest commit must be checked before calling the UI correction green.

## 13. Three-model regression and SaaS pricing-readiness audit — 19 December 2026

### Live acceptance rerun at branch head `3299ab9d097cd5fdacc998dae2b82e68f3368020`

The following rollback-only SQL acceptance tests were fetched from the branch and re-executed against the existing live Lilland Supabase project. All returned PASS; their explicit `ROLLBACK` statements left no synthetic test records:

- `supabase/tests/provider_operating_model_separation_acceptance.sql`: salon provider accounts reject independent memberships and professional profiles; the existing salon membership/staff profile model remains present.
- `supabase/tests/independent_booking_lifecycle_transactional_acceptance.sql`: independent studio setup, moderation, booking, acceptance, customer studio-address disclosure, notification outbox/reminder idempotency and cancellation lifecycle.
- `supabase/tests/independent_provider_rls_transactional_acceptance.sql`: provider account owner can manage own resources; cross-account service, availability, exception and time-off mutations are blocked.
- `supabase/tests/independent_mobile_booking_destination_rls_acceptance.sql`: mobile booking confirmation and customer/provider destination access; pending/terminal provider disclosure denial; unrelated provider, anonymous and direct-table access denial; temporary RLS changes and test data rolled back.

GitHub Actions CI run 3065 for this branch head completed successfully. Its verify job passed dependency audit, typecheck, lint, unit tests and production build.

### SaaS account and subscription boundary verified live

Live schema inspection confirms:

- `provider_accounts.provider_type` distinguishes `salon` from `independent`; salon accounts link to a salon record, while independent accounts use provider-account membership.
- `provider_subscriptions` is keyed to `provider_account_id`, so the subscription belongs to the business/provider account, not to each salon-employed stylist.
- A partial unique index allows at most one current subscription per provider account across `pending`, `trialing`, `active`, `past_due`, `grace_period` and `incomplete` statuses.
- `subscription_plans.audience` supports `salon`, `independent` and `both`.
- Plan versions support monthly/annual billing, currency, amount, trial days and sales enablement.
- The live project currently has one provider account, zero provider subscription rows and zero subscription plan rows. No live plan/pricing catalogue is therefore active.

### Pricing architecture boundary

- A salon-employed stylist is covered operationally by the salon provider account and must not be charged as an independent provider merely for being a staff member.
- An independent professional may offer studio services, mobile services or both. The current supported classification is per service through `independent_services.delivery_modes`; an account can have multiple services and different delivery modes.
- Salon SaaS and independent-provider SaaS can be offered through the same subscription infrastructure without merging their identities, bookings, memberships or customer data.
- The schema does not currently classify an independent account into a separate commercial tier such as solo-mobile versus studio/team. Do not add or infer that pricing segment yet. First define whether plan eligibility depends on provider account type, team size, service delivery modes, locations, usage or another explicit commercial rule.
- Do not seed prices, commissions, stylist seats, booking caps, trials or entitlements until approved. The plan audience and versioning model can hold those decisions once made.

### Browser acceptance limitation

The current package scripts include Next.js build, lint, typecheck and Vitest only. No Playwright/Cypress dependency or browser E2E configuration is present. The successful CI and SQL tests are not authenticated browser/device journey tests. Browser acceptance still needs a deliberate test environment, controlled test identities for customer/provider/salon staff, and safe test credentials; do not use real customer records or claim those journeys passed before execution.

## 14. Browser acceptance preparation — 19 December 2026

### Route and auth inspection

Inspected the current Next.js route handlers and server components:

- `/marketplace` is a public discovery route and renders `IndependentMarketplace`.
- `/provider/setup`, `/provider/bookings`, and `/provider/billing` each call Supabase server auth and redirect unauthenticated visitors to `/login?next=<requested route>`.
- `/provider/setup` reads only active provider-account memberships whose account is independent and active; its copy explicitly says salon accounts/bookings remain separate.
- `/provider/bookings` reads the independent provider account only. If no independent account exists but the user has active salon membership, it directs them to the salon workspace and presents independent work as a separate optional account.
- `/provider/billing` requires an active independent provider account membership with owner/admin role. Salon employees and independent assistants/managers must not see the owner billing workspace.
- `/app/*` routes are session-gated by middleware; role authorization is enforced server-side by the session/permission layer.
- Marketplace booking UI obtains service options from the selected professional and presents only configured delivery modes/locations/areas. Provider booking UI only requests private mobile destination after a booking is confirmed or in service.

### Browser E2E scenarios to automate

1. Anonymous visitor can load `/marketplace`; no authentication cookie is required for public discovery.
2. Anonymous visitor opening `/provider/setup`, `/provider/bookings`, or `/provider/billing` is redirected to login with a safe `next` target.
3. Independent owner can set up a studio-only service and complete a studio booking; customer sees the studio address according to the location's visibility setting.
4. Independent owner can set up a mobile-only service and complete a mobile booking; customer enters a destination; pending provider view cannot reveal contact, notes or exact destination; after acceptance authorized provider can access them.
5. A provider offering both modes can book each service in the mode configured for that service, without an unsupported mode appearing.
6. Salon-employed stylist sees salon workspace/appointments; `/provider/bookings` does not copy salon bookings into independent provider workspace.
7. Salon-employed stylist can optionally establish a separate independent provider account; independent bookings remain separate from salon bookings and customer data.
8. Independent non-owner member cannot access owner/admin billing page; independent owner/admin can.
9. Cross-account provider cannot read or mutate another independent provider's resources.
10. Customer can view own appointment and permitted studio/mobile location information; another customer cannot.

### Safe test environment prerequisites — not yet available/verified

Do not point state-changing E2E tests at production or use existing customer records. Before implementing runnable authenticated journeys, establish:

- A dedicated non-production Supabase project (or a formally isolated test tenant with disposable identities and data). Do not reuse the live production Lilland project for browser tests.
- A test deployment or local app URL configured only for that non-production Supabase project.
- Dedicated test identities for customer, independent owner (studio), independent owner (mobile/both), independent assistant/manager, salon employee, salon manager/admin, and unrelated provider/customer.
- A controlled test-data provisioning/cleanup strategy. Prefer API/RPC fixtures in the isolated project; no hard-coded production IDs and no persistent fake users in production.
- GitHub Actions secrets/environment variables for the non-production Supabase public URL/key and test identity credentials. Never commit auth credentials, service-role keys, storage tokens or session-state files.
- Browser runner and pinned lockfile changes committed together; CI should run Chromium first and publish traces/screenshots only as protected artifacts without PII.

The repository has no Playwright/Cypress package, config or E2E script at this audit point. The current package lock is npm lockfile v3 and CI uses `npm ci`; therefore do not add an unpinned ad-hoc `npx playwright` invocation or edit only `package.json`. Add the browser dependency and matching lockfile through a real npm install, then pin the browser version in CI.

### Current decision

Route inspection is complete. Runnable authenticated browser E2E remains blocked on a non-production test environment and dedicated test identities. No browser tests have been claimed as passing, no live test identities/data were created, and no production DB or application behavior was changed during this preparation.


## 15. Anonymous browser acceptance harness — 19 December 2026

Added a Playwright browser suite for the routes that can be tested without authenticated fixtures:

- Public /marketplace renders for an anonymous visitor.
- /provider/setup, /provider/bookings, and /provider/billing redirect anonymous visitors to /login and preserve the requested return path.
- /app/notifications is redirected by the /app/* middleware and preserves its return path.

The suite is in tests/e2e/marketplace.anonymous.spec.mjs, configured by playwright.config.mjs, and runs with npm run test:e2e:anonymous.

Safety and dependency choices:

- The Playwright web server is a local Next.js dev server.
- Its Supabase URL points to an intentionally unreachable loopback endpoint and uses a test-only publishable-key placeholder. It does not connect to the live Lilland Supabase project and cannot create or read live customer records.
- CI installs the pinned @playwright/test@1.56.1 package with --no-save --package-lock=false. This keeps browser-test tooling out of the application's production dependency graph and leaves the npm lockfile unchanged.
- Chromium is installed in the browser job; traces/screenshots are uploaded only on failure and retained for three days.

These are anonymous route/browser checks only. They do not prove authenticated provider/customer journeys, role-specific database authorization, or live Supabase integration. Those remain separate acceptance work and must use dedicated test identities/data in an isolated test environment. No production deployment, production DB write, test account or persistent test record is part of this harness.
