# Workforce attendance, stylist availability and scheduling reconciliation

Date: 2026-12-27  
Target branch: `integration/full-reconciliation`  
Integration baseline before this report: `d937604c61aca7fb76dafe2436a181af8fceab7d`  
Donor inspected: `feature/independent-marketplace-booking` at `2144dfe994d661029040fd7847a9a0cbed506fe8`  
Live database: `lilland-salon` (`tqcrorcnawcdlvscztfr`), read-only catalog/function inspection.

## Scope and evidence

Compared the integration tree with the independent-marketplace donor tree and inspected the live PostgreSQL definitions, constraints, indexes and migration ledger for workforce attendance, schedule, slot generation and independent-provider availability.

This is a source/catalog reconciliation, not runtime acceptance. No tests, typecheck, build, browser acceptance or SQL writes were performed.

## Findings

### P1 — Integration still calls the legacy unscoped slot RPC

Integration `app/api/v1/salon/slots/route.ts` calls `get_slots(p_service,p_staff,p_date)`. The live function of that name is a legacy SECURITY DEFINER query: it does not scope the service, staff, appointments or hours by salon and branch; it does not exclude approved time off or the expanded appointment states.

The live branch-aware alternative is `get_slots_for_salon(p_salon,p_branch,p_service,p_staff,p_date)`. It checks salon/branch service scope, staff profile branch, branch-scoped hours and appointments, approved branch time off, active shift readiness and lead time. The donor route validates branch and service, expires unpaid holds, then calls this branch-aware RPC. Integration lacks this route contract and still targets the legacy function.

**Disposition:** port the donor branch-aware route contract only after verifying its auth/session guard and query schema in the integration context. Do not keep the legacy route as a fallback. Add tests proving cross-tenant and cross-branch appointments, staff, service IDs and time-off rows cannot influence or expose slots.

### P1 — Attendance RPC still has the open-shift branch-selection defect

Live `record_workforce_time_for_salon(...)` validates the supplied branch and checks staff profile/branch assignment, but the clock-out, break-start and break-end branches select the open `staff_time_entries` row using salon and staff only, not `branch_id=p_branch`. The partial unique index `staff_time_entries_one_open_shift` is also keyed by salon and staff, so the schema intentionally permits only one open shift per salon/user, but the RPC must still verify that the selected entry belongs to the supplied branch before mutating it.

A staff member assigned to multiple branches can therefore submit an action scoped to one branch while the selected open entry belongs to another. The function currently returns no explicit branch-mismatch guard after selecting the open row.

**Disposition:** add the branch predicate to every open-entry selection and an explicit mismatch rejection before mutation; ensure break rows match the selected entry, salon, branch and staff. Preserve the one-open-shift-per-salon/user invariant unless the product explicitly changes that rule. Add cross-branch clock-out and break fault tests.

### P1 — The integration workforce API surface is incomplete

The integration branch has no `app/api/v1/salon/workforce/route.ts` or `app/api/v1/salon/workforce-schedules/route.ts` at the paths present in the donor. The donor contains the attendance action contract (clock in/out, breaks, overtime, attendance corrections, time off, tips and commission actions) and manager/admin schedule assignment routes. The integration branch therefore cannot be treated as containing the donor's workforce operational API merely because the live schema and UI-era schedule paths exist.

**Disposition:** inventory every workforce API and page before porting. Port by bounded workflow with server-side actor, capability, salon, branch and AAL checks; do not copy the large donor action union wholesale without reviewing every RPC's authorization and side effects.

### P2 — Shift scheduling constraints conflict with multi-branch schedule expectations

Live `workforce_schedules` has a unique index on `(salon_id,user_id,weekday)` and an exclusion constraint preventing overlapping shifts for the same user and weekday across the salon. The donor route reports an existing weekday shift as a conflict and instructs the admin to remove it before assigning another branch/time. This enforces one shift per person per weekday, not multiple split shifts.

Separately, `staff_hours` has primary key `(staff_id,weekday)`, with salon/branch columns and a tenant-branch FK. This also prevents multiple branch-specific hours rows for the same stylist/day. It is a legacy single-hours-row model and must not be assumed to support split shifts or multi-branch availability.

