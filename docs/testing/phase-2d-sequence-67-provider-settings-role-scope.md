# Phase 2D Sequence 67 — independent provider settings authority boundary

**Branch:** `feature/independent-marketplace-booking`  
**Supabase project:** Lilland Salon (`tqcrorcnawcdlvscztfr`)

## Finding

The shared helper `private.can_manage_independent_provider_settings(uuid)` granted provider-wide settings access either to owner/admin/manager memberships or to any active user who owned a professional profile within the provider account. It was used by six location, service-area and service-delivery RPCs and by the location-settings read RPC.

The fallback meant a provider-account member with the `assistant` role who owned a professional profile could potentially read private provider locations and modify account-wide locations, mobile coverage and delivery modes. Those are provider-account-wide controls, not personal availability controls.

Live membership constraints allow `owner`, `admin`, `manager` and `assistant`. The current four independent accounts have four active owner memberships and zero professional profiles, so no live profile was affected. The role boundary was still unsafe for future multi-person provider accounts.

## Remediation applied

Applied migration `independent_provider_settings_manager_scope_v1` (version `20261220125725`).

- Replaced the fallback with a direct call to `private.provider_account_can_manage_professionals(provider_account_id)`.
- This requires an active, non-suspended/non-deleted provider-account member with role owner/admin/manager and an active independent provider account.
- Preserved SECURITY DEFINER, empty search path and authenticated EXECUTE on the authorization helper.
- Updated `/provider/settings` to load shared settings only for owner/admin/manager.
- Shared locations, mobile service areas and service delivery controls are hidden from assistants.
- Personal weekly availability, date exceptions and time-off controls remain available through their existing profile-scoped RLS paths.

## Verification

- Migration history confirms version `20261220125725`.
- Live function definition now delegates only to the owner/admin/manager membership predicate.
- Existing helper grants and security-definer/search-path settings are preserved.
- No independent provider currently has professional-profile rows; four active independent accounts each have an owner membership.
- Added source-contract tests for helper authority, page loading and component visibility.
- CI runs #3666–#3670 passed dependency audit, type check, lint, unit tests, production build and anonymous/mock browser acceptance. Initial run #3665 failed before the component prop update and was superseded by the passing runs.

## Acceptance limits

- No assistant/provider fixture exists to run authenticated role tests.
- Cross-provider settings denial and profile-level availability access for assistant roles require isolated identities.
- No location, service-area, delivery-mode, profile or appointment rows were changed.

**Result:** Provider-wide location and delivery settings are now restricted to owner/admin/manager; personal availability remains separate.
