# Lilland Salon — live schema reconciliation

**Audit date:** 18 December 2026  
**Authoritative Supabase project:** `lilland-salon` (`tqcrorcnawcdlvscztfr`, `eu-west-1`)  
**Git branch inspected:** `feature/independent-marketplace-booking`  
**Base branch:** `phase-2-payment-completion`  
**Scope:** live-schema reconciliation plus the user-authorized additive marketplace migrations completed after the initial read-only audit. The initial baseline below is historical; the current inventory and follow-up sections supersede it.

## Live database baseline

Catalog inspection of the live project found:

| Object | Count |
|---|---:|
| Public base/partitioned tables | 126 |
| Private base/partitioned tables | 1 |
| Columns in public/private | 1,500 |
| Constraints in public/private | 1,053 |
| Indexes in public/private | 446 |
| Functions in public/private | 438 |
| Triggers in public/private | 87 |
| RLS policies in public/private | 61 |
| Applied migration history records | 170 |

All 126 public tables currently have RLS enabled (zero public tables without RLS). The private schema contains the independent mobile booking destination table; it has no direct grants to `anon` or `authenticated`. The moderation queue view is configured as a security-invoker view. The payment ledger, subscription catalog audit and independent notification outbox also have RLS enabled and no direct `anon`/`authenticated` table privileges.

Storage buckets include private `professional-portfolio` and `professional-verification`; portfolio object policies cover member upload/read/update/delete, while verification upload is restricted to the owner and eligible verification status.

A persistent read-only audit notebook is available in the Supabase dashboard:
https://supabase.com/dashboard/project/tqcrorcnawcdlvscztfr/explorer/notebook/bfb61a64-ef71-441f-aab1-a9f41f936c6c

## Migration source reconciliation

The marketplace feature branch currently contains 138 SQL migration files. The live database records 170 applied migrations.

After removing the standard 14-digit timestamp prefix from repository filenames and comparing the remaining suffixes to Supabase migration names:
- 120 live migration names match a repository filename exactly.
- 50 live migration records have no exact normalized filename match.
- 18 repository SQL filenames have no exact normalized match in the live migration ledger.

This is a filename-based reconciliation, not proof that every unmatched item is absent from all source history: several older migrations were renamed or numbered differently. However, the marketplace/independent-provider migration family beginning with `20261216220223` has no matching SQL files on this feature branch. The missing live migration records in that family are:

- `20261216220223` — `provider_account_ownership_foundation_v1`
- `20261216220302` — `provider_account_rls_membership_helper_v1`
- `20261216220538` — `provider_subscription_foundation_v1`
- `20261216220603` — `subscription_plan_and_invoice_integrity_v1`
- `20261216220813` — `enable_postgis_for_provider_locations`
- `20261216220833` — `provider_location_geography_foundation_v1`
- `20261216220851` — `provider_service_areas_and_branch_location_mapping_v1`
- `20261217091736` — `independent_professional_operations_foundation_v1`
- `20261217091810` — `independent_professional_moderation_hardening_v1`
- `20261217091932` — `independent_professional_policy_scope_fix_v1`
- `20261217092009` — `independent_professional_availability_integrity_v1`
- `20261217092109` — `move_professional_permission_helper_to_private_schema_v1`
- `20261217102159` — `professional_verification_and_moderation_workflows_v1`
- `20261217102221` — `professional_moderation_transition_hardening_v1`
- `20261217102235` — `professional_verification_owner_submission_access_v1`
- `20261217102255` — `professional_verification_submission_guard_fix_v1`
- `20261217102313` — `professional_moderation_admin_read_access_v1`
- `20261217102343` — `professional_moderation_queue_and_audit_hardening_v1`
- `20261217102416` — `professional_moderation_policy_and_index_optimization_v1`
- `20261217102631` — `independent_booking_foundation_v1`
- `20261217102653` — `independent_booking_slot_and_confirmation_rpcs_v1`
- `20261217102729` — `independent_booking_lifecycle_controls_v1`
- `20261217102807` — `independent_booking_foreign_key_indexes_v1`
- `20261217102817` — `independent_booking_provider_lifecycle_v1`
- `20261217104419` — `independent_marketplace_discovery_privacy_v1`
- `20261217104451` — `marketplace_discovery_private_executor_v1`
- `20261217104835` — `independent_mobile_service_location_booking_v1`
- `20261217104847` — `mobile_booking_destination_deferred_integrity_v1`
- `20261217104913` — `mobile_service_area_hierarchy_and_booking_validation_v1`
- `20261217104935` — `independent_booking_legacy_confirmation_location_guard_v1`
- `20261217105213` — `independent_professional_location_settings_rpcs_v1`
- `20261217105436` — `independent_professional_delivery_configuration_and_settings_read_v1`
- `20261217105445` — `independent_delivery_validation_draft_service_compatibility_v1`
- `20261217123005` — `independent_professional_public_profile_detail_v1`
- `20261217123147` — `independent_marketplace_geographic_search_v1`
- `20261217123449` — `independent_provider_booking_operations_read_v1`
- `20261217123505` — `independent_booking_operations_duplicate_index_cleanup_v1`
- `20261217123628` — `independent_provider_booking_detail_history_schedule_v1`
- `20261217123657` — `independent_provider_booking_detail_account_scope_guard_v1`
- `20261217123942` — `independent_booking_action_security_idempotency_destination_guard_v1`
- `20261217124025` — `independent_destination_readonly_function_stability_fix_v1`

