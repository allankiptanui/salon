# Inventory Implementation Progress — Initial Foundation

**Target branch:** `integration/full-reconciliation`  
**Current reviewed head:** `e2eb69c3a220ae05b73a644383e58cb5f27bf00a`  
**Implementation status:** schema and domain foundation committed; operational workflows are not yet enabled.  
**Safety:** no migration was applied to Supabase, no stock data was created, and no production deployment was performed.

## Implemented files

1. `supabase/migrations/20261227120000_inventory_tenant_dependencies_v1.sql`
   - Creates the tenant, branch, membership, customer-association and branch-assignment structures needed by Inventory.
   - Backfills the existing standalone installation into one default salon and primary branch.
   - Backfills current admin profiles as salon owners, and current managers/staff as membership records.
   - Seeds manager/staff access to the existing primary branch only when an active owner/admin membership is available.
   - Does not rewrite appointments, services, settings, audit logs, notifications or other legacy application tables.
   - Enables RLS and revokes browser access.

2. `supabase/migrations/20261227121000_inventory_17_table_foundation_v1.sql`
   - Creates exactly the approved 17 Inventory tables:
     `inventory_units`, `inventory_categories`, `inventory_products`, `inventory_variants`, `inventory_packaging`, `inventory_barcodes`, `inventory_price_history`, `inventory_locations`, `inventory_custody_accounts`, `inventory_batches`, `inventory_quality_events`, `inventory_movement_headers`, `inventory_movement_lines`, `inventory_stock_balances`, `inventory_idempotency`, `inventory_branch_costing`, and `inventory_control_events`.
   - Uses composite tenant/branch foreign keys, including variant-to-batch and variant-to-packaging integrity.
   - Stores stock by variant, branch, location, custody account, optional batch and stock condition.
   - Stores request SHA-256 digests as 32-byte values scoped by salon, actor, operation and idempotency key.
   - Adds append-only protections for movement lines, price history, quality events and control events.
   - Adds posted-header immutability and a guard against adding movement lines to closed/posted headers.
   - Validates packaging-to-base-unit quantity conversions at the database boundary.
   - Adds `inventory_usable_stock_v1`, excluding reserved, quarantined, damaged, expired, recalled and in-transit stock and inactive catalogue/location records.
   - Enables RLS on all 17 tables. Browser access is revoked; service role has explicit read-only table access. Direct service-role writes to ledgers and stock projections remain revoked.

3. Domain and request validation:
   - `lib/salon/inventory-domain.ts`: fixed-precision decimal conversion, weighted-average costing, usable-stock calculations and canonical request serialization.
   - `lib/salon/inventory-idempotency.ts`: SHA-256 request hashing bound to actor and operation.
   - `lib/salon/inventory-schemas.ts`: Zod request schemas for units, categories, products, variants, packaging, barcodes, locations, batches, stock changes, transfers and quality events.
   - `lib/salon/inventory-context.ts`: resolves verified-session tenant memberships and branch assignments. It is context resolution only, not an authorization decision.

4. Verification/test sources:
   - `supabase/verification/inventory_17_table_foundation_v1.sql`
   - `tests/inventory-domain.test.ts`
   - `tests/inventory-schemas.test.ts`

## Deliberate holds

- No inventory role permissions have been assigned. The role matrix remains unapproved; no existing global role was added.
- No stock-posting, reservation, transfer-approval, dispatch, receipt, discrepancy, procurement, refund, or service-consumption RPC has been exposed yet.
- No API route or UI has been enabled. The existing legacy inventory UI is not compatible with the variant/batch/custody model without redesign.
- The staged transfer workflow remains a required next implementation step. Source and destination authorization must be checked independently in the database.
- The current branch's base contains only the original seven migrations. The new dependency migration is intentionally narrow, but its assumptions still require comparison with the actual live schema and migration ledger before any application.
- The branch assignment backfill fails closed: if no active owner/admin membership exists, manager/staff assignment rows are not fabricated.

## Verification state

| Check | State |
|---|---|
| 17 table definitions present in migration source | Confirmed by source inspection |
| RLS statements for all 17 tables | Confirmed by source inspection |
| Direct browser table grants revoked | Confirmed by source inspection |
| Direct service-role ledger/projection writes revoked | Confirmed by source inspection |
| TypeScript helper and schema test files added | Confirmed |
| Vitest execution | Not run |
| TypeScript typecheck/build | Not run |
| SQL parser/database execution | Not run |
| Verification SQL execution | Not run |
| Live `lilland-salon` migration ledger/schema comparison | Not run |
| Migration application | Not performed |
| Browser acceptance | Not run |
| Production deployment | Not performed |

