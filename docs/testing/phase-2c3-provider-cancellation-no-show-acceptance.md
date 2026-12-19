# Phase 2C-3 — Provider cancellation and no-show workflows

**Branch:** `feature/independent-marketplace-booking`  
**Scope:** Provider-side decline/cancellation and no-show actions in the existing independent-provider booking inbox.

## Implementation

- Added a reason-capture panel for provider declines, cancellations and no-show records.
- Decline continues to use the existing `respond_independent_booking` RPC and records the decline reason in the booking event history.
- Provider cancellation uses the existing `advance_independent_booking` RPC with `p_next_status='cancelled'`.
- No-show uses the same existing transition RPC with `p_next_status='no_show'`.
- Reason text is trimmed, required by the UI to contain at least five characters, and capped at 500 characters.
- The UI updates the local booking status only after the database RPC succeeds.
- Existing booking detail/history is invalidated after a successful transition so the next detail fetch reflects the new event history.
- Read-only provider memberships do not receive mutation controls. The database remains authoritative for provider-account membership and role authorization.

## Existing database guards verified

Read-only inspection of the live Lilland Salon Supabase project confirmed the existing transition function:

- Locks the appointment row with `FOR UPDATE`.
- Requires an active, non-suspended, non-deleted authenticated profile.
- Requires an active independent provider account and `private.provider_account_can_manage_professionals(...)`.
- Allows provider cancellation only from `pending` or `confirmed`, and requires a reason of at least five characters.
- Allows no-show only from `confirmed` and only after the scheduled appointment end time.
- Writes the status change and `independent_appointment_events` record in the same transaction.
- Rejects invalid transitions and reasons longer than 500 characters.
- Public RPC wrappers deny anonymous execution and permit authenticated execution.

No migration or database write was needed. The existing database transition function remains the source of truth; client-side controls do not bypass it.

## Automated checks

Updated `tests/independent-provider-workspace.test.ts` to cover:
- Reason capture for decline, provider cancellation and no-show.
- Five-character minimum and 500-character maximum.
- Use of the existing guarded transition RPC.
- Existing database cancellation and no-show timing constraints.
- Clear feedback when a no-show is attempted before the scheduled end time.

CI must pass on the final sequence commit before automated acceptance is marked complete.

## Acceptance limitations

- No dedicated authenticated provider test identities or isolated test database are currently available.
- The live database has no suitable populated independent-provider appointment fixtures, so successful provider cancellation and no-show cannot be demonstrated against real test appointments.
- End-to-end acceptance must verify pending decline, confirmed cancellation, early no-show rejection, post-end no-show success, duplicate requests, event history, and denial for read-only or cross-account users.

## Change controls

No new branch was created. No merge, production/preview deployment, migration, live database write, or change to the existing booking transition rules was performed.
