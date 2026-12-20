# Phase 2D Sequence 35 — salon administration and policy configuration review

**Scope:** Admin approvals, salon policy publication, settings mutation and manager/staff active-state controls.

## Findings

- `decide_admin_approval` is owner-only at the salon membership layer, locks the approval request, prevents self-approval, validates supported approval action and validates financial policy values before mutation. Branch deactivation checks active staff and future appointments before deactivating branch and assignments.
- `save_salon_policy_for_salon` requires active owner/admin membership and a non-suspended/non-deleted profile; it versions policy records, retires prior published version and audits draft/publication. Publishing sends customer notifications, so publication is a consequential communication operation.
- `save_salon_settings` uses `has_salon_membership`, which joins active membership to a profile and rejects suspended/deleted profiles. It allowlists settings keys, validates numeric bounds and writes settings plus audit in one transaction.
- `set_manager_staff_active` requires active manager membership, locks staff profile/membership, verifies manager branch assignment and blocks deactivation while future appointments remain.
- Admin route handlers additionally derive actor/salon from verified session and apply route-level role/branch checks. The service-role RPC parameters are not independently trustworthy without that caller contract; keep the functions service-role-only and preserve callsite authorization.
- The owner-only platform subscription catalogue and enforcement controls remain distinct from salon owner/admin controls. A salon owner cannot classify Lilland platform features or activate global enforcement.

## Risks / follow-up

1. Policy publication triggers notifications to active salon customers; future subscription checks must not gate required policy notices, safety notices or legal/policy acknowledgements.
2. Some settings/policy writers use `search_path=public`; public CREATE is revoked for application roles in live schema. Continue preferring fully qualified names and restricted search paths in new SECURITY DEFINER functions; do not mass-edit legacy functions without exact caller tests.
3. Authenticated acceptance for owner-only salon settings and branch deactivation remains outstanding.

**Outcome:** No confirmed authority bypass in the reviewed administrative functions. Audit only; no live changes.