**Recovery completed on 19 December 2026:** the exact original SQL for all 41 records above was read from `supabase_migrations.schema_migrations.statements[1]` in the live Supabase ledger and exported verbatim into `supabase/migrations/` using the original 14-digit version and migration name. This was a read-only database operation: no migration was applied, no live schema was changed, and no migration ledger row was inserted or modified. Each recovered record had one stored statement and an empty `rollback` array. The exact files are now present in the feature branch. Do not re-run them against the already-migrated Lilland project; their purpose is to restore reproducibility for a fresh database and preserve the historical migration source.

The earlier cross-branch recovery search against `audit/p0-1-migration-reconciliation`, `integration/lilland-production-reconciliation`, `phase-2-payments-notifications`, `phase-3-notifications-hardening` and `phase-2-payment-completion` was accurate for those branches but incomplete as a recovery method: it did not inspect the SQL stored in the live migration ledger. The 18 other filename mismatches noted above still require individual reconciliation; the 41 independent-provider migration sources are no longer missing. The ledger's `statements` field is the authoritative recovered source for these 41 files; retain the exact bytes and do not rewrite them as a new baseline.

## Marketplace code/schema review

The current feature branch has working UI/routes for marketplace discovery, public professional profiles, customer booking and cancellation, provider setup, location/availability settings, and provider booking operations.

Live schema checks confirmed the core frontend fields exist, including:
- portfolio: `media_path`, `media_kind`, `visibility`, `moderation_status`, `consent_confirmed`, `display_order`;
- verification: `verification_type`, `status`, `submitted_at`, `reviewer_note`;
- verification document metadata: `verification_id`, `storage_path`, `document_kind`, `mime_type`, `file_size_bytes`, `uploaded_by`;
- provider availability and time-off fields used by the settings screens;
- booking RPC signatures used by customer/provider workflows.

### Current readiness issues

1. **Tenant-scope RLS defects — fixed.** The five affected owner policies were corrected by migration 20261218172628; a rollback-only authenticated-role cross-account test passed.
2. **Rejected-verification resubmission — fixed.** The Storage upload policy and private document-parent trigger now allow the rejected resubmission path while preserving owner/path checks.
3. **Radius discovery and address lookup — implemented, key pending.** Radius-based discovery and booking, Google Maps Geocoding API v4 server route, address candidate selection and private destination persistence are implemented. The Google Maps key has not yet been configured or live-tested; the user will add it to local .env.
4. **Authenticated browser E2E — still outstanding.** Rollback-only database acceptance tests cover provider setup/moderation, RLS, booking lifecycle, notification outbox, payment ledger, subscription catalog controls and reviews. There are still no independent provider listings or persisted test appointments; a real browser flow must be run with a real approved provider and customer before public launch.
5. **Private verification documents — server-side only.** The admin route checks platform-admin status and issues short-lived signed URLs. Do not add broad direct Storage or table read policies.

## CI status