## Next implementation gates

1. Reconcile both new migrations against the live `lilland-salon` schema and ledger in read-only mode. Do not replay or repair historical ledger entries.
2. Run TypeScript/Vitest checks and execute the SQL verification script in an isolated database.
3. Confirm the inventory permission matrix for the existing owner/admin, manager, receptionist, stylist/staff and customer roles.
4. Implement database-side capability checks and audited catalogue/stock RPCs only after that permission decision.
5. Implement transfer request → approval → dispatch → partial/full receipt → discrepancy reconciliation → completion, with independent source/destination authorization and idempotency.
6. Add concurrency, rollback, FEFO, reservation, quarantine, recall, procurement matching and audit-failure acceptance coverage before enabling API/UI writes.

**Decision:** retain this as the new Inventory foundation on the integration branch. It is not yet a releasable Inventory feature and must not be applied to the live database until the separate database approval and verification gates are satisfied.


## Follow-up static SQL review: idempotency identity protection

A source-level review found that the migration comment promised immutable idempotency identity/digest fields, but the first draft had no trigger enforcing that promise. Direct writes are currently revoked, but a future privileged transactional RPC could otherwise accidentally change the actor, operation, key or request digest after insertion.

The migration now adds `inventory_idempotency_identity_guard()` and a `BEFORE UPDATE OR DELETE` trigger. It blocks deletion and changes to row ID, salon, actor, operation, idempotency key, SHA-256 digest and creation timestamp, while leaving lifecycle fields (`state`, `result`, `completed_at`) available for a future controlled completion transition. A separate truncate guard reuses the immutable-mutation trigger. The read-only verification SQL now asserts that the identity trigger exists.

This is a source correction only. It has not been parsed or executed by PostgreSQL, and no migration was applied to Supabase. The trigger's allowed lifecycle transitions still need to be defined and tested in the future idempotency RPC implementation.


## Follow-up static SQL review: custody-to-balance location invariant

A deeper review of the 17-table DDL identified a schema-level representability gap:

- `inventory_custody_accounts` permits `staff` and `reservation` accounts with a custodian but a NULL `location_id`.
- `inventory_stock_balances` requires a non-NULL `location_id` and enforces a composite FK to `inventory_custody_accounts(salon_id, branch_id, location_id, id)`.
- Therefore, a staff or reservation custody account with no physical location cannot own a stock-balance row. Such stock cannot be represented in the projection, despite the model intending to track staff custody and reserved stock.

**Candidate correction requiring product confirmation:** require a physical location for `staff` and `reservation` custody accounts while also requiring their `custodian_user_id`. This preserves physical location traceability while distinguishing the person/reservation holding the stock. If the intended business rule permits stock to be held outside a defined location, the balance key and FK design need a different representation instead; do not weaken the FK casually.

This is a schema design blocker for staff custody, reservation and transfer workflows. No SQL change has been made for it. It must be resolved before implementing balance-posting RPCs.

Additional source-scan observations:
- The stock-balance unique index correctly normalizes NULL batch identity with a prohibited all-zero UUID sentinel.
- The usable-stock view filters inactive product/variant/location, non-usable conditions, reservation/in-transit/supplier/customer/quarantine custody types, and expired/recalled batches.
- The migration currently has no write RPCs or RLS policies; it enables RLS and revokes all direct table access, granting service-role SELECT only. This is consistent with the intentional foundation-only stage, but the future RPCs must be the sole controlled write path.
- The movement-line insert trigger checks header closure, packaging conversion and custody/location consistency. It does not yet implement the full transfer state machine or independently authorize source and destination branches; those checks belong in the future transactional RPCs and remain release blockers.

Static source inspection only. No PostgreSQL parse/execution, disposable database test, live write or application deployment occurred.


## Follow-up static TypeScript review: decimal and date validation

The domain helpers and Zod request schemas were reviewed against the SQL constraints. Two inconsistencies were corrected:

