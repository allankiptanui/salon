# Phase 2D Sequence 41 — QR check-in concurrency and balance-payment branch authorization

**Branch:** `feature/independent-marketplace-booking`  
**Supabase project:** Lilland Salon (`tqcrorcnawcdlvscztfr`)

## Findings addressed

Sequence 31 identified two remaining targeted writer issues:

1. Concurrent identical public QR check-ins could race through the initial idempotency lookup. The unique index prevented duplicate queue entries, but a losing request could surface a unique-violation response instead of returning the existing check-in.
2. `record_salon_balance_payment` relied on its route caller to verify manager/receptionist branch assignment; the service-role-only RPC itself checked salon membership but not branch scope.

## Live database migration

Applied `qr_checkin_and_balance_payment_boundary_v1` to the existing Lilland Salon Supabase project.

### QR check-in

- After resolving and validating the active QR token, the function acquires a transaction-scoped advisory lock keyed by the resolved branch and idempotency key.
- The existing request-fingerprint lookup now executes after the lock. An identical retry returns the original queue entry; changed payloads continue to raise `idempotency_key_conflict`.
- The existing unique constraint on `(branch_id,idempotency_key)`, queue-number unique constraint, and atomic queue-counter upsert remain unchanged.
- The function now uses an empty `search_path`.

### Balance payment

- The function still validates an active salon owner/admin/manager/receptionist membership and locks the appointment row.
- Owners/admins retain salon-wide authority.
- Managers/receptionists must now hold an active `salon_branch_assignments` row for the appointment's actual branch. The assignment row is locked `FOR SHARE` through the payment transaction.
- Missing assignment raises `branch_forbidden`.
- The existing route-level `session.branchIds` check remains in place as defense in depth; the route now maps the database branch denial to HTTP 403.
- The function now uses an empty `search_path`.

Both RPCs remain `SECURITY DEFINER`, deny EXECUTE to `anon` and `authenticated`, and retain `service_role` EXECUTE only.

## Live verification

- Catalog verification confirms both functions have empty `search_path`, remain SECURITY DEFINER, deny anon/authenticated execution, and allow service-role execution only.
- SQL smoke checks invoked both functions with invalid arguments and confirmed expected early authorization/validation rejection.
- No queue entries, queue counters, payment rows, appointments, or notifications were written by these checks.
- Existing QR/queue and payment uniqueness constraints were not changed.

## Tests and documentation

- Added `tests/checkin-balance-boundaries.test.ts` to verify lock-before-replay ordering, fingerprint comparison, queue counter order, branch-assignment locking, route defense in depth and empty search paths.
- Updated the Sequence 31 report to mark all four of its targeted findings addressed across Sequences 38–41.

## Acceptance limits

- CI run #3458 passed dependency audit, type checking, lint, unit tests, production build and anonymous/mock browser acceptance.
- No authenticated concurrent QR replay or non-assigned manager payment test was run against production data because isolated test identities are unavailable.
- No real balance payment or QR check-in was created.
- No production deployment, merge, cron activation, external message dispatch, M-Pesa activation or subscription enforcement occurred.

**Result:** Both Sequence 31 writer-boundary issues are remediated in the database. Final CI and authenticated acceptance remain outstanding.
