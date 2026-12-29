# Inventory transfer RPC application port — 2026-12-29

## Scope

This change ports the core inter-branch transfer lifecycle into the authenticated inventory application:

- Request a transfer through `inventory_request_transfer_v1`.
- Independently approve/reject source and destination sides through `inventory_approve_transfer_v1`.
- Dispatch approved stock through `inventory_dispatch_transfer_v1`.
- Record partial/full destination receipts through `inventory_receive_transfer_v1`.
- Submit shortage reconciliation through `inventory_submit_transfer_reconciliation_v1`.
- Independently approve/reject reconciliation through `inventory_approve_transfer_reconciliation_v1`.

No application code inserts, updates or deletes inventory ledger tables. Every mutation is sent through the public RPC wrapper using the signed-in user's Supabase session. The database function remains the final authorization and transaction boundary.

## Feature gate

Transfer API requests and UI are disabled unless the server environment variable
`INVENTORY_TRANSFER_MUTATIONS_ENABLED=true` is explicitly set.

The default is disabled. Do not enable this flag until all of the following are true:

1. The forward-only migration `20261229085704_inventory_transfer_distinct_reviewer_v1.sql` has been separately approved and applied to the existing `lilland-salon` project.
2. A read-only migration-ledger check confirms that exact version is applied.
3. Authenticated preview browser acceptance has passed for both branch sides.
4. A separate approval is given to enable the feature in the preview environment.

No live migration or data write is performed by this code change.

## API safeguards

- Requires an authenticated Salon session and an allowed inventory staff role.
- Bounds request body size and validates strict Zod schemas.
- Resolves movement source/destination branches from the salon-scoped movement header for movement-ID operations.
- Checks that the user is assigned to every branch required by the selected action.
- Performs a capability preflight under the cookie-authenticated user session.
- Calls the RPC under the same cookie-authenticated session; no service-role mutation path exists.
- The service-role client is used only for a scoped, read-only movement-header lookup and transfer read model.
- Uses idempotency keys for request, receipt and reconciliation operations.
- Database authorization still enforces distinct reviewers, self-review restrictions, approval limits, branch capabilities, state transitions and stock invariants.

## UI safeguards

- Transfer forms are rendered only when the server-side feature flag is enabled.
- The read model returns only transfers involving branches assigned to the current session.
- Location and custody options are scoped to assigned branches and filtered by location/account type.
- Approval and dispatch/receipt actions are shown only for the current branch side and current transfer state.
- The UI prevents obvious self-review attempts, but the database remains authoritative.
- A transfer can be requested only when an active non-serial variant, valid branch endpoints and named in-transit custody are configured.

## Current limitations

- The request form currently submits one transfer line per request. The database RPC accepts multiple lines; multi-line entry can be added after initial authenticated acceptance.
- Wrong-item identification and wrong-item return/supplier disposition remain a separate exception-workflow sub-gate. Receipt records can identify wrong-item quantities/descriptions; the dedicated wrong-item RPC lifecycle is not yet exposed by this port.
- No transfer controls will be visible in preview until the migration is applied and the feature flag is separately enabled.
- Authenticated browser acceptance remains outstanding.

## Acceptance requirements

- Typecheck, lint, unit tests and production build pass.
- Disposable PostgreSQL applies the full inventory migration sequence, including the distinct-reviewer migration.
- Transfer behavioural fixture proves same-actor second-side approval rejection and distinct-reviewer success.
- Existing inventory, ACL, notification, workforce and financial fixtures pass.
- Authenticated browser acceptance verifies source and destination branch scopes, approval, dispatch, receipt and reconciliation without live test data.