1. **Zero-cost stock entries:** SQL permits `unit_cost_minor = 0`, but the stock-change request schema reused a strictly-positive quantity validator for optional cost. This incorrectly rejected donated/promotional/opening stock with zero acquisition cost. A separate non-negative decimal validator now handles `unitCostMinor`; stock quantity remains strictly positive. A regression test covers zero-cost input.
2. **Calendar-valid as-of dates:** the usable-stock helper originally checked only the `YYYY-MM-DD` string shape, allowing impossible dates such as `2026-02-30`. It now verifies that the parsed UTC date round-trips to the exact input. A regression test covers the invalid calendar date.

The source changes are committed on the integration branch. The tests were added but **not executed**; no typecheck or build was run. These corrections do not enable inventory writes or change the live database.


## Follow-up live dependency check — 2026-12-27

Read-only inspection of the selected live project confirms:

- `public.salons`, `public.salon_branches`, `public.salon_memberships`, `public.salon_customers` and `public.salon_branch_assignments` already exist.
- The live public schema contains **zero** of the 17 target `inventory_*` tables.
- Neither `20261227120000_inventory_tenant_dependencies_v1` nor `20261227121000_inventory_17_table_foundation_v1` appears in the live migration ledger.
- The tenant dependency migration is correctly validation-only in its current source revision; it does not bootstrap or backfill the existing tenant model.

The live dependency presence is a positive prerequisite, not proof that the complete DDL will apply. The inventory foundation remains source-only and is not approved for live application.

## Remaining design blockers

1. **Permission matrix:** owner/admin, manager, receptionist, stylist/staff and customer inventory capabilities remain unapproved. No inventory API or write RPC should be enabled until the user approves the capability matrix.
2. **Custody location invariant:** staff and reservation custody accounts currently permit a NULL `location_id`, while every stock-balance row requires a physical location and a composite FK to a custody account with that same location. This makes locationless staff/reservation stock unrepresentable. Candidate rule: staff/reservation accounts require both a physical `location_id` and `custodian_user_id`. This is not silently assumed; confirm the physical-location rule before finalizing the DDL.
3. **Operational workflows:** transfer request/approval/dispatch/partial receipt/discrepancy/completion, stock posting, reservations, FEFO, quarantine/recall, procurement matching, refunds and service consumption still have no enabled transactional RPC/API path.

No inventory migration, live write, fixture, test, SQL verification, typecheck, build or browser acceptance was performed in this follow-up.


## Approved custody policy — Option A (2026-12-27)

The product decision is now confirmed: **every stock balance must have a physical location and an accountable custody holder**. The source-only forward migration `20261227210000_inventory_custody_location_accountability_v1.sql` implements the schema boundary:

- Every custody account now requires a physical `location_id`.
- `staff` custody requires a named `custodian_user_id`.
- `reservation` custody requires both a named custodian and a non-empty reservation/appointment `external_reference`.
- `in_transit` custody requires a named transporter/receiver and a non-empty transit reference.
- `location` and `quarantine` custody require a named custodian or an accountable department/role recorded in `external_reference`.
- `supplier` and `customer` custody require an external party reference and remain tied to a physical branch location.
- A movement source or destination must provide its branch, physical location and custody account together. The movement-line trigger now rejects a custody account whose location differs from the movement endpoint.

Added `supabase/tests/inventory_custody_location_accountability_acceptance.sql` for structural acceptance after applying the migration in an isolated database.

**Scope and verification:** source changes only. The migration has not been applied to the live `lilland-salon` database. The SQL acceptance file has not been executed; no PostgreSQL parse, typecheck, build, or browser test is claimed. Existing stock data was not modified. The inventory role permission matrix remains unapproved, and stock-writing RPCs/API/UI remain disabled. The next inventory gate is the role permission matrix; transfer and stock-posting workflows still require transactional authorization and acceptance tests.


## Approved inventory authorization baseline — 2026-12-27

The user approved the proposed role matrix and its three governing rules:

- Salon owner has final authority. Admin has broad operational/administrative authority but does not own policy. Manager authority is delegated; receptionist and stylist/staff access is limited. Customer role has no inventory capability.
- Manager monetary approval is fail-closed at zero until the salon owner configures a limit. Self-approval is rejected. Owner/admin approval is permitted for valid requests; owner-only approval remains required unless the owner explicitly changes the policy.
- Manager, receptionist and stylist/staff access is restricted to actively assigned branches. Owner/admin access is limited to branches belonging to their salon. Cross-branch transfers must check source and destination authorization independently in the future transfer RPC; a single branch check is not sufficient.
- Lilland platform-owner status does not grant access to a salon's stock. A platform owner must separately hold an active salon membership and satisfy the same tenant checks.

