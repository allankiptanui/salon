# Phase 2D — Sequence 24: handler-to-writer cross-reference

**Branch:** `feature/independent-marketplace-booking`  
**Manifest:** `docs/testing/phase-2d-salon-enforcement-boundaries.v1.json`  
**Scope:** targeted route source inspection and live RPC signature/grant cross-check.

## Verified route subset

Inspected 16 route handlers covering appointment creation/status, cash and balance collection, refunds and payment reconciliation, cash drawer operations, workforce actions, service create/update/delete, commission adjustment/payout, customer rewards, customer tips, M-Pesa callback processing, notification dispatch and retry.

The manifest now records for each inspected handler:
- exported HTTP methods;
- observed guard/session/role/branch controls;
- RPC names and direct table targets/operations;
- stable capability key;
- protected-obligation and concurrency notes.

Important concrete findings:
- Appointment POST uses `guard('appointment:book')`, validates service/branch/customer context, and delegates booking to `book_appointment_for_salon_with_age`.
- Appointment status PATCH does not use the generic `guard()`; it uses session/rate limiting and delegates actor authorization/legal transitions to database RPCs.
- Service creation is a direct service-role INSERT into `salon_services`; any future service-count limit must cover this and all alternate writers atomically.
- Workforce is an action-dispatch endpoint with many attendance, break, overtime, time-off, correction and commission operations. These are protected obligations, not subscription gates.
- Customer tips use a direct `appointment_tips` INSERT after verifying the customer's own completed appointment.
- M-Pesa callbacks use a constant-time callback-token check and invoke callback/inbox/replay RPCs; callback integrity is never subscription-gated.
- Notification dispatch/retry update delivery job state and must remain available for transactional delivery and recovery.

## Live Supabase signature cross-check

Queried live `pg_proc` for 16 named RPCs. All 16 were SECURITY DEFINER and denied EXECUTE to `anon` and `authenticated`. The checked set includes booking/status, cash/balance/refund, workforce clocking (both overloads), commission adjustment/payout, reward redemption, M-Pesa callback/inbox/replay and notification claim functions.

Confirmed exact live signatures for the M-Pesa callback trio and notification claim functions; confirmed two overloads of `record_workforce_time_for_salon`.

Several inspected functions report `search_path=public`. This is a hardening review item, not proof of an exploitable defect. No bulk function changes were made. Each function body, schema qualification, caller and trigger dependency must be reviewed before any change.

## Validation status

This is a **verified subset**, not a complete 97-handler manifest. The recursive API tree contains 97 `route.ts` handlers. The remaining 81 handlers still need extraction and classification; exact dynamic table operations, overloaded RPCs, trigger/worker ownership and Storage writers also require reconciliation. No uninspected handler is assumed covered.

The JSON was fetched back from the branch and parsed after update. It retains all feature keys as `unclassified`, compatibility mode, and `enforcement_enabled=false`.

## Safety

No live database objects, grants, policies, functions, triggers, provider data, plans, prices, invoices or payments changed. No feature classification, subscription enforcement, cron activation, notification send, M-Pesa activation, deployment or merge occurred. No authenticated AAL2 owner or non-owner direct-RPC acceptance is claimed. Documentation-only work; CI was not run.
