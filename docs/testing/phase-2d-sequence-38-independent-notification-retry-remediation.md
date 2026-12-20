# Phase 2D Sequence 38 — independent notification retry authorization remediation

**Branch:** `feature/independent-marketplace-booking`  
**Starting revision:** `9a67340639ee6efee396cf513b48908b10d4916a`

## Finding addressed

Sequence 36 identified that the retry endpoint allowed any salon administrator to request an independent-provider delivery retry. The independent job was selected and updated by job ID without checking authority over its `provider_account_id`, and the audit record was incorrectly attached to the caller's salon.

## Implementation

Updated `app/api/v1/notifications/retry/route.ts`:

- Independent retries use a request-bound Supabase server client and verified `auth.getClaims()` identity; provider-only users no longer depend on the salon `getSession()` context.
- The actor's profile must exist and must not be suspended or deleted.
- The route calls the new `public.retry_independent_notification_delivery_job(uuid,uuid)` RPC with the verified actor ID. The RPC is the atomic authorization/write boundary: it locks the job, verifies an active non-suspended profile, locks and checks an active `owner` or `admin` membership on the exact job `provider_account_id`, validates `failed`/`suppressed` state, requeues, and writes `provider_account_events` in one transaction.
- The RPC has an empty search path, is `SECURITY DEFINER`, revokes execution from `PUBLIC`, `anon` and `authenticated`, and grants execution only to `service_role`. The server route invokes it only after verified claims; the service-role credential remains server-only.
- Salon and guest retry paths remain on the existing salon session/role checks and salon-scoped row filters.
- Existing salon and guest retry paths remain behind the existing salon administrator session and salon-scoped row filters.

Updated `tests/independent-notification-delivery-operations.test.ts` to assert verified claims, active profile checks, exact provider membership scope, provider-scoped update/audit, and continued salon/guest scoping.

## Verification and limits

- Applied live migration `independent_notification_retry_authorization_v1` and committed the matching migration file `20261220114000_independent_notification_retry_authorization_v1.sql`.
- Live DB verification confirms the RPC is `SECURITY DEFINER`, has `search_path=''`, denies `anon` and `authenticated` EXECUTE, and grants EXECUTE to `service_role` only.
- No real job was requeued and no SMS, email or WhatsApp message was sent.
- Source-contract regression tests were added for verified claims, the atomic RPC call, database membership predicates, service-role-only execution, and unchanged salon/guest scoping. Authenticated provider-owner / cross-provider denial E2E tests remain unexecuted because dedicated isolated identities are unavailable.
- CI is running for the final commit; sequence completion remains conditional on the result.
- No branch creation, merge, deployment, cron activation or provider activation occurred.

**Result:** P1 authorization gap addressed in the route and atomic database writer. CI run #3438 passed its configured checks, including unit tests, production build and anonymous/mock browser acceptance. Authenticated provider-owner / cross-provider E2E acceptance remains outstanding.