Source-only migration added:
- `supabase/migrations/20261227220000_inventory_authorization_baseline_v1.sql`
  - Stores salon-specific role grants and configurable approval limits.
  - Seeds only authorization policy defaults for existing salons; it does not seed products, stock, plans or test fixtures.
  - Adds branch-scoped capability checks, non-self-approval checks, and an owner-only policy update function with an append-only inventory audit event.
  - No direct browser table access is granted; policy changes occur through the audited function.
- Structural acceptance source:
  `supabase/tests/inventory_authorization_baseline_acceptance.sql`

Limits and remaining work:
- The approval helper is a reusable gate, not a complete movement/transfer RPC. Each future transaction must call it for the correct capability and check both ends of a transfer.
- Receptionist/staff “own custody” audit filtering must be enforced by future read RPCs; this baseline grants only the own-audit capability label and does not expose table reads.
- The current inventory schema uses the tenant role `staff` for stylists; stylist-specific job titles do not elevate permissions.
- This is source-only. No migration was applied, no policy defaults were inserted into live Supabase, no tests or SQL execution were performed, and no API/UI or stock-writing operation was enabled.


## Inventory sequence: adjustment request and review — 2026-12-27

Added source-only migration:
- supabase/migrations/20261227230000_inventory_adjustment_request_review_v1.sql
- supabase/tests/inventory_adjustment_request_review_acceptance.sql

Implemented:
- Authenticated users with branch-scoped request_adjustment capability can submit reasoned adjustment requests with 1–100 lines.
- Every line identifies an active variant, physical location and active custody account at the same branch. This initial workflow limits adjustment custody to location/staff accounts.
- Direction is explicit: increase uses the destination endpoint; decrease uses the source endpoint.
- Latest effective purchase-price history supplies the estimated value used for approval thresholds; clients cannot submit an approval amount.
- Requests are idempotent per salon, actor, operation and key; reusing a key with a different SHA-256 payload is rejected.
- Only an authorized approver can approve/reject; the requester cannot approve their own request.
- Manager approval is checked against the salon-owner-configured threshold; zero/owner-only defaults fail closed.
- Request, approval and rejection emit append-only control events.
- Approval changes workflow state only. It does not alter stock balances or post movement quantities.

Remaining:
- Dedicated replenishment request workflow (distinct from discrepancy adjustment).
- Controlled balance-posting RPC for approved adjustments, with row locks, non-negative balance checks and replay protection.
- API routes/UI and behavior tests.

Verification:
- Source committed only. Migration and structural acceptance SQL have not been executed or parsed by PostgreSQL; no automated tests, typecheck, build, browser acceptance, live DB writes or deployment occurred.
- Live lilland-salon remains unchanged. pgcrypto was confirmed installed in schema extensions using a read-only query.


## Inventory sequence: controlled adjustment posting — 2026-12-28

Added source-only migration:
- `supabase/migrations/20261228001000_inventory_adjustment_posting_v1.sql`
- `supabase/tests/inventory_adjustment_posting_acceptance.sql`

Implemented:
- Only an approved `adjustment` movement can be posted; requests, rejected adjustments and other movement types are not eligible.
- The posting transaction locks the movement header with `FOR UPDATE`, serializing concurrent attempts for the same adjustment.
- A committed `posted_at` marker makes retries read-only successes. The same transaction applies balance changes, marks the header completed and appends the `adjustment.posted` control event. Any failure rolls the entire transaction back.
- Increase lines add to the exact branch/location/custody/variant/batch identity in the usable stock projection. Decrease lines require a matching usable balance with sufficient quantity; missing or insufficient stock fails closed and cannot produce a negative balance.
- Posting revalidates active variants, locations and custody accounts and rejects recalled/expired batches on receipt into usable stock.
- Stable line ordering reduces deadlock risk when separate adjustments touch overlapping balance identities.
- Branch weighted-average costing is updated for increases; costed quantity is reduced for decreases while the weighted-average unit cost is retained.
- The RPC requires the branch-scoped `approve_adjustment` capability. Direct browser writes to stock balances remain revoked.
- The immutable movement lines are the transaction facts; the movement header's `posted_at` is the exactly-once posting marker. The current 17-table model has no separate stock-ledger table.

