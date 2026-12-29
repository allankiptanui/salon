# Inventory RPC mutation port — phase 1 — 29 December 2026

## Scope implemented

This phase connects the inventory application to the existing canonical transactional RPCs for:

1. Supplier goods receipt: `inventory_receive_delivery_v1`.
2. Stock adjustment request: `inventory_request_adjustment_v1`.
3. Adjustment approval/rejection: `inventory_review_adjustment_v1`.
4. Exactly-once posting of an approved adjustment: `inventory_post_approved_adjustment_v1`.

The inventory page now exposes capability-aware receipt and adjustment workflows. The request form submits a request only; it does not change balances. Approval and posting are separate actions. The database remains authoritative for tenant, branch, role, self-approval, owner-controlled approval limits, stock sufficiency, batch rules, idempotency and audit events.

## Security and data flow

- Mutations use the cookie-authenticated Supabase server client and call only the public `SECURITY INVOKER` RPC wrappers.
- The API derives `salon_id` and actor identity from the verified session. It never accepts a browser-supplied actor or tenant ID.
- Branch-scoped actions must use a branch already present in the verified session's branch assignments.
- The API performs a capability pre-check for goods receipt and adjustment requests; each database RPC independently repeats authorization and is the final authority.
- Approval and posting RPCs resolve the movement's branch inside the database. They reject unauthorized actors and self-approval.
- Receipt and adjustment request operations use stable actor-scoped idempotency keys. A retry of the same payload reuses its key; a changed payload gets a new key.
- The API bounds request bodies, rate limits calls, validates payloads, and returns sanitized database errors.
- The application does not insert/update/delete inventory tables directly and does not use the service-role client for mutation calls.

## Existing database contract verified read-only

The live catalog exposes the required four public RPC wrappers. Each wrapper is SECURITY INVOKER, with EXECUTE granted to `authenticated` and revoked from `anon` and `service_role`. Their private implementations are SECURITY DEFINER with a pinned empty search path and internal authorization checks.

The current policy baseline allows receipt to owner/admin/manager/receptionist; adjustment requests to owner/admin/manager/receptionist/staff; adjustment review to owner/admin/manager, subject to owner-controlled delegation limits. The existing policy currently requires owner approval and sets manager approval limit to zero, so the UI asks the database whether a manager can review each pending request and disables approval where the current policy does not permit it.

## Live data readiness finding

A read-only count of the existing `lilland-salon` database found zero active inventory products, variants, locations and custody accounts at the time of inspection. Consequently the new UI correctly shows that receipt and adjustment entry are not ready until those catalogue and operational records exist. No sample data was inserted.

The current canonical RPC catalogue does not expose catalogue/location/custody provisioning RPCs. This phase intentionally does not add direct table writes as a workaround. A separate catalogue and location provisioning gate is required before the operational forms can be exercised with real records.

## Verification and release boundaries

- Unit tests cover strict payload validation, numeric precision, RPC mapping, rejection reasons and sanitized error classification.
- A disposable PostgreSQL acceptance test verifies wrapper security mode, ACLs, pinned search paths and continued revocation of direct inventory table writes.
- No live inventory operation was executed.
- No migration was applied to the live database.
- No production deployment was performed.
- Authenticated browser acceptance remains outstanding.
