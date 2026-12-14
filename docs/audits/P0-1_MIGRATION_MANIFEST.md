# P0.1 — Migration manifest and ledger reconciliation

**Audit branch:** `audit/p0-1-migration-reconciliation`  
**Source baseline:** `feature/salon-operations-workforce-redesign`  
**Baseline commit:** `d18bef9ff6c7ce64d9845231fd6453d8c996b227`  
**Repository:** `allankiptanui/salon`  
**Prepared:** 2026-12-14

## Executive status

This is a **source-and-ledger reconciliation manifest**, not an approval to run migrations. The operations baseline contains 128 migration files by the earlier branch-tree audit. Phase 3 adds four more, bringing the reviewed source set to 132. The migration ledger snapshot previously inspected contained 113 records in the `lilland-salon` Supabase project; a second project named `lilland` had no recorded migrations. Neither project was classified as production or staging, and this audit did not connect to either database or execute SQL.

The file list below contains 132 manifest entries. Five previously unresolved `20261213...` suffixes have now been retrieved and verified on the operations branch. Seven initial `0001`–`0007` baseline filenames remain unresolved because the available GitHub file-list endpoint did not expose the default-branch migration directory; their versions are retained without guessing.

## Reconciliation summary

| Category | Count | Required treatment |
|---|---:|---|
| Operations baseline migration files | 128 | Do not replay automatically; reconcile file identity and ledger first |
| Phase 3 additions | 4 | Keep pending until notification acceptance tests pass |
| Historical source files `0001`–`0014` absent from the current ledger | 14 | Treat as historical baseline, not as 14 pending migrations |
| Source/ledger filename mismatch | 1 | Map the source handover migration to the existing ledger record; do not rename or reapply blindly |
| New source migration absent from ledger in operations baseline | 1 | Guest account completion; validate on a disposable database first |
| Additional Phase 3 source migrations absent from ledger | 4 | Apply only after separate review and acceptance |
| Exact source-name matches in the 128-file operations set | 112 | Confirm object state and provenance before release |

The 128-file count reconciles as: seven initial baseline files + four tenant-foundation files from PR #1 + 111 migration files in the PR #6 integration set + six post-integration migrations. The five `20261213...` migrations are present in the refreshed ledger under their recorded names; the only newly unrecorded operations-baseline migration remains `20261214120000_guest_booking_compulsory_account_completion.sql`. The PR #6 patch inventory was fetched from the integration PR; before release, re-fetch file contents from the exact baseline commit and compare blob hashes, because patch snapshots and later branch heads are not interchangeable.

## Migration manifest