Scope and limits:
- This sequence handles adjustment posting only. Receipts, sales, consumption, transfers, reservations, quarantine, recall and stocktake still require their own movement-specific state machines and authorization checks.
- No API route or UI was added; direct table writes remain unavailable.
- This is source-only. The migration and acceptance SQL have not been parsed or executed by PostgreSQL. No automated tests, typecheck, build, live DB writes, fixtures, browser acceptance or deployment occurred. The live `lilland-salon` database remains unchanged.


## Inventory sequence: controlled supplier goods receipt — 2026-12-28

Added source-only migration:
- `supabase/migrations/20261228002000_inventory_goods_receipt_v1.sql`
- `supabase/tests/inventory_goods_receipt_acceptance.sql`

Implemented:
- A branch-scoped `receive_delivery` capability is required. The receiving endpoint must be an active receiving/stockroom location with an active location custody account.
- A supplier delivery reference, reason and 1–100 receipt lines are required.
- Each line validates an active variant, positive quantity, non-negative unit cost, and optional active packaging conversion.
- Batch-tracked variants require a batch code. Matching existing batch identities are reused only when supplier reference and expiry agree; recalled or conflicting batch identities fail closed.
- Serial-tracked variants are explicitly rejected because the current 17-table model has no serial-unit identity table.
- The RPC creates a receipt movement header and immutable receipt lines, then atomically updates stock balances, branch weighted-average costing and immutable purchase-price history.
- Supplier reference, receiving location, quantities and total cost are recorded in an append-only control event.
- Actor/operation-scoped SHA-256 idempotency makes an identical retry return the prior result and rejects reuse of a key with a changed payload.
- The receipt is completed and posted within the same database transaction. A failure rolls back the receipt, batch/stock/cost changes, price history and idempotency completion together.

Business boundary:
- This records physical goods received; it does not approve or settle supplier invoices, authorize payment, or implement procurement three-way matching. Those remain separate controls.
- Serial-level tracking remains unavailable until a dedicated schema is designed.
- The receipt path currently posts the quantity accepted at receiving. A partial delivery is represented by the quantity physically received; outstanding purchase-order balance tracking is not implemented here.

Verification:
- Source-only. Migration and acceptance SQL have not been parsed or executed by PostgreSQL. No automated tests, typecheck, build, live DB writes, fixtures, browser acceptance or deployment occurred. The live `lilland-salon` database remains unchanged.


## Inventory sequence: inter-branch transfer request, dual approval and dispatch — 2026-12-28

Added source-only migration:
- `supabase/migrations/20261228003000_inventory_transfer_request_approval_dispatch_v1.sql`
- `supabase/tests/inventory_transfer_request_approval_dispatch_acceptance.sql`

Implemented:
- Transfer requests independently require source-branch `request_transfer` and destination-branch `receive_transfer` capabilities.
- Each request captures source and destination locations/custody accounts, optional batch identity, exact base quantity, transit location and named in-transit custody. Request facts are stored in an append-only control event; no stock changes occur at request time.
- Source and destination branches approve separately. Each approval checks branch-scoped `approve_transfer`, prohibits requester self-approval, and invokes the owner-configured monetary approval gate.
- The transfer enters `approved` only after both branch-side approvals exist. Rejection by either side closes the request.
- Dispatch requires source `dispatch_transfer` capability and both approval events. It locks the transfer header, checks batch usability and sufficient usable source stock, then atomically decreases source balances and increases in-transit balances.
- Dispatch creates immutable `transfer_out` movement lines and a `transfer.dispatched` control event. A transaction failure rolls back all changes; retry after dispatch returns an already-dispatched result.
- Serial-tracked variants remain rejected because the current schema does not model serial-unit identities.

Not yet implemented at the dispatch stage:
- Destination receipt, including partial receipt (implemented in the following sequence below).
- Independent shortage/discrepancy reconciliation and final transfer completion.
- Transit aging/escalation.
- API routes, read RPCs and UI.

Verification:
- Source-only. SQL acceptance is structural and has not been executed. PostgreSQL parse/execution, runtime RPC tests, concurrency tests, typecheck, build, live database writes, browser acceptance and deployment have not been performed. The live `lilland-salon` database remains unchanged.

### Transfer line identity hardening — 2026-12-28

A pre-receipt source audit found that dispatch sorted request lines by variant and batch. That ordering was not a safe identity for later receipt reconciliation: two lines can use the same variant/batch but different source or destination endpoints, and a sort tie does not preserve their original request identity.

Corrected dispatch to iterate the immutable request-event array with WITH ORDINALITY and write movement-line line_number in that same order. The ordinal now provides a stable correlation between each original request line and its dispatch movement line. The structural acceptance SQL now asserts this invariant.

