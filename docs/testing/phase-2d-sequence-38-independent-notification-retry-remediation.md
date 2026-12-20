# Phase 2D Sequence 38 — independent notification retry authorization remediation

**Branch:** `feature/independent-marketplace-booking`  
**Starting revision:** `9a67340639ee6efee396cf513b48908b10d4916a`

## Finding addressed

Sequence 36 identified that the retry endpoint allowed any salon administrator to request an independent-provider delivery retry. The independent job was selected and updated by job ID without checking authority over its `provider_account_id`, and the audit record was incorrectly attached to the caller's salon.

## Implementation

Updated `app/api/v1/notifications/retry/route.ts`:

- Independent retries use a request-bound Supabase server client and verified `auth.getClaims()` identity; provider-only users no longer depend on the salon `getSession()` context.
- The actor's profile must exist and must not be suspended or deleted.
- The actor must hold an active `owner` or `admin` row in `provider_account_memberships` for the exact `provider_account_id` on the job.
- The status update is constrained by job ID, provider account ID and eligible terminal states (`failed`, `suppressed`), with concurrent-update detection.
- Audit is written to `provider_account_events` against the verified provider account, not the caller's salon.
- Existing salon and guest retry paths remain behind the existing salon administrator session and salon-scoped row filters.

Updated `tests/independent-notification-delivery-operations.test.ts` to assert verified claims, active profile checks, exact provider membership scope, provider-scoped update/audit, and continued salon/guest scoping.

## Verification and limits

- Live Supabase schema was inspected read-only: `provider_account_memberships` includes `provider_account_id`, `user_id`, `role`, and `active`; `provider_account_events` supports actor, provider scope, event type and JSON event data.
- Existing live membership rows use the `owner` role; the authorization permits `owner` and `admin` to support delegated provider administrators.
- No database migration or data change was required.
- No real job was requeued and no SMS, email or WhatsApp message was sent.
- Source-contract regression tests were added. Authenticated provider-owner / cross-provider denial E2E tests remain unexecuted because dedicated isolated identities are unavailable.
- CI status must be checked for the final commit before claiming the sequence passed.
- No branch creation, merge, deployment, cron activation or provider activation occurred.

**Result:** P1 authorization gap addressed in application code; pending CI and authenticated acceptance evidence.
