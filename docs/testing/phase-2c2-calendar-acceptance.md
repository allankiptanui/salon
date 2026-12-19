# Phase 2C-2 — Independent provider calendar acceptance

**Branch:** `feature/independent-marketplace-booking`  
**Scope:** Read-only weekly calendar integrated with the existing independent-provider workspace.

## Implementation

- Added `/provider/calendar` and exposed it through the shared provider navigation.
- The page requires an authenticated user and resolves only active independent-provider memberships.
- A requested account ID is accepted only when it belongs to the signed-in user's active memberships. Users with multiple eligible accounts must choose one explicitly.
- Reuses the existing `get_independent_provider_schedule_summary` RPC for complete per-day totals and status counts.
- Reuses the existing `get_independent_provider_bookings` RPC for individual appointment cards; the display is bounded to 100 appointments per week.
- Week boundaries and appointment grouping/display use the professional's configured timezone, with Africa/Nairobi as the existing fallback.
- Each day also displays the existing weekly availability rules, date-specific closure/custom-hours exceptions, and overlapping pending/approved time-off records. These are read-only overlays; edits remain in provider settings.
- Previous-week, next-week and today navigation preserve the selected provider account.
- The calendar is read-only. Appointment actions remain in the existing booking inbox; availability changes remain in the existing provider settings page.

## Live database verification

Read-only inspection of the existing Lilland Salon Supabase project confirmed:

- Both public RPC wrappers already exist with the expected signatures.
- The schedule-summary wrapper is SECURITY INVOKER with an empty search path.
- Anonymous execution is denied; authenticated execution is granted.
- The private schedule-summary implementation requires an active authenticated profile, validates active independent provider-account access, validates the requested date range and timezone, and scopes optional professional profile filters to the selected account.
- The existing booking-read RPC independently checks active profile and provider-account access, validates the independent account, and bounds the requested page size.
- No migration, table, RPC, policy, grant, or live database write was required for this sequence.

## Automated checks

- `tests/independent-provider-calendar.test.ts` checks authentication, membership/account scoping, use of the existing summary and booking RPCs, timezone-aware week boundaries, read-only behavior and navigation.
- CI is required to pass on the final sequence commit before the sequence is marked automated-acceptance complete.

## Acceptance limitations

- The live database currently has no eligible published independent professionals/services, and no dedicated authenticated test identities or isolated test database are available.
- Therefore a positive authenticated calendar with real appointments, multi-account selection, and cross-account denial cannot be exercised end to end in this environment.
- The booking list is capped at 100 rows per week. The daily summary remains authoritative and complete; the UI indicates when the list reaches its cap.

## Change controls

No branch was created. No merge, production/preview deployment, migration, live database write, or change to the existing booking lifecycle was performed.