GitHub Actions run 50377650920 completed successfully for code commit 677ed67d3d2b927cb8919bb3c39922617bef0974. Dependency installation, high-severity audit gate, TypeScript, ESLint, unit tests and production build all passed. Subsequent commits after that run are documentation-only. No Vercel production deployment or merge to main was performed.

## Next implementation sequence

1. Complete CI and address any TypeScript/lint/build regressions.
2. Finish payment checkout adapter, payment-policy snapshots and reconciliation only after the gateway and commercial payment rules are approved.
3. Complete subscription checkout/renewal/entitlement enforcement only after the user approves plan prices and feature limits.
4. Configure notification provider credentials and the Vault-backed Supabase Cron dispatcher after the stable production URL is approved.
5. Run authenticated browser E2E with an approved independent professional and customer; then conduct a full security, accessibility and load review. No production deployment or merge to main is included.

## Follow-up fixes — 18 December 2026

Applied to live Supabase project `tqcrorcnawcdlvscztfr` and committed to the feature branch:

- Corrected five independent-professional RLS policies to correlate each professional profile's `provider_account_id` with the outer row's provider account. This closes the tautological self-comparison in the affected DELETE/INSERT policy predicates.
- Fixed rejected-verification resubmission consistently in all three enforcement layers: private Storage upload policy, verification-document parent trigger, and existing workflow transition. Replacement documents can now be uploaded while status is `rejected`; the owner can then transition the verification to `submitted` under the existing workflow guard. Ownership, provider/profile/verification folder matching, private bucket, and document metadata checks remain in force.
- Migration: `20261218172628_independent_provider_rls_and_verification_resubmission_hardening_v1.sql`.
- Verified live policy definitions now compare profile and row provider-account IDs; Storage upload accepts only `not_submitted` or `rejected`; document-parent trigger remains SECURITY DEFINER in the private schema and enforces owner/path/parent matching.
- No customer/provider test identities, appointments, verification documents, or other test records were created. Authenticated cross-account E2E still requires real test identities and should be completed before public launch.
- The security advisor still reports pre-existing findings involving other SECURITY DEFINER functions, leaked-password protection, and extension placement; these are outside this targeted migration and remain tracked for separate review.


## Marketplace acceptance and mobile radius booking follow-up — 18 December 2026

### Authenticated-role RLS acceptance

- Added `supabase/tests/independent_provider_rls_transactional_acceptance.sql`.
- Executed the script against `lilland-salon` using two existing active customer profile subjects, the PostgreSQL `authenticated` role, and JWT subject claims.
- Test created two temporary independent provider accounts, profiles, services, weekly availability rows, date exceptions, and pending time-off rows; all operations ran inside one transaction and were rolled back.
- Result: **PASS** — each owner could delete their own permitted rows; the other account could not delete the corresponding rows across all four tested tables (zero rows affected under RLS).
- Post-test inventory confirms zero independent provider accounts, professional profiles, services, or appointments remain. No test identities or rows were persisted.
- This is a database authenticated-role/RLS test, not a browser sign-in or complete customer booking E2E. The project has no independent professional listings or appointments yet, so an end-to-end real marketplace booking cannot be completed until a provider is onboarded and approved.

### Radius-based discovery and booking UX

- Updated `components/independent-marketplace.tsx` with explicit device-location capture and 5/10/25/50/100 km marketplace radius selection. Coordinates are only sent after the customer chooses the location button; no location is collected automatically.
- Updated `components/independent-booking.tsx` to support mobile services for both region and radius coverage, collect destination latitude/longitude using browser geolocation or manual coordinate entry, and send numeric coordinates to the existing confirmation RPC. The database continues to enforce the actual service-area boundary; the UI does not make its own approval decision.
- Added active Kenya destination-region choices to the public-safe booking-options projection. Applied migration ledger version `20261218173227` (`independent_booking_destination_region_options_v1`). It adds region names/IDs only and does not expose provider account IDs, private mobile base addresses, or exact provider coordinates.
- Updated `components/independent-provider-settings.tsx` to let a professional capture their mobile-base origin coordinates with explicit browser geolocation consent.
- The provider's exact mobile-base coordinates remain private; customer destination coordinates remain stored in the private booking destination table and are read only through the existing authorized booking RPC.
- Google Maps Geocoding API v4 is now integrated through a server-only route using GOOGLE_MAPS_API_KEY. Marketplace search and mobile booking UIs accept an address, display up to five candidate matches, and require the customer to select a candidate before coordinates are used. Submitted addresses are not persisted or logged by the geocoding route. The key is not configured yet; the user will add it to local .env and perform the live API test. Device geolocation and manual coordinate entry remain available.