This is a source correction only. The migration has not been applied or parsed by PostgreSQL, and the acceptance SQL has not been executed. This correction is required before implementing partial destination receipt; it does not itself receive stock or alter the live database.

## Inventory sequence: destination-side partial transfer receipt — 2026-12-28

Added source-only migration:
- `supabase/migrations/20261228004000_inventory_transfer_destination_receipt_v1.sql`
- `supabase/tests/inventory_transfer_destination_receipt_acceptance.sql`

Hardened the preceding transfer request migration:
- Each transfer now receives its own source-branch in-transit custody account, tied to the named transporter and the physical transit location. A dedicated account prevents separate transfers from sharing one pooled in-transit balance.
- The request event and idempotent request result retain the dedicated custody account identity.
- Dispatch continues to use the custody account recorded in the immutable request event.

Implemented destination receipt:
- Destination-side `receive_transfer` capability is required. The parent transfer is locked `FOR UPDATE`, serializing receipt sessions and preventing concurrent over-receipt.
- Each receipt session creates a separate child `receipt` movement linked to the transfer. Receipt movement lines are immutable and preserve the original dispatch line identity through their source reference.
- Each line accepts explicit accepted, damaged, expired and recalled quantities. Cumulative accepted plus exception quantities cannot exceed the dispatched quantity for that original line.
- Accepted quantities enter the destination receiving/stockroom location as usable stock.
- Damaged, expired and recalled quantities enter destination quarantine custody with the corresponding restricted stock condition and immutable quality event.
- A wrong-item observation requires a quantity, description and discrepancy reason. It can be recorded even when none of the requested items arrived. It is recorded in the transfer control event but is not silently booked as the requested variant or deducted from the expected transfer quantity.
- Receipt posting atomically decreases the dedicated source in-transit balance, increases destination stock balances, inserts transfer-in movement lines and updates destination weighted-average costing using the dispatched source unit cost.
- SHA-256 actor/operation-scoped idempotency prevents duplicate receipt posting and rejects changed-payload reuse of a key.
- The transfer remains `partially_received` while any requested quantity remains outstanding. When all expected quantities are accounted for without exceptions it enters `received`; when damaged, expired, recalled or wrong-item exceptions exist it enters `reconciling`.
- Shortages are not written off by receipt. Remaining transit quantities are preserved for a separate authorized reconciliation step.

Verification:
- Source-only. No migration was applied or parsed/executed by PostgreSQL. The structural acceptance SQL has not been executed. No runtime/concurrency tests, typecheck, build, live DB writes, browser acceptance or deployment occurred. The live `lilland-salon` database remains unchanged.


## Inventory sequence: independent dual-branch transfer reconciliation — 2026-12-28

Added source-only migration:
- `supabase/migrations/20261228005000_inventory_transfer_dual_reconciliation_v1.sql`
- `supabase/tests/inventory_transfer_dual_reconciliation_acceptance.sql`

Implemented:
- A branch-authorized reconciliation submission records proposed shortage write-offs against the original dispatched line identities.
- Submission is idempotent per salon, actor, operation and key; changed-payload reuse is rejected.
- The submitter cannot approve the same reconciliation. Requester, dispatcher, any destination receipt actor and reconciliation submitter are excluded from final approval.
- Source and destination branches must each approve independently, using branch-scoped `approve_transfer` capability.
- The two branch approvals must be made by different authenticated users. Either branch can reject; a rejected reconciliation cannot be approved afterward.
- The submitted write-off must equal the complete outstanding shortage for each affected line. Every line with an outstanding shortage must be included; partial or omitted shortages cannot be silently closed.
- Only after both approvals does the RPC decrement the transfer-specific in-transit stock balance, append immutable `writeoff` movement facts and quality audit events, append a reconciliation-posted control event, and complete the parent transfer.
- The write-off is transactionally atomic with the dual-approval closure. Insufficient transit stock or any failed validation rolls the operation back.
- Damaged, expired and recalled goods remain in quarantine; this sequence does not release or dispose of them. Wrong-item observations remain audit-only and are not silently accepted as expected stock.

Important boundary:
- This stage reconciles missing quantities only. A separate quarantine inspection/release/disposal workflow and wrong-item return/intake workflow are still required before those cases can be operationally resolved.
- The migration and acceptance test are source-only. They have not been parsed or executed by PostgreSQL; no runtime or concurrency tests, typecheck, build, live DB writes, browser acceptance or deployment occurred. The existing live `lilland-salon` database remains unchanged.

