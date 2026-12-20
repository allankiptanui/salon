# Phase 2D Sequence 44 — admin access, branch assignment and financial recovery review

**Branch:** `feature/independent-marketplace-booking`  
**Supabase project:** Lilland Salon (`tqcrorcnawcdlvscztfr`)

## Scope reviewed

Reviewed live definitions and API callers for:

- `set_salon_member_active`
- `set_salon_member_role`
- `provision_receptionist_access`
- `set_primary_branch_for_salon`
- `rotate_branch_checkin_qr`
- `record_salon_payment_refund`
- `replay_pending_mpesa_callback`
- `broadcast_notification_for_salon`
- both overloads of `submit_manager_request_for_salon`

## Finding — last active branch assignment race

The two admin branch-assignment endpoints performed a read/count followed by a separate service-role write. The route rejected deactivation when the user had only one active branch, but two concurrent requests could both observe multiple assignments and then deactivate different assignments, leaving the target manager/receptionist without an active branch.

### Remediation applied

Applied `atomic_salon_branch_assignment_change_v1` and routed both `/api/v1/admin/branch-access` and `/api/v1/admin/branch-assignments` through the new RPC `set_salon_branch_assignment_for_salon`.

The RPC:

- Requires active salon owner/admin authority and rejects self-change.
- Locks the target active manager/receptionist membership `FOR UPDATE`.
- Locks the target branch `FOR SHARE` and verifies it remains active.
- Locks all active branch-assignment rows for that user `FOR UPDATE`.
- Checks the active assignment count while those locks are held.
- Rejects removal of the final active assignment with `last_branch_access`.
- Performs the assignment upsert/update and audit insert in one transaction.
- Returns the existing assignment ID without writing another audit event when the requested state is already present.

The RPC is SECURITY DEFINER with an empty `search_path`; execution is revoked from `PUBLIC`, `anon` and `authenticated`, and granted to `service_role` only. Both routes retain their session, role, branch and input checks as defense in depth.

Added `tests/atomic-branch-assignment.test.ts` for row-lock ordering, final-assignment rejection, transactional audit and both route callsites.

## Other reviewed controls

- Member activation/deactivation and role changes require salon owner/admin authority, prevent self-change, preserve at least one active owner/admin, and protect future staff appointments before deactivation.
- Receptionist provisioning validates target identity, prevents owner/admin role replacement, validates branch IDs, and updates membership, staff profile, branch assignments and audit transactionally.
- Primary branch changes lock the active target branch and update the primary flag within one transaction.
- QR rotation validates actor role and branch assignment, locks the branch row, rotates the active credential and records audit. The route encrypts the token at rest and returns the raw credential only to the authorized operator.
- Non-cash refunds lock the payment, validate successful payment state and manager branch/refund limits, and recompute appointment payment state. Already-refunded payments return without issuing a second refund. Cash refunds remain on the drawer workflow.
- Pending M-Pesa callback replay locks the inbox row and is service-role-only. Callback route validates a high-entropy secret with a timing-safe comparison before invoking processing/inbox/replay RPCs.
- Salon broadcast notification RPC requires owner/admin membership and constrains audience/message shape; downstream delivery claims continue to enforce channel consent/opt-out.
- Manager request creation uses the idempotency-key overload from the API route. It locks the idempotency record, compares the full request payload and returns the original request for exact replay; changed payload raises `idempotency_key_reused`. The legacy overload remains service-role-only and is not used by the current route.

## Live verification

- New branch-assignment RPC is SECURITY DEFINER with empty `search_path`.
- Live privileges: anon EXECUTE false, authenticated EXECUTE false, service_role EXECUTE true.
- SQL smoke check confirmed the RPC compiles and rejects invalid input.
- Existing branch assignment counts remained 3 total / 2 active during read-only verification; no assignment was changed by the smoke check.
- No payment, refund, QR credential, manager request, notification or provider callback was created or changed.

## Acceptance limits

- CI run #3479 passed dependency audit, type check, lint, unit tests, production build and anonymous/mock browser acceptance.
- Authenticated concurrent branch deactivation and last-assignment rejection tests remain outstanding because isolated test identities are unavailable.
- No external message, M-Pesa payment, refund, deployment, merge or cron activation occurred.
- Subscription enforcement remains disabled and the overall readiness gate remains blocked.

**Result:** The last-active-branch check is now atomic across both admin branch-assignment interfaces. Other reviewed membership, refund, QR and callback writers retained their existing role/scope and transaction controls. CI passed.