### CI and release status

- The prior RLS hardening commit CI run `50349431746` completed successfully across dependency audit, TypeScript, lint, unit tests, and production build.
- New CI was queued for the latest marketplace/location changes; its result must be checked before marking the branch green.
- All work remains on `feature/independent-marketplace-booking`. No merge, `main` modification, or production deployment was performed.


## Additional infrastructure milestones — 18 December 2026

### Independent appointment payment ledger

- Deployed provider-agnostic tables for payment intents, captured transactions, refunds, provider settlements, signature-verified/redacted webhook inbox records and append-only payment events.
- Status transitions are guarded; transaction references and provider event IDs are unique; refund totals cannot exceed captured amounts; payment intent status synchronizes with transaction outcomes.
- All six ledger tables have RLS enabled and no direct anon/authenticated privileges. Server-side service-role writes only.
- Settlement snapshots support optional commission; commission defaults to zero. No checkout route, payment provider adapter, real payment, refund or settlement is active. M-Pesa/Daraja remains deferred.
- Rollback-only payment ledger acceptance test passed; no payment records remain.

### Subscription catalog administration

- Added platform-admin RPCs and UI for plan definitions, monthly/annual immutable price versions, typed entitlements, sales activation and append-only catalog audit events.
- Added provider-owner/admin billing visibility for subscriptions, invoices and payments.
- No plans, prices, entitlements, subscriptions, invoices or subscription payments have been seeded. No recurring charge is active.
- Rollback-only test verified admin-only plan/version/feature creation, non-admin denial and audit events; all rows rolled back.

### Independent booking notification outbox

- Booking created/accepted/declined/customer-cancelled/service-started/completed/provider-cancelled events enqueue private email jobs for the customer and/or provider owner/admin.
- Dispatcher claims jobs with a service-role-only RPC; Resend/Twilio status callbacks update delivery records. Direct authenticated/anonymous outbox reads and claims are denied.
- Independent notification preferences and consent timestamps now support email, SMS and WhatsApp. Email is enabled by default; SMS/WhatsApp jobs require explicit opt-in and a verified Supabase Auth phone. The phone-verification UI is implemented. Supabase Auth phone confirmations and its Twilio SMS provider, Resend/Twilio app credentials, approved senders/templates, webhook secrets and scheduled invocation remain required.
- pg_cron, supabase_vault and pg_net are installed. The production schedule is intentionally not created until the stable production URL and dispatch secret are approved.
- Rollback-only test verified outbox creation and denied direct authenticated access; no jobs remain.

### Current empty-state verification

At the end of these tests, the live database still has zero independent provider accounts, professional profiles, independent services, independent appointments, payment intents, captured payments, refunds, provider settlements, independent notification jobs, subscription plans and subscription catalog audit rows. No synthetic business data was left behind.


## Security advisor snapshot after the new infrastructure migrations

The current Supabase Security Advisor reports:
- 85 informational findings for RLS-enabled tables with no policies. This includes intentionally service-only payment, notification and subscription-audit tables; direct anon/authenticated privileges are revoked.
- 1 warning for an extension located in the public schema (pre-existing extension placement; not changed in this implementation).
- 9 warnings for SECURITY DEFINER functions executable by anon and 21 executable by authenticated users. The six new subscription catalog admin RPCs are among the authenticated warnings; each checks `private.is_platform_admin()`, uses a fixed empty search path and writes an audit event. They should still receive a focused security review before production.
- 1 warning because leaked-password protection is disabled in Supabase Auth. Enable this in the Supabase Auth security settings before public launch after reviewing the effect on existing sign-in flows.

No anon/authenticated direct table access is granted to the new payment ledger, notification outbox or subscription catalog audit table. The notification claim RPC is service-role-only. Security Advisor warnings are not equivalent to confirmed exploitable vulnerabilities; each requires review against the intended access model.