## Inventory sequence: controlled quarantine inspection, release and disposal — 2026-12-28

Added source-only migration:
- `supabase/migrations/20261228006000_inventory_quarantine_disposition_v1.sql`
- `supabase/tests/inventory_quarantine_disposition_acceptance.sql`

Implemented:
- A branch-authorized staff member can submit a reasoned disposition request against an existing immutable quarantine/damage/expiry/recall quality event. Submission does not change stock.
- Each line records the source quality event, exact quantity, inspection result and proposed disposition (`release` or `dispose`). Duplicate source events in one request are rejected case-insensitively after UUID normalization.
- The source quality event is locked during submission. Submitted quantities are reserved against the original event quantity, including already-posted dispositions and other still-pending requests, so concurrent or repeated requests cannot consume the same quarantined quantity twice.
- Release requires a passing inspection, an active stock destination (stockroom, retail floor or backbar), and an active location custody account at that destination.
- Expired and recalled conditions are never releasable. The approval/posting transaction rechecks the batch's recall flag and expiry date, so an old passing inspection cannot override a later recall or expiry.
- Disposal requires a failed inspection and the branch-scoped `writeoff_stock` capability. Release uses the branch-scoped `release_quarantine` capability.
- The original submitter cannot review their own request. The independent reviewer is checked through the owner-configurable approval threshold helper; manager authority remains fail-closed under the existing policy. Batch rows are locked during final release validation so recall/expiry checks are serialized with posting.
- Approval and posting occur atomically: the workflow locks the request and source balance, decrements the exact quarantined/damaged/expired/recalled condition balance, appends immutable movement lines and quality events, and records a posted control event. Release adds the quantity to usable stock at the approved destination without changing branch-wide costing. Disposal records a write-off, captures the current weighted-average unit cost on the movement fact, and reduces the branch's costed quantity while retaining the average unit cost.
- Actor/operation-scoped SHA-256 idempotency protects submission; changed-payload reuse is rejected. A request can be reviewed only once.

Business boundary:
- This workflow handles inventory already recorded in quarantine or a restricted condition. It does not create a recall notice, perform a supplier return, reimburse a customer, or handle wrong-item return/intake.
- A passing inspection can release eligible damaged/quarantined stock only. Expired or recalled batches remain blocked and must be disposed of or handled through a separate supplier/recall process.
- The acceptance SQL is structural only and has not been executed. This migration has not been parsed or executed by PostgreSQL. No automated tests, concurrency tests, typecheck, build, live DB writes, fixtures, browser acceptance or deployment occurred. The live `lilland-salon` database remains unchanged.

## Inventory sequence: identify and quarantine wrong-item transfer receipts — 2026-12-28

Added source-only migration:
- `supabase/migrations/20261228007000_inventory_transfer_wrong_item_identification_v1.sql`
- `supabase/tests/inventory_transfer_wrong_item_identification_acceptance.sql`

Implemented:
- Destination-side staff with both `receive_transfer` and `report_quality_issue` capabilities can identify the actual catalog variant for a previously recorded wrong-item observation.
- Identification is tied to the exact immutable `transfer.receipt_recorded` event and original dispatch line. The recorded wrong-item quantity is reused; callers cannot change or inflate it.
- The actual variant must be active and belong to the same salon. Batch-tracked variants require a valid batch belonging to that variant. Serial-tracked variants are rejected because the current inventory model has no serial-unit identity workflow.
- An observation cannot be identified as the exact expected variant-and-batch identity. A same-variant but different batch can be identified as a wrong-batch discrepancy.
- The actual item is recorded in the destination branch's active quarantine location and quarantine custody account. A quarantined stock balance, immutable movement line, pending quality event and transfer control event are created atomically.
- Expired or recalled actual batches can still be identified and isolated; this RPC never releases them.
- Ownership remains explicitly `unresolved`; costing remains `not_recognized`. No usable stock is created and branch weighted-average costing is not changed.
- The transfer row is locked, the receipt event is locked, and an actor/operation-scoped SHA-256 idempotency key prevents duplicate posting and changed-payload reuse. A second identification of the same receipt event and line is rejected.
- Identification remains available when shortage reconciliation has already closed the transfer header, provided the original wrong-item receipt observation exists.

