# Reconciliation review — Salon authorization and navigation baseline

Date: 2026-12-27
Source: security/platform-capability-remediation @ d679b5e8ffeae2414e46d9f37cdcce64c3fc9563

## Files read

- `lib/permissions.ts` — 48 lines
- `lib/nav.ts` — 118 lines
- `lib/session.ts` — 129 lines
- `lib/salon/auth.ts` — 55 lines

These are complete file reads for the listed files. No test execution was performed.

## Findings

### Role and authority model

- Application roles are `customer`, `staff`, `receptionist`, `manager`, and `admin`.
- Salon membership `owner` and `admin` both map to application role `admin`; `Session.authority` retains the original membership authority distinction.
- This is consistent with reusing existing salon roles rather than adding a new global role for inventory.
- Current `Permission` union and permission sets contain no inventory permissions. Inventory cannot be safely added to the UI alone; permissions, route guards, API authorization, and database enforcement must be designed together.
- Manager currently receives broad operational permissions, while receptionist receives cash collection/management only. Staff receives assigned appointment operations only. These existing grants are not an approved Inventory permission matrix.

### Branch scope

- Staff branch scope is derived from `staff_profiles.branch_id`.
- Manager and receptionist branch scope is derived from active `salon_branch_assignments`.
- Admin branch scope includes all active branches for the selected salon.
- The session requires at least one branch ID and returns null if no active branch is available.
- APIs and database RPCs must still independently validate branch membership; session scope alone does not authorize a browser-supplied branch or destination branch.

### Navigation

- The remediation branch `NAV` has no Inventory entry for admin, manager, receptionist, or staff.
- This confirms why Inventory is not currently visible in the user's running remediation-branch app.
- Inventory navigation must be added only after each role's permitted read/action scope is approved and route guards are in place.

### Authentication helper

- `safeNext` repeatedly decodes redirect destinations and rejects protocol-relative paths, backslashes, control characters, malformed encodings, and excessive nested encoding.
- This is a pure helper; its regression tests still need execution in the integration workspace.

## Decisions still required before enforcing Inventory access

The precise per-role grants remain unresolved. The implementation must not infer that:
- admin can approve all financial/stock adjustments;
- manager can approve their own purchase/transfer/stocktake;
- receptionist can sell/return/receive stock;
- staff can post service consumption or adjust backbar stock;
- cost and valuation are visible to every manager;
- customer has any inventory endpoint access.

A role/permission matrix must explicitly separate read, request, approve, dispatch, receive, post, reverse, cost/ledger view, and configuration rights. Approval and execution should be separated for high-risk operations. The user has been asked to confirm or amend the proposed role structure; this remains pending.

## Integration disposition

Retain the current role and authority model. Add granular inventory permission keys and route-specific navigation only after approval. Do not introduce a new global role or bypass existing membership/branch assignment logic. Require independent server and SQL authorization checks, including both source and destination branch authority for transfers.
