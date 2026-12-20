# Phase 2D Sequence 39 — commission adjustment and payout idempotency

**Branch:** `feature/independent-marketplace-booking`  
**Scope:** Harden the two commission RPCs identified in Sequence 34. Preserve earned compensation, salon/branch authorization, cash drawer accounting, audit and notifications.

## Database changes applied to Lilland Salon Supabase

Applied the two recorded migrations:

- `20261220113212_commission_idempotency_conflict_hardening_v1`
- `20261220113222_commission_idempotency_coalesce_expression_fix_v1`

### Adjustment RPC

`record_staff_commission_adjustment_for_salon` now:

- Serializes same-salon idempotency keys with a transaction advisory lock.
- Checks the existing adjustment's ledger ID, amount, type and trimmed reason before replay.
- Returns the existing ID only for an equivalent request.
- Raises `idempotency_key_conflict` for a changed payload.
- Preserves manager branch checks, ledger row lock, reversal ceiling, insert and audit write.

### Payout RPC

`record_staff_commission_payout_for_salon` now:

- Serializes same-salon idempotency keys with a transaction advisory lock.
- Compares target ledger/adjustment, method and trimmed reference for same-key replay.
- Raises `payout_idempotency_conflict` if a key is reused with different payout details.
- Locks the source ledger/adjustment before checking existing target payout.
- Scopes target lookup to the salon and raises `payout_already_recorded` when the source already has a payout under a different key.
- Preserves cash drawer entry, source status update, audit and notification in the same transaction.

Both functions now use an empty `search_path`, retain `SECURITY DEFINER`, and have execution revoked from `PUBLIC`, `anon` and `authenticated`, with `service_role` execution retained.

## Application and tests

- Updated the commission-adjustment route to map changed adjustment/payout payloads and already-paid targets to HTTP 409.
- Updated the workforce commission-payout route to map already-paid targets to HTTP 409.
- Added `tests/commission-idempotency.test.ts` covering adjustment replay equality, payout replay equality, changed-payload conflicts, salon-scoped target checks, row locks, service-role-only execution and financial side-effect preservation.
- Updated the Sequence 34 audit report with remediation status.

## Live verification

Live Supabase catalog verification confirms both RPCs remain SECURITY DEFINER, use an empty search path, deny EXECUTE to `anon` and `authenticated`, and allow EXECUTE to `service_role` only.

No existing commission, payout, cash drawer, notification or audit rows were changed by this migration. No test payout or adjustment was created. No customer/provider messaging was sent.

## Acceptance limits

- Source-contract tests are committed; CI is pending.
- Authenticated same-key replay, changed-payload conflict and concurrent payout tests were not executed against live financial rows because dedicated isolated test identities/data are unavailable.
- No commission entitlement gating, pricing, subscription enforcement, M-Pesa activation, deployment or merge occurred.

**Result:** Sequence 39 implementation and live RPC privilege verification complete; CI run #3449 passed dependency audit, type checking, lint, unit tests, production build and anonymous/mock browser acceptance. Authenticated same-key replay and concurrent payout tests remain outstanding.