Business boundary / next work:
- This sequence captures and physically accounts for the identified item in quarantine; it does not yet decide legal/economic ownership.
- The next sequence must implement independent disposition: return to the source branch or supplier, or accept into destination inventory after documented authority/ownership evidence and approval. The acceptance path must revalidate batch recall/expiry, apply the correct costing basis and prevent self-approval.
- Unknown products that do not yet exist in the salon catalogue remain description-only exceptions until an authorized catalogue variant is created; this RPC does not invent a product identity.
- The acceptance SQL is structural only and has not been executed. This migration has not been parsed or executed by PostgreSQL. No automated tests, concurrency tests, typecheck, build, live DB writes, fixtures, browser acceptance or deployment occurred. The live `lilland-salon` database remains unchanged.


## Inventory sequence: invoice-backed wrong-item ownership acceptance — 2026-12-28

Added source-only migration:
- `supabase/migrations/20261228008000_inventory_transfer_wrong_item_acceptance_v1.sql`
- `supabase/tests/inventory_transfer_wrong_item_acceptance_acceptance.sql`

Implemented:
- A destination-side staff member can submit an ownership-acceptance request against the immutable wrong-item identification event, with supplier invoice reference/date, unit cost in minor currency units and supporting evidence note. Submission does not alter stock.
- The approval capability is explicitly owner/admin only by default. A reviewer must be different from the submitter; the owner-configurable approval gate is also enforced. No manager delegation is granted by this migration.
- Review re-locks the identification and quality events, derives quantity from the immutable identified record, validates the exact quarantined balance, and rechecks active variant and batch recall/expiry status.
- On approval, the exact quarantined quantity moves to an authorized usable-stock location. Branch weighted-average costing is updated using the submitted invoice unit cost, and immutable purchase-price history plus movement, release-quality and control events preserve the evidence trail.
- Recalled or expired batches, serial-tracked variants, missing batch identity, changed quantity, self-approval and repeat review fail closed.

Boundary requiring the next sequence:
- This migration implements invoice-backed acceptance into destination stock. It does not yet dispatch wrong items back to the source branch or supplier, nor confirm their physical receipt. Those returns must use a distinct reverse-custody workflow; the existing transfer receipt path must not be repurposed to silently close a return.
- The invoice is captured as evidence and independently reviewed; this is not supplier invoice settlement or procurement three-way matching.

Verification:
- Source-only. The migration and structural acceptance SQL have not been parsed or executed by PostgreSQL. No runtime/concurrency tests, typecheck, build, live DB writes, fixtures, browser acceptance or deployment occurred. Live `lilland-salon` remains unchanged.


## Inventory sequence: controlled wrong-item return to source branch or supplier — 2026-12-28

Added source-only migration:
- `supabase/migrations/20261228009000_inventory_transfer_wrong_item_return_v1.sql`
- `supabase/tests/inventory_transfer_wrong_item_return_acceptance.sql`

Implemented:
- A branch-authorized staff member can request a return against the immutable wrong-item identification and quarantine events. The request captures the destination (original source branch or named supplier reference), reason and exact recorded quantity; it does not move stock.
- Review and dispatch are restricted to the owner/admin-only `approve_wrong_item_return` capability by default. The requester cannot approve their own return. Dispatch records a named transporter and dedicated in-transit custody account.
- Dispatch moves the exact quarantined balance into in-transit custody and records a return movement. The item is not released into usable stock and no branch costing is changed.
- Source-branch receipt requires destination-side `receive_transfer` and `report_quality_issue` capabilities. Receipt creates a new quarantine balance and pending quality event at the source branch; source staff must inspect and resolve it separately.
- Supplier receipt requires owner/admin authority and a supplier receipt reference. It removes the item from in-transit custody only when the receipt is confirmed, recording the external evidence in the return control event.
- Return receipt is serialized against the dispatch event and transit balance; duplicate receipt closure is rejected.

Boundaries:
- Supplier receipt is an internally recorded confirmation supported by a supplier receipt reference; this does not obtain a live acknowledgement from the supplier or settle a credit/refund.
- Return transport tracking, carrier integrations, supplier credit notes, refunds and procurement reconciliation remain separate workflows.
- This migration does not alter the 17-table inventory foundation.

Verification:
- Source-only. Migration and structural acceptance SQL have not been parsed or executed by PostgreSQL. No automated/runtime/concurrency tests, typecheck, build, live DB writes, fixtures, browser acceptance or deployment occurred. The live `lilland-salon` database remains unchanged.
