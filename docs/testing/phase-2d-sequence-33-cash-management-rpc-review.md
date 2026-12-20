# Phase 2D Sequence 33 — cash management, refunds and reconciliation RPC review

**Scope:** Live cash drawer, expense, approval, cash refund and daily reconciliation writers; API role/branch checks; indexes.

## Findings

- Reviewed the nine cash RPCs used by `app/api/v1/salon/cash/route.ts`.
- All inspected RPCs are SECURITY DEFINER, use `search_path=public`, deny EXECUTE to anon/authenticated and grant EXECUTE to service_role. The route derives actor/salon/branch from the verified salon session and checks allowed roles and branch IDs before invocation.
- Shared helper `cash_actor_can_access_branch` checks active salon membership, non-suspended/non-deleted profile, permitted role, and active branch assignment for non-owner/admin actors. Cash drawer open, expense and close paths use this helper.
- One-open-drawer-per-branch is enforced by a partial unique index. Pending drawer-open requests also have one-pending-per-branch uniqueness. Cash expense idempotency is unique per salon/session/key and replay compares amount/category; the RPC compares amount/category/note/type. Drawer close and expense writes lock the drawer session.
- Daily reconciliation checks that no drawer remains open, calculates expected close from drawer entries, and is protected against duplicate concurrent day reconciliation by unique `(salon_id,branch_id,business_date)`.
- Refund request locks the payment, requires a successful cash payment, validates active membership/manager branch and refund limit, and prevents a second pending request for the same payment under the payment lock. Completion locks payment and drawer, validates original branch, cash-return confirmation and available drawer balance, then updates payment, drawer ledger, appointment payment status, notification and audit in one transaction.
- Owner/admin approval of high-value cash refunds is separate from manager request authority; cash-return confirmation is required before completion.

## Risks / follow-up

1. `close_cash_drawer_for_salon` and `complete_cash_refund_for_salon` rely on their current service-role callers for some top-level role/session checks, but re-check salon membership and branch access in the RPC. Preserve this dual boundary.
2. Daily reconciliation is unique but not protected by a dedicated branch/day advisory lock; concurrent attempts are safely constrained by the unique index, though one caller may receive a raw uniqueness error rather than a domain-specific already-reconciled response.
3. Refund/cash reconciliation authenticated acceptance is outstanding; do not use live cash accounts or issue test refunds.

## Enforcement boundary

Cash collection, drawer close, expense approvals, refunds, reversals, day reconciliation and ledger repair are protected financial obligations. They must not be disabled by subscription state. New optional analytics or exports may be separately classified only after owner approval.

**Outcome:** No confirmed cross-branch writer bypass in the reviewed cash RPCs. Audit only; no live changes.