**Disposition:** treat current constraints as deliberate compatibility limits, not bugs to bypass. Before adding split shifts or multi-branch working days, approve the business rule and design a new schedule model/migration with date-effective shifts, overlap prevention, branch assignment, overnight-shift semantics and backfill strategy.

### P2 — Donor clock-in route pre-check and database schedule authority are not identical

Donor `workforce/route.ts` pre-checks manager/receptionist schedule using `workforce_schedules` and the submitted branch. The live `record_workforce_time_for_salon` function's early-start check reads `staff_hours` for the stylist/branch/day and uses a separate early-start request transition. The route and RPC therefore rely on different schedule sources for different role groups. That may be intended, but it needs an explicit role-specific policy and a single authoritative schedule contract. The route's weekday/time comparison is a JavaScript-side check; the database must remain authoritative against races and direct RPC calls.

**Disposition:** define role-specific schedule sources, then enforce the same rule inside the database function. Keep the route check as a user-friendly preflight only.

### P2 — Salon slot engine has remaining policy/contract differences from donor

The live `get_slots_for_salon` function is branch-aware and includes approved time off, active appointment states and readiness. It does not visibly incorporate all potential buffers, stylist-specific date exceptions or a durable slot hold in the function itself. Slot display is advisory; the booking/hold RPC must revalidate under transaction locks and enforce the same effective busy interval. The integration route does not yet call this function.

**Disposition:** establish one authoritative availability calculation for discovery and booking, with transaction-time revalidation and hold uniqueness. Explicitly decide whether service buffers, branch closures, staff exceptions and appointment state transitions are represented in the slot engine.

### Positive independent-marketplace controls in live schema

- `compute_independent_booking_slots_core` is shared by authenticated booking and public discovery; public preview returns only service IDs and at most three candidate starts.
- It filters to published profiles/services and active independent provider accounts; checks professional timezone validity, past dates, availability rules/custom-hours exceptions, approved time off, active appointments and unexpired slot holds.
- Hold creation requires an authenticated active customer, uses a per-professional advisory transaction lock, checks idempotency key reuse, re-computes the slot and relies on exclusion conflicts to reject concurrent collisions.
- The public preview function is SECURITY DEFINER with a fixed empty search path and bounded service list/date horizon; it filters discoverability and active owner profile in the live definition.
- These marketplace functions and migrations are already represented in the live ledger. Do not replay them.

### P2 — Scheduled auto-clockout exists but no matching active cron job was returned

The live `auto_clock_out_scheduled_staff_shifts()` function is SECURITY DEFINER. It uses branch-specific schedule/hours, defers closure for active appointments, closes an open break, updates the time entry, and writes notification and audit rows. The cron query for this function/workforce returned no rows. The function's presence does not prove it runs automatically.

**Disposition:** keep scheduled auto-clockout operationally unclaimed until scheduler ownership, frequency, failure alerting, idempotency and branch-local time semantics are approved. Do not create a cron job as part of this reconciliation.

## Migration ledger

The live ledger already contains the workforce/availability families, including attendance and overtime integrity, Phase A booking/clockout availability, Phase D workforce attendance roles, early-start/break policy, multi-role schedules, independent professional availability, independent booking slot/confirmation RPCs, date-specific availability, public slot preview, preview efficiency and active-appointment clockout/early-start guards.

The presence of ledger entries and live objects means this report does not authorize replaying donor migration files. Reconcile source filenames and live definitions individually before any future migration decision.

## Required remediation order

1. Replace the integration legacy salon slot route with a branch-aware, tenant-scoped route and tests.
2. Correct the live attendance function's branch binding in a new forward-only migration after separate DB-write approval; first prepare and review the SQL patch and verification query without applying it.
3. Recover and review the missing workforce API contracts; port attendance, time off, schedule and commission actions in separately testable slices.
4. Decide whether one shift per weekday and one staff-hours row per weekday are acceptable product constraints; do not silently loosen them.
5. Unify database-authoritative schedule and availability semantics, then add race/fault tests for slot holds, time-off overlap, shift readiness and appointment state.
6. Separately approve scheduler setup for auto-clockout only after an operational runbook and monitoring exist.

## Safety and release boundary

- Read-only live database inspection only; no data or schema writes.
- No migration applied or replayed.
- No cron job created or modified.
- No M-Pesa/Daraja action, production deployment or merge to `main`.
- No test/build/typecheck/browser acceptance claimed.
