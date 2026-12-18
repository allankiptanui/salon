# Lilland Salon — live schema reconciliation

**Audit date:** 18 December 2026  
**Authoritative Supabase project:** `lilland-salon` (`tqcrorcnawcdlvscztfr`, `eu-west-1`)  
**Git branch inspected:** `feature/independent-marketplace-booking`  
**Base branch:** `phase-2-payment-completion`  
**Scope:** read-only schema inspection and source-control reconciliation. No production DDL or data changes were made during this audit.

## Live database baseline

Catalog inspection of the live project found:

| Object | Count |
|---|---:|
| Public + private base/partitioned tables | 117 |
| Columns | 1,368 |
| Constraints | 1,939 |
| Indexes | 411 |
| Functions in public/private | 409 |
| Triggers | 114 |
| RLS policies in public/private | 61 |
| Applied migration history records | 156 |

All 116 public tables inspected have RLS enabled. The private schema contains the independent mobile booking destination table; it has no direct grants to `anon` or `authenticated`. The moderation queue view is configured as a security-invoker view.

Storage buckets include private `professional-portfolio` and `professional-verification`; portfolio object policies cover member upload/read/update/delete, while verification upload is restricted to the owner and eligible verification status.

A persistent read-only audit notebook is available in the Supabase dashboard:
https://supabase.com/dashboard/project/tqcrorcnawcdlvscztfr/explorer/notebook/bfb61a64-ef71-441f-aab1-a9f41f936c6c

## Migration source reconciliation

The marketplace feature branch contains 124 SQL migration files. The live database records 156 applied migrations.

After removing the standard 14-digit timestamp prefix from repository filenames and comparing the remaining suffixes to Supabase migration names:
- 106 live migration names match a repository filename exactly.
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

**Important:** the live database already contains these objects and migrations are recorded as applied. Do not replay them, recreate their tables, or fabricate historical SQL under the original version identifiers. Recover original SQL from an authoritative branch/backup where possible. If the originals cannot be recovered, create a separately named, clearly documented forward baseline/snapshot for clean-environment provisioning after a full schema dump and review; never present it as the original migration history.

## Marketplace code/schema review

The current feature branch has working UI/routes for marketplace discovery, public professional profiles, customer booking and cancellation, provider setup, location/availability settings, and provider booking operations.

Live schema checks confirmed the core frontend fields exist, including:
- portfolio: `media_path`, `media_kind`, `visibility`, `moderation_status`, `consent_confirmed`, `display_order`;
- verification: `verification_type`, `status`, `submitted_at`, `reviewer_note`;
- verification document metadata: `verification_id`, `storage_path`, `document_kind`, `mime_type`, `file_size_bytes`, `uploaded_by`;
- provider availability and time-off fields used by the settings screens;
- booking RPC signatures used by customer/provider workflows.

### Issues to address before marketplace production acceptance

1. **RLS policy predicate defects to review.** Five owner policy expressions contain the tautology `p.provider_account_id = p.provider_account_id` rather than comparing the profile's provider account to the row's provider account. Affected policies:
   - `independent_services_manager_or_owner_delete`
   - `professional_availability_exceptions_owner_delete`
   - `professional_availability_rules_owner_delete`
   - `professional_time_off_owner_insert`
   - `professional_time_off_owner_or_manager_delete`

   These expressions do not establish the intended tenant/account equality. Correct them with a reviewed additive migration and test cross-account access before public launch. No policy was changed in this audit.

2. **Verification resubmission mismatch.** The UI permits resubmission when a verification is `rejected`, and the metadata insert policy also permits that status. The private Storage upload policy currently only permits uploads when verification status is `not_submitted`. A rejected verification therefore cannot complete the UI's resubmission flow until the Storage policy is reconciled.

3. **Mobile radius booking UX.** The booking component currently offers only region-backed service areas. Radius-based service areas need a customer coordinate/geocoding step before they can be selected and booked. This is intentionally not approximated by a fake region option.

4. **Authenticated end-to-end acceptance remains outstanding.** No independent professional/customer test identities or booking rows were persisted during this audit. The frontend must still be exercised with temporary authenticated identities and rollback/cleanup controls before the marketplace is declared production-ready.

5. **Private verification documents.** Keep verification document reads server-side and reviewer-authorized. Do not add broad direct Storage or table read policies to make the UI convenient.

## CI status

GitHub Actions run `50231604843` completed successfully for the feature branch before the generated type snapshot was added. Dependency high-severity audit, TypeScript, lint, unit tests, and production build all passed. The generated type snapshot and this reconciliation note should receive their own branch CI run before they are treated as verified.

## Next implementation sequence

1. Preserve this live-schema baseline and recover missing original migration sources where possible.
2. Fix the five tenant-scope policy predicates and rejected-verification Storage resubmission mismatch in a reviewed additive migration, with security tests.
3. Add a customer geocoding/location step for radius mobile coverage.
4. Run authenticated customer/provider E2E booking, cancellation, provider acceptance/decline, service lifecycle, destination privacy, portfolio moderation, and verification flows.
5. Only after acceptance, prepare a controlled release plan. No production deployment or merge to `main` is included in this audit.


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
- Address-to-coordinate geocoding is not yet connected. Device geolocation and manual coordinate entry are implemented, but a commercial geocoding provider and server-side API credential have not been selected/configured. Do not send customer addresses to a third-party geocoder until the provider and privacy terms are approved.

### CI and release status

- The prior RLS hardening commit CI run `50349431746` completed successfully across dependency audit, TypeScript, lint, unit tests, and production build.
- New CI was queued for the latest marketplace/location changes; its result must be checked before marking the branch green.
- All work remains on `feature/independent-marketplace-booking`. No merge, `main` modification, or production deployment was performed.