| # | Source path / version | Source set | Ledger / review status |
|---:|---|---|---|
| 1 | `supabase/migrations/0001_<suffix-not-retrieved>.sql` | main baseline | legacy baseline; absent from current ledger; exact suffix unresolved |
| 2 | `supabase/migrations/0002_<suffix-not-retrieved>.sql` | main baseline | legacy baseline; absent from current ledger; exact suffix unresolved |
| 3 | `supabase/migrations/0003_<suffix-not-retrieved>.sql` | main baseline | legacy baseline; absent from current ledger; exact suffix unresolved |
| 4 | `supabase/migrations/0004_<suffix-not-retrieved>.sql` | main baseline | legacy baseline; absent from current ledger; exact suffix unresolved |
| 5 | `supabase/migrations/0005_<suffix-not-retrieved>.sql` | main baseline | legacy baseline; absent from current ledger; exact suffix unresolved |
| 6 | `supabase/migrations/0006_<suffix-not-retrieved>.sql` | main baseline | legacy baseline; absent from current ledger; exact suffix unresolved |
| 7 | `supabase/migrations/0007_<suffix-not-retrieved>.sql` | main baseline | legacy baseline; absent from current ledger; exact suffix unresolved |
| 8 | `supabase/migrations/0008_tenant_foundation.sql` | PR #1 / tenant foundation | legacy baseline; absent from current ledger |
| 9 | `supabase/migrations/0009_distributed_rate_limits.sql` | PR #1 / tenant foundation | legacy baseline; absent from current ledger |
| 10 | `supabase/migrations/0010_tenant_scoped_rpcs.sql` | PR #1 / tenant foundation | legacy baseline; absent from current ledger |
| 11 | `supabase/migrations/0011_tenant_admin_operations.sql` | PR #1 / tenant foundation | legacy baseline; absent from current ledger |
| 12 | `supabase/migrations/0012_mpesa_deposits.sql` | PR #6 integration migration patch | legacy baseline; absent from current ledger |
| 13 | `supabase/migrations/0013_payment_operations.sql` | PR #6 integration migration patch | legacy baseline; absent from current ledger |
| 14 | `supabase/migrations/0014_phase2_payment_hardening.sql` | PR #6 integration migration patch | legacy baseline; absent from current ledger |
| 15 | `supabase/migrations/0015_admin_governance_and_branch_assignments.sql` | PR #6 integration migration patch | exact filename match in prior ledger snapshot |
| 16 | `supabase/migrations/0016_owner_admin_authority_hardening.sql` | PR #6 integration migration patch | exact filename match in prior ledger snapshot |
| 17 | `supabase/migrations/0017_authority_null_guard.sql` | PR #6 integration migration patch | exact filename match in prior ledger snapshot |
| 18 | `supabase/migrations/0018_branch_scoped_dashboard_metrics.sql` | PR #6 integration migration patch | exact filename match in prior ledger snapshot |
| 19 | `supabase/migrations/0019_branch_scoped_staff_management.sql` | PR #6 integration migration patch | exact filename match in prior ledger snapshot |
| 20 | `supabase/migrations/0020_admin_payment_policy_settings.sql` | PR #6 integration migration patch | exact filename match in prior ledger snapshot |
| 21 | `supabase/migrations/0021_owner_approval_decisions.sql` | PR #6 integration migration patch | exact filename match in prior ledger snapshot |
| 22 | `supabase/migrations/0022_manager_staff_suspension.sql` | PR #6 integration migration patch | exact filename match in prior ledger snapshot |
| 23 | `supabase/migrations/0023_branch_scoped_appointment_status.sql` | PR #6 integration migration patch | exact filename match in prior ledger snapshot |
| 24 | `supabase/migrations/0024_branch_deactivation_approval_and_primary_switch.sql` | PR #6 integration migration patch | exact filename match in prior ledger snapshot |
| 25 | `supabase/migrations/0025_unique_pending_admin_approvals.sql` | PR #6 integration migration patch | exact filename match in prior ledger snapshot |
| 26 | `supabase/migrations/0026_allow_manager_restore_inactive_staff.sql` | PR #6 integration migration patch | exact filename match in prior ledger snapshot |
| 27 | `supabase/migrations/0027_manager_refund_limits.sql` | PR #6 integration migration patch | exact filename match in prior ledger snapshot |
| 28 | `supabase/migrations/0028_enforce_booking_payment_hold.sql` | PR #6 integration migration patch | exact filename match in prior ledger snapshot |
| 29 | `supabase/migrations/0029_staff_service_workflow.sql` | PR #6 integration migration patch | exact filename match in prior ledger snapshot |
| 30 | `supabase/migrations/0030_operations_workforce_engagement.sql` | PR #6 integration migration patch | exact filename match in prior ledger snapshot |
| 31 | `supabase/migrations/0031_operations_workforce_engagement.sql` | PR #6 integration migration patch | exact filename match in prior ledger snapshot |
| 32 | `supabase/migrations/0032_tip_and_audit_integrity.sql` | PR #6 integration migration patch | exact filename match in prior ledger snapshot |
| 33 | `supabase/migrations/0033_overtime_escalation_commission_accrual.sql` | PR #6 integration migration patch | exact filename match in prior ledger snapshot |
| 34 | `supabase/migrations/0034_branch_filtered_kpis.sql` | PR #6 integration migration patch | exact filename match in prior ledger snapshot |
| 35 | `supabase/migrations/0035_customer_cancellation_followups.sql` | PR #6 integration migration patch | exact filename match in prior ledger snapshot |
| 36 | `supabase/migrations/0036_google_calendar_connections.sql` | PR #6 integration migration patch | exact filename match in prior ledger snapshot |
| 37 | `supabase/migrations/0037_staff_breaks_and_overtime_actuals.sql` | PR #6 integration migration patch | exact filename match in prior ledger snapshot |
| 38 | `supabase/migrations/0038_verified_appointment_reviews.sql` | PR #6 integration migration patch | exact filename match in prior ledger snapshot |
| 39 | `supabase/migrations/0039_booking_duration_snapshot.sql` | PR #6 integration migration patch | exact filename match in prior ledger snapshot |
| 40 | `supabase/migrations/0040_versioned_salon_policy_centre.sql` | PR #6 integration migration patch | exact filename match in prior ledger snapshot |
| 41 | `supabase/migrations/0041_publish_salon_policies.sql` | PR #6 integration migration patch | exact filename match in prior ledger snapshot |
| 42 | `supabase/migrations/0042_kpi_branch_authorization_notifications.sql` | PR #6 integration migration patch | exact filename match in prior ledger snapshot |
| 43 | `supabase/migrations/0043_safe_appointment_rescheduling.sql` | PR #6 integration migration patch | exact filename match in prior ledger snapshot |
| 44 | `supabase/migrations/0044_reschedule_role_guard.sql` | PR #6 integration migration patch | exact filename match in prior ledger snapshot |
| 45 | `supabase/migrations/0045_reactivation_availability_validation.sql` | PR #6 integration migration patch | exact filename match in prior ledger snapshot |
| 46 | `supabase/migrations/0046_deposit_waiver_eligibility.sql` | PR #6 integration migration patch | exact filename match in prior ledger snapshot |
| 47 | `supabase/migrations/0047_loyalty_referrals_waitlist.sql` | PR #6 integration migration patch | exact filename match in prior ledger snapshot |
| 48 | `supabase/migrations/0048_rewards_catalogue_redemption.sql` | PR #6 integration migration patch | exact filename match in prior ledger snapshot |
| 49 | `supabase/migrations/0049_atomic_reward_redemption_review.sql` | PR #6 integration migration patch | exact filename match in prior ledger snapshot |
| 50 | `supabase/migrations/0050_configurable_loyalty_tiers.sql` | PR #6 integration migration patch | exact filename match in prior ledger snapshot |
| 51 | `supabase/migrations/0051_atomic_waitlist_acceptance.sql` | PR #6 integration migration patch | exact filename match in prior ledger snapshot |
| 52 | `supabase/migrations/0052_reactivation_null_role_guard.sql` | PR #6 integration migration patch | exact filename match in prior ledger snapshot |
| 53 | `supabase/migrations/0053_atomic_appointment_cancellation_reason.sql` | PR #6 integration migration patch | exact filename match in prior ledger snapshot |
| 54 | `supabase/migrations/0054_branch_cash_management.sql` | PR #6 integration migration patch | exact filename match in prior ledger snapshot |
| 55 | `supabase/migrations/0055_customer_family_profiles.sql` | PR #6 integration migration patch | exact filename match in prior ledger snapshot |
| 56 | `supabase/migrations/0056_scheduled_finish_overtime_calculation.sql` | PR #6 integration migration patch | exact filename match in prior ledger snapshot |
| 57 | `supabase/migrations/0057_workforce_breaks_and_attendance_reconciliation.sql` | PR #6 integration migration patch | exact filename match in prior ledger snapshot |
| 58 | `supabase/migrations/0058_staff_time_off_and_booking_blocks.sql` | PR #6 integration migration patch | exact filename match in prior ledger snapshot |
| 59 | `supabase/migrations/0059_staff_transfer_approval_workflow.sql` | PR #6 integration migration patch | exact filename match in prior ledger snapshot |
| 60 | `supabase/migrations/0060_enforce_staff_transfer_effective_date.sql` | PR #6 integration migration patch | exact filename match in prior ledger snapshot |
| 61 | `supabase/migrations/20261207033046_cash_refund_request_status_qualification.sql` | PR #6 integration migration patch | exact filename match in prior ledger snapshot |
| 62 | `supabase/migrations/20261207041726_revoke_unsafe_public_table_privileges.sql` | PR #6 integration migration patch | exact filename match in prior ledger snapshot |
| 63 | `supabase/migrations/20261207101923_exact_commission_discount_allocation.sql` | PR #6 integration migration patch | exact filename match in prior ledger snapshot |
| 64 | `supabase/migrations/20261207122000_qr_queue_age_pricing_foundation.sql` | PR #6 integration migration patch | exact filename match in prior ledger snapshot |
| 65 | `supabase/migrations/20261207122952_reissue_walkin_booking_invite.sql` | PR #6 integration migration patch | exact filename match in prior ledger snapshot |
| 66 | `supabase/migrations/20261207123000_suppress_expired_guest_notifications.sql` | PR #6 integration migration patch | exact filename match in prior ledger snapshot |
| 67 | `supabase/migrations/20261207123500_fix_guest_notification_claim_ambiguity.sql` | PR #6 integration migration patch | exact filename match in prior ledger snapshot |
| 68 | `supabase/migrations/20261207124000_qr_queue_foreign_key_indexes.sql` | PR #6 integration migration patch | exact filename match in prior ledger snapshot |
| 69 | `supabase/migrations/20261207125000_sync_walkin_queue_appointment_status.sql` | PR #6 integration migration patch | exact filename match in prior ledger snapshot |
| 70 | `supabase/migrations/20261207130000_serialize_walkin_slot_reservations.sql` | PR #6 integration migration patch | exact filename match in prior ledger snapshot |
| 71 | `supabase/migrations/20261207131000_age_price_reception_walkins.sql` | PR #6 integration migration patch | exact filename match in prior ledger snapshot |
| 72 | `supabase/migrations/20261207131500_revoke_notification_trigger_rpc.sql` | PR #6 integration migration patch | exact filename match in prior ledger snapshot |
| 73 | `supabase/migrations/20261207132000_fix_reception_walkin_idempotency.sql` | PR #6 integration migration patch | exact filename match in prior ledger snapshot |
| 74 | `supabase/migrations/20261207190000_branch_scoped_appointment_rls.sql` | PR #6 integration migration patch | exact filename match in prior ledger snapshot |
| 75 | `supabase/migrations/20261207200000_optimize_auth_rls_initplans.sql` | PR #6 integration migration patch | exact filename match in prior ledger snapshot |
| 76 | `supabase/migrations/20261207200546_persist_encrypted_branch_checkin_qr_tokens.sql` | PR #6 integration migration patch | exact filename match in prior ledger snapshot |
| 77 | `supabase/migrations/20261207200713_reception_shift_handover_log.sql` | PR #6 integration migration patch | ledger name mismatch: ledger has add_reception_shift_handover_log |
| 78 | `supabase/migrations/20261207201904_add_reception_handover_acknowledgement.sql` | PR #6 integration migration patch | exact filename match in prior ledger snapshot |
| 79 | `supabase/migrations/20261207202048_grant_reception_handover_acknowledgement.sql` | PR #6 integration migration patch | exact filename match in prior ledger snapshot |
| 80 | `supabase/migrations/20261207204805_optimize_walkin_queue_position_lookup.sql` | PR #6 integration migration patch | exact filename match in prior ledger snapshot |
| 81 | `supabase/migrations/20261207204901_atomic_reception_handover_audit.sql` | PR #6 integration migration patch | exact filename match in prior ledger snapshot |
| 82 | `supabase/migrations/20261207210000_phase2_discounts_notifications_commission_reporting.sql` | PR #6 integration migration patch | exact filename match in prior ledger snapshot |
| 83 | `supabase/migrations/20261207220000_fix_commission_attribution_staff_service_lookup.sql` | PR #6 integration migration patch | exact filename match in prior ledger snapshot |
| 84 | `supabase/migrations/20261207220240_receptionist_card_balance_payment_authorization.sql` | PR #6 integration migration patch | exact filename match in prior ledger snapshot |
| 85 | `supabase/migrations/20261207221000_commission_adjustment_no_self_approval.sql` | PR #6 integration migration patch | exact filename match in prior ledger snapshot |
| 86 | `supabase/migrations/20261207222000_snapshot_deposit_waiver_amount.sql` | PR #6 integration migration patch | exact filename match in prior ledger snapshot |
| 87 | `supabase/migrations/20261207223000_classify_broadcasts_as_marketing.sql` | PR #6 integration migration patch | exact filename match in prior ledger snapshot |
| 88 | `supabase/migrations/20261207224000_cap_fixed_commission_at_net_basis.sql` | PR #6 integration migration patch | exact filename match in prior ledger snapshot |
| 89 | `supabase/migrations/20261207225000_exact_split_commission_discount_allocation.sql` | PR #6 integration migration patch | exact filename match in prior ledger snapshot |
| 90 | `supabase/migrations/20261207230000_commission_payout_reconciliation_ledger.sql` | PR #6 integration migration patch | exact filename match in prior ledger snapshot |
| 91 | `supabase/migrations/20261207231000_cash_commission_payout_drawer_entries.sql` | PR #6 integration migration patch | exact filename match in prior ledger snapshot |
| 92 | `supabase/migrations/20261207232000_commission_payout_idempotency.sql` | PR #6 integration migration patch | exact filename match in prior ledger snapshot |
| 93 | `supabase/migrations/20261207233000_commission_payout_target_idempotency.sql` | PR #6 integration migration patch | exact filename match in prior ledger snapshot |
| 94 | `supabase/migrations/20261207234000_atomic_walkin_queue_transitions.sql` | PR #6 integration migration patch | exact filename match in prior ledger snapshot |
| 95 | `supabase/migrations/20261207235000_return_overtime_review_status.sql` | PR #6 integration migration patch | exact filename match in prior ledger snapshot |
| 96 | `supabase/migrations/20261207240000_phase_g_incident_escalation_details.sql` | PR #6 integration migration patch | exact filename match in prior ledger snapshot |
| 97 | `supabase/migrations/20261207241000_atomic_manager_request_audit.sql` | PR #6 integration migration patch | exact filename match in prior ledger snapshot |
| 98 | `supabase/migrations/20261207242000_manager_request_idempotency.sql` | PR #6 integration migration patch | exact filename match in prior ledger snapshot |
| 99 | `supabase/migrations/20261207243000_staff_attendance_correction_requests.sql` | PR #6 integration migration patch | exact filename match in prior ledger snapshot |
| 100 | `supabase/migrations/20261207244500_staff_missed_clock_in_requests.sql` | PR #6 integration migration patch | exact filename match in prior ledger snapshot |
| 101 | `supabase/migrations/20261207250000_workforce_attendance_overtime_integrity.sql` | PR #6 integration migration patch | exact filename match in prior ledger snapshot |
| 102 | `supabase/migrations/20261207260000_user_workspace_preferences.sql` | PR #6 integration migration patch | exact filename match in prior ledger snapshot |
| 103 | `supabase/migrations/20261208000000_phase_a_booking_clockout_availability.sql` | PR #6 integration migration patch | exact filename match in prior ledger snapshot |
| 104 | `supabase/migrations/20261208010000_provision_receptionist_branch_access.sql` | PR #6 integration migration patch | exact filename match in prior ledger snapshot |
| 105 | `supabase/migrations/20261208011000_protect_staff_future_bookings_on_receptionist_conversion.sql` | PR #6 integration migration patch | exact filename match in prior ledger snapshot |
| 106 | `supabase/migrations/20261208012000_sync_receptionist_global_profile_role.sql` | PR #6 integration migration patch | exact filename match in prior ledger snapshot |
| 107 | `supabase/migrations/20261208020000_phase_d_workforce_attendance_roles.sql` | PR #6 integration migration patch | exact filename match in prior ledger snapshot |
| 108 | `supabase/migrations/20261208100000_phase_f_customer_consented_replacements.sql` | PR #6 integration migration patch | exact filename match in prior ledger snapshot |
| 109 | `supabase/migrations/20261208110000_phase_g_verified_family_identity.sql` | PR #6 integration migration patch | exact filename match in prior ledger snapshot |
| 110 | `supabase/migrations/20261208120000_phase_h_branch_access_and_global_suspension.sql` | PR #6 integration migration patch | exact filename match in prior ledger snapshot |
| 111 | `supabase/migrations/20261208130000_phase_i_cash_expense_approval_limits.sql` | PR #6 integration migration patch | exact filename match in prior ledger snapshot |
| 112 | `supabase/migrations/20261208142157_scheduled_shift_auto_clockout_overtime_lifecycle.sql` | PR #6 integration migration patch | exact filename match in prior ledger snapshot |
| 113 | `supabase/migrations/20261208142927_receptionist_overtime_approval_scope.sql` | PR #6 integration migration patch | exact filename match in prior ledger snapshot |
| 114 | `supabase/migrations/20261208192549_receptionist_role_deactivation_preserves_salon_access.sql` | PR #6 integration migration patch | exact filename match in prior ledger snapshot |
| 115 | `supabase/migrations/20261208214621_workforce_early_start_break_policy.sql` | PR #6 integration migration patch | exact filename match in prior ledger snapshot |
| 116 | `supabase/migrations/20261208224600_staff_break_return_readiness_corrections.sql` | PR #6 integration migration patch | exact filename match in prior ledger snapshot |
| 117 | `supabase/migrations/20261208232033_break_return_choices_reviewer_escalation.sql` | PR #6 integration migration patch | exact filename match in prior ledger snapshot |
| 118 | `supabase/migrations/20261208232055_revoke_break_reviewer_trigger_rpc.sql` | PR #6 integration migration patch | exact filename match in prior ledger snapshot |
| 119 | `supabase/migrations/20261209000005_break_extension_manager_approval.sql` | PR #6 integration migration patch | exact filename match in prior ledger snapshot |
| 120 | `supabase/migrations/20261209000518_one_clock_in_per_scheduled_day.sql` | PR #6 integration migration patch | exact filename match in prior ledger snapshot |
| 121 | `supabase/migrations/20261209000605_harden_break_extension_reviewer.sql` | PR #6 integration migration patch | exact filename match in prior ledger snapshot |
| 122 | `supabase/migrations/20261209023626_workforce_multi_role_schedules.sql` | PR #6 integration migration patch | exact filename match in prior ledger snapshot |
| 123 | `supabase/migrations/20261213140829_0008_marketing_consent.sql` | operations branch post-integration addition | Marketing migration A (exact filename suffix not retrieved); recorded in prior migration-ledger snapshot; SQL provenance needs review |
| 124 | `supabase/migrations/20261213140844_0009_soft_bounce_tracking.sql` | operations branch post-integration addition | Marketing migration B (exact filename suffix not retrieved); recorded in prior migration-ledger snapshot; SQL provenance needs review |
| 125 | `supabase/migrations/20261213184243_guest_booking_claim_foundation.sql` | operations branch post-integration addition | Guest-booking claim migration (exact filename suffix not retrieved); recorded in prior migration-ledger snapshot |
| 126 | `supabase/migrations/20261213184324_booking_policy_acceptance_and_consent.sql` | operations branch post-integration addition | Policy-acceptance migration (exact filename suffix not retrieved); recorded in prior migration-ledger snapshot |
| 127 | `supabase/migrations/20261213184410_lilland_salon_policy_drafts_v1.sql` | operations branch post-integration addition | Policy-drafts migration (exact filename suffix not retrieved); recorded in prior migration-ledger snapshot; hard-coded salon/branch seed IDs need validation |
| 128 | `supabase/migrations/20261214120000_guest_booking_compulsory_account_completion.sql` | operations branch post-integration addition | guest_booking_compulsory_account_completion.sql; not recorded in prior migration-ledger snapshot; pending |
| 129 | `supabase/migrations/20261214121000_resend_webhook_idempotency.sql` | PR #9 / Phase 3 | not recorded in prior ledger snapshot; pending acceptance tests |
| 130 | `supabase/migrations/20261214121500_process_resend_webhooks_atomically.sql` | PR #9 / Phase 3 | not recorded in prior ledger snapshot; pending acceptance tests |
| 131 | `supabase/migrations/20261214122000_email_first_delivery_pipeline.sql` | PR #9 / Phase 3 | not recorded in prior ledger snapshot; pending acceptance tests |
| 132 | `supabase/migrations/20261214133000_appointment_transactional_email_reliability.sql` | PR #9 / Phase 3 | not recorded in prior ledger snapshot; pending acceptance tests |

