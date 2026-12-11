# Receptionist and Manager Demo Audit

Source reviewed: the Receptionist and Manager HTML prototypes included in the Library copy of `upload.txt`. These are browser-only workflow simulations. The findings below distinguish prototype defects from production security requirements.

## Receptionist demo

### Defects to correct in the prototype

1. **Walk-in booking bypasses availability.** `registerWalkin()` appends an appointment directly to an in-memory array using the requested stylist/time. It does not check working hours, service duration, branch assignment, time off, existing bookings or queue conflicts.
2. **Service selection can fail at runtime.** `registerWalkin()` dereferences `service.price` without guarding against a missing/invalid service selection.
3. **Guest validation is insufficient.** It checks only that name and phone are non-empty. It does not validate phone format, duplicate guests, or required consent.
4. **Untrusted data reaches HTML sinks.** Customer names, phone numbers, notification titles/messages and receipt fields are interpolated into `innerHTML`. Escape all text nodes and attributes, or render through DOM text APIs.
5. **M-Pesa can be represented as paid without verification.** `savePayment()` increments `p.paid` and creates a receipt for every selected method, including the M-Pesa demo option. Model M-Pesa as pending until a simulated verified callback state; never label a manual note as provider confirmation.
6. **Deposit exception is notification-only.** The walk-in flow raises a notification but does not persist a request, reviewer, decision, decision time or approval boundary.
7. **Drawer close is not a close record.** `confirmCloseDrawer()` stores the counted cash and variance in a zero-value movement note, then closes the drawer. Store a distinct close event with opening float, expected cash, counted cash, variance, actor and close time.
8. **CSV export is not spreadsheet-safe.** Quoting and quote escaping do not neutralise formula-leading values. Prefix dangerous values beginning with `=`, `+`, `-`, `@`, tab or carriage return.
9. **Branch selector is only local state.** It demonstrates a branch filter but cannot prove the signed-in receptionist is assigned to the selected branch.

### Production mapping

The production application already has branch-scoped walk-in routes, a serialized walk-in slot reservation workflow, guest booking support, cashier authorization, cash-drawer opening approval, manager/admin refund controls and audit logging. Keep those database/API rules authoritative. The sidebar omission for `/walk-ins` has been fixed on the integration branch and covered by `tests/nav.test.ts`.

## Manager demo

### Defects to correct in the prototype

1. **Repeated payment confirmation double-credits a booking.** `savePaymentDecision()` adds `p.amount` to `b.paid` every time the state is saved as Confirmed, including when the payment was already Confirmed. Credit only on a valid transition from a non-confirmed state to Confirmed, and reject duplicate provider references.
2. **M-Pesa confirmation is not actually verified.** The prototype only requires a non-empty reference/evidence note before setting a payment to Confirmed. The reference is not checked against a provider response or callback. Keep the UI label explicit: simulated only.
3. **Admin and Owner permissions are conflated in the helper.** `checkPermission()` returns true immediately for both Admin and Owner, including the `global-suspension` capability. Owner-only capabilities must be checked separately; hiding a button is not a permission check.
4. **Manager branch scope is over-broad.** The prototype describes every Manager as assigned to both Main and Rongai. Use an explicit assigned-branch set per manager fixture and deny switching to any unassigned branch.
5. **Clock and break workflows are only log messages.** `clockOut()`, `saveBreak()` and `endBreak()` change or log browser state without enforcing an open shift, role, branch, timestamps, actual duration or break allowance. Make transitions explicit and preserve actual intervals.
6. **Cash payout limits are oversimplified.** `cashEntry()` uses the refund limit for all cash-out movements. Expenses, refunds and other payouts need distinct categories, approval thresholds and audit events.
7. **CSV export only quotes fields.** `exportCsv()` does not neutralise spreadsheet formulas. Apply the same formula-injection protection used by the production export utilities.
8. **Booking and cash state are local arrays.** The role selector, branch selector, booking edits, refunds and drawer entries are demonstrations, not durable transactions. Repeated actions, reloads and multiple users are not concurrency-safe.

### Production mapping

The production system already has server-side branch scoping, manager refund limits, admin refund decisions, branch cash drawer RPCs, idempotent cash movements, workforce time-entry records, break approval workflows, and booking conflict guards. These must remain the source of truth. The manager demo should be used as a workflow acceptance checklist, not copied as an authorization implementation.

## Required demo acceptance tests

- Walk-in: reject missing service, invalid phone, unavailable stylist, out-of-hours slot and overlapping service duration.
- Payment: cash receipt creates one receipt and one ledger movement; duplicate submission is idempotent; M-Pesa remains pending until the simulated verified callback; failed payments do not reduce balance.
- Deposit exception: manager decision is recorded with actor, timestamp and reason; receptionist cannot self-approve.
- Cash: closing record preserves expected/count/variance and cannot be silently rewritten; CSV output is formula-safe.
- Manager payment: Confirmed → Confirmed does not change the appointment balance twice; Confirmed → Failed is rejected; duplicate references are rejected.
- Authority: Manager cannot invoke admin or owner-only controls; Admin cannot invoke owner-only controls; Owner can perform owner actions.
- Branch scope: manager can read/write only assigned branches; a branch switch outside the assignment is rejected.
- Workforce: clock-in/out requires the right role and assigned branch; early return uses actual timestamps; break extensions follow the approval policy.
- Booking: reschedule/reactivation checks the complete service duration, active status, branch, working hours, time off and concurrent bookings.
- Reporting: totals are derived from source records and branch filters; no hard-coded financial totals; CSV values are formula-safe.

## Source-file limitation

The source currently available in the Library is an indexed text extraction of `upload.txt`; its original bytes are not available for safe in-place editing in this workspace. The findings above are recorded, and the corresponding production navigation fix is committed. To patch the original standalone HTML files exactly, attach `Lilland_Receptionist_Demo.html` and `Lilland_Manager_Demo.html` as separate files. This does not block continuing the repository implementation.
