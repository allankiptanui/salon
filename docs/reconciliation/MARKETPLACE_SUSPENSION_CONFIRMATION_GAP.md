# Marketplace provider-suspension confirmation gap

**Status:** Confirmed static-review finding; runtime/database acceptance not yet executed  
**Source branch:** `security/platform-capability-remediation`  
**Reviewed migrations:**
- `20261223107000_marketplace_global_suspension_booking_guard_v1.sql`
- `20261223108000_marketplace_global_suspension_provider_guard_v1.sql`
- `20261223106000_platform_global_suspension_v1.sql`

## Finding

The forward migrations close several global-suspension visibility paths, but the booking-confirmation RPCs do not consistently re-check the provider owner's global account state.

In `20261223107000_marketplace_global_suspension_booking_guard_v1.sql`, both `private.confirm_independent_booking` and `private.confirm_independent_booking_v2` validate that the **customer** profile is not suspended or deleted. They also check that the professional profile remains published and the provider account remains active. They do not join `professional_profiles.user_id` to `public.profiles` and reject a provider owner whose `suspended_at` is set or whose `deleted_at` is set.

The later `20261223108000_marketplace_global_suspension_provider_guard_v1.sql` adds the owner-profile check to public profile discovery, available-service filtering, slot previews, and the shared slot-computation function. It does not replace either booking-confirmation RPC. A slot hold created before suspension can therefore reach a confirmation path that checks the customer and provider-account status but not the provider owner's current global suspension/deletion state.

The global suspension migration intentionally preserves provider records and memberships, so relying only on `provider_accounts.status = 'active'` is insufficient to enforce the global account block.

## Impact

A suspended or deleted independent professional may be hidden from normal discovery and new slot previews while a previously created hold remains confirmable through the direct booking-confirmation RPC. This is a database authorization boundary gap, not merely a UI inconsistency.

## Required correction before Marketplace release

1. Add an authoritative provider-owner check to **both** confirmation RPC versions: join `professional_profiles.user_id` to `public.profiles.id` and require `suspended_at IS NULL` and `deleted_at IS NULL`.
2. Keep the existing customer active-account check, hold ownership/expiry checks, provider-account type/status checks, service publication checks, availability exclusion, and idempotency behavior.
3. Ensure any other public or internal wrapper that can create/confirm an independent appointment reaches the guarded implementation; do not leave an older overload callable as a bypass.
4. Add database acceptance cases for:
   - active provider + active customer + valid hold → confirmation succeeds;
   - suspended provider after hold creation → confirmation is denied;
   - deleted provider after hold creation → confirmation is denied;
   - suspended/deleted customer → confirmation is denied;
   - retry of an already claimed hold preserves intended idempotent behavior without creating a second appointment.
5. Verify function execute grants and all callers after replacement.

## Evidence reviewed

- `20261223107000_marketplace_global_suspension_booking_guard_v1.sql`: customer profile check and provider eligibility in both `confirm_independent_booking` and `confirm_independent_booking_v2`; no provider-owner profile join is present in the confirmation eligibility queries.
- `20261223108000_marketplace_global_suspension_provider_guard_v1.sql`: owner profile is joined with both suspension/deletion predicates in `get_independent_professional_public_profile`, `filter_independent_marketplace_available_services`, `preview_independent_marketplace_service_slots`, and `compute_independent_booking_slots_core`.
- `20261223106000_platform_global_suspension_v1.sql`: suspension updates the global profile state and audit event; it does not deactivate provider accounts or erase provider memberships.

## Existing acceptance-test inconsistency

The source branch already contains `supabase/tests/marketplace_global_suspension_provider_acceptance.sql`. Its structural assertion for `private.confirm_independent_booking_v2` requires both `owner_profile.suspended_at IS NULL` and `owner_profile.deleted_at IS NULL`. Those predicates are absent from the v2 definition in the reviewed migration. Therefore this assertion is expected to fail against the reviewed migration state. The same test does not assert the legacy `private.confirm_independent_booking` overload, and the separate booking acceptance script only checks the customer guard. Update the test to cover both confirmation overloads and run it against the ordered migration set after the forward correction.

## Integration disposition

**Do not treat the Marketplace suspension work as complete yet.** Keep the positive discovery/slot guards, but add a forward-only confirmation correction and the database acceptance tests before integrating the Marketplace booking security slice. No live migration has been applied.



## Follow-up resolution (2026-12-27)

The reviewed forward migration `20261223108000_marketplace_global_suspension_provider_guard_v1.sql` does replace both `private.confirm_independent_booking(uuid,text,uuid)` and `private.confirm_independent_booking_v2(...)`. Both definitions join the professional owner profile and require `suspended_at IS NULL` and `deleted_at IS NULL`. The earlier finding that these confirmation RPCs lacked provider-owner checks is therefore superseded by the restored migration source.

The new structural acceptance script `supabase/tests/marketplace_booking_policy_window_acceptance.sql` asserts both confirmation definitions retain those predicates. It is not executed evidence. Authenticated behavioral tests for active/suspended/deleted providers, existing holds, customer state and idempotent retries remain outstanding.