## Ledger exceptions and sequencing notes

**Refresh on 2026-12-14:** the connected Supabase migration ledger was read again. Project `tqcrorcnawcdlvscztfr` still reports 113 migration records, including all five `20261213...` entries listed below; project `btbifhstsaqcyvwpdozg` reports zero migration records. The user confirms the databases have been tested and are working. This manifest does not initiate further database tests or imply either project is production; no project role was inferred.

1. **Historical baseline:** versions `0001`–`0014` are present in source history but absent from the prior live migration-ledger snapshot. Versions `0008`–`0014` have known names in this manifest. The initial seven suffixes still require a complete tree listing. These 14 must not be replayed into an established database without catalog-level proof that their effects are absent.
2. **Reception handover:** source file `20261207200713_reception_shift_handover_log.sql` corresponds to the ledger label `add_reception_shift_handover_log`. Treat this as a source-name/ledger-name mismatch, not as an unapplied migration. Preserve both evidence records.
3. **Guest account completion:** `20261214120000_guest_booking_compulsory_account_completion.sql` is present in the operations branch but was not recorded in the prior ledger snapshot. It is pending validation, not approved for a live database.
4. **Phase 3:** the four `20261214...` migrations are additional to the operations baseline and absent from the prior ledger snapshot. Keep them gated behind the four booking-email/notification acceptance tests.
5. **No-op marker and DDL:** `0030_operations_workforce_engagement.sql` is a no-op marker; `0031_operations_workforce_engagement.sql` contains the substantive DDL. Keep both entries and their distinct meanings; do not collapse or rename them.
6. **Reconstructed marketing and policy SQL:** the two `202612131408...` marketing migrations and the `20261213184410...` policy-drafts migration are described in source comments as reconstructed from inspected live schema / seeded fixed IDs. Preserve the current files, but require provenance and tenant/branch seed validation against the intended target before deployment.
7. **PR #8 collisions:** PR #8 introduces `0008_marketing_consent.sql` and `0009_soft_bounce_tracking.sql`, which collide by migration version/path with the operations line's `0008_tenant_foundation.sql` and `0009_distributed_rate_limits.sql`. Do not merge PR #8 migrations as-is. Port only required marketing behavior into a newly sequenced migration and the newer notification pipeline.

## Safe migration order proposal (not executed)

1. Freeze and hash the exact source migration paths at the selected baseline commit.
2. Build a disposable database from the project’s intended initial state and a separate disposable upgrade fixture matching the inspected schema.
3. Reconcile the 14 historical baseline files, handover ledger alias, reconstructed marketing/policy SQL, and the guest-account migration before executing anything.
4. Apply only the approved delta, in filename order, to disposable databases; capture before/after catalogs and verify functions, signatures, grants, RLS flags, policies, triggers, constraints, indexes, and sequence privileges.
5. Validate rollback/recovery assumptions and repeat on a second clean disposable fixture.
6. Present a separate production change proposal only after the owner confirms which Supabase project is production and approves the exact SQL delta.

## Boundaries

- No Supabase SQL was executed by this audit.
- No active Supabase project was mutated.
- No existing branch or PR was changed.
- This document and its companion SQL review are audit artifacts only.
