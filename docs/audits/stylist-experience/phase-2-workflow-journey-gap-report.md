# Lilland Stylist Studio — Phase 2 Workflow & Journey Gap Report

**Audit date:** 2027-01-02  
**Repository:** `allankiptanui/salon`  
**Baseline:** `integration/full-reconciliation` @ `e42d7ee0d545661f28b459c911ad840ccae609b9`  
**Audit branch:** `stylist-recon-phase-2`  
**Phase:** 2 — User Journey & Workflow Audit  
**Execution mode:** Remote GitHub source inspection + read-only live Supabase catalog/function inspection  
**Application source changes:** None  
**Database writes/migrations:** None

## 1. Executive verdict

**Verdict: The stylist experience is not operationally autonomous. Phase 2 sign-off is withheld.**

The current implementation has substantial backend workflow controls for attendance, breaks, appointment status, commission accrual, and rescheduling. Those controls are not assembled into a coherent stylist service journey.

The highest-impact failure is the appointment state machine mismatch:

- The stylist UI offers `pending → confirmed`, then `confirmed → completed / no_show / cancelled`.
- The database requires `confirmed → arrived → waiting → in_service → completed`.
- The stylist UI does not offer `arrived`, `waiting`, or `in_service`.
- The visible Complete action is rejected by the database when the appointment is still confirmed.

This blocks the core service lifecycle even though the underlying RPC has sensible attendance, break, schedule, payment, ownership, and transition guards.

Other operational gaps:
- Stylist navigation points to a manager/admin-only bookings page.
- Stylists cannot open the customer profile page; that page requires manager/admin.
- Appointment notes are a generic text field; no allergy-specific profile field/table was found in the live public schema.
- Inventory products exist, but no appointment-linked product-consumption table/column or inventory-to-appointment foreign key was found.
- The stylist dashboard provides month-to-date service value, not a daily revenue/attribution view.
- Manual clock-out does not reject an open/in-service appointment, even though scheduled auto-clock-out does protect active appointments.
- Appointment status actions do not catch fetch/network exceptions, so an offline or failed request can leave the control stuck in its busy state.
- Branch scope is missing from the staff appointment RLS predicate and several privileged stylist reads. Cross-branch exposure is a policy-level defect if a same-stylist appointment exists outside their assigned branch.

## 2. Evidence boundary

### Verified from application source

- Stylist navigation, route guards, page queries, API request validation, client action components, and existing Vitest/Playwright configuration were inspected on the integration baseline.
- The relevant appointment and workforce route implementations were inspected.
- The existing E2E test inventory contains only anonymous marketplace and mocked professional-application specs. Playwright configuration explicitly matches only `*.anonymous.spec.mjs` and `*.mocked.spec.mjs`; there is no authenticated stylist journey spec.

### Verified from live Supabase, read-only

Project: `lilland-salon` (`tqcrorcnawcdlvscztfr`).

- Appointment status, attendance, break, attendance-correction, missed-clock-in, rescheduling, commission-accrual and break-readiness function definitions were read from the live catalog.
- Relevant RLS flags, policies, constraints, appointment columns, consent columns, and appointment-linked inventory columns were inspected.
- Workforce tables including `staff_time_entries`, `staff_time_breaks`, attendance correction requests, missed clock-in requests, break return/correction requests, overtime, time-off and commission ledger have RLS enabled and no direct table policies. This is fail-closed for direct authenticated table access; the app accesses these records through privileged server-side queries and RPCs.
- The appointments SELECT policy allows a staff member to read rows where `staff_id = auth.uid()` and the user has an active staff membership in the salon. That staff branch does not check `branch_id` against the active staff branch assignment.
- Relevant SECURITY DEFINER workforce/status RPCs are not executable by `anon` or `authenticated`; application API routes invoke them through the server's administrative client after resolving the verified session.
- The live appointment table has an exclusion constraint preventing overlapping active appointments for a stylist. The reschedule RPC and appointment status RPC both lock the appointment row with `FOR UPDATE`.
- The commission accrual trigger creates commission ledger entries when an appointment transitions to completed, provided a matching active commission rule exists.

### Not browser-executed

No authenticated stylist browser journey was executed in this run. No screenshots, viewport observations, live button clicks, browser network throttling, expired-cookie recovery, or authenticated cross-role browser requests are claimed as passed. The project connections permit remote repository and Supabase inspection, but did not expose an interactive authenticated browser/session control surface in this execution.

Therefore the matrix below distinguishes **source/database contract verification** from **runtime scenario execution**. A source-level pass is not represented as an end-to-end browser pass.

## 3. End-to-end journey assessment

| Journey stage | Current product behaviour | Verdict |
|---|---|---|
| Login | Session resolution uses verified Supabase claims, rejects suspended/deleted profiles, and resolves active salon membership. Runtime login and refresh-token recovery not exercised. | Friction / Partial |
| Dashboard overview | Stylist sees today's appointment count, pending confirmations, completed appointments this month, and month-to-date service value. No clock-in control is presented on the dashboard. | Friction / Partial |
| Clock-in | Workforce page exposes clock-in; API derives actor/salon from session and branch from session scope; RPC locks and prevents duplicate scheduled-day clock-ins. RPC does not require a schedule row to exist before accepting clock-in. | Friction / Partial |
| Daily schedule | Schedule lists customer name/phone, service, appointment note, status and price. Privileged query filters by staff ID/date but not explicit salon/branch. | Security Fail — branch scope |
| Customer profile and notes | Schedule shows only appointment `notes`. Customer detail route is manager/admin-only; staff navigation has no customer directory. No allergy-specific field/table found. | Broken |
| Arrival confirmation | Staff status controls do not offer `arrived` or `waiting`. | Broken |
| Service start | UI does not offer `in_service`. Database requires an active shift, correct branch, no active break, active staff profile, and valid scheduled start. | Broken |
| Service progress / products used | No stylist service-progress state beyond appointment status; no appointment-linked product usage/consumption record found. | Broken |
| Service completion | UI offers Complete directly from confirmed; RPC permits completion only from in_service and requires paid status. | Broken |
| Scheduled break start/end | Workforce controls and RPC support 20/40-minute planned breaks, active-break locking, two-break/40-minute allowance, end timestamps and overrun audit. Browser execution not performed. | Friction / Partial |
| Early break return | Stylist can end their own break, then separately confirm readiness for bookings. Break-return request acceptance does not itself end the break. | Friction / Partial |
| Personal performance | Staff performance is month-to-date. Dashboard service value is based on completed appointment prices. Commission accrual is trigger-driven on completion. No daily personal revenue breakdown. | Friction / Partial |
| Clock-out | RPC prevents clock-out while a break is open. Manual clock-out does not check for an active service. Scheduled auto-clock-out does check for active appointments. | Broken |
| Final shift reconciliation | No single stylist end-of-day reconciliation view was identified; performance and attendance are separate pages. | Friction / Partial |

## 4. Journey & scenario execution matrix

**Status definitions:** Pass = behaviour and required authorization verified; Friction / Partial = only part of the journey or source/database contract verified; Broken = product path cannot complete or state contracts conflict; Security Fail = authorization policy does not enforce the required boundary.

| Step / scenario | Stylist A — normal day | Stylist B — changes / exceptions | Stylist C — permissions / resilience | State transition and downstream data impact |
|---|---|---|---|---|
| Login / session | Friction / Partial | Friction / Partial | Friction / Partial | Verified session derives identity from Supabase claims and active membership. Expired-session browser recovery not exercised. |
| Dashboard | Friction / Partial | Friction / Partial | Friction / Partial | Month-to-date service value and daily appointment counts are read server-side. No clock-in action on dashboard. |
| Clock-in | Friction / Partial | Friction / Partial | Friction / Partial | `record_workforce_time_for_salon` locks the shift row and validates self-identity, membership and branch. Duplicate same-day clock-in is guarded by advisory lock/trigger. Missing schedule is not rejected at clock-in but later blocks service start. |
| Schedule check | Security Fail | Security Fail | Security Fail | Staff schedule query omits explicit salon/branch filters; staff appointment RLS predicate has no branch assignment test. No cross-branch data was live-exfiltrated in this audit. |
| Customer profile / notes | Broken | Broken | Broken | Stylist sees appointment notes only; customer detail page is manager/admin-only. No allergy schema field/table found. |
| Arrival | Broken | Broken | Broken | UI lacks arrived/waiting actions; API/RPC transition model expects them. |
| Start / progress | Broken | Broken | Broken | UI lacks in_service. RPC has meaningful clock-in/break/schedule checks, but no reachable primary UI action. |
| Products used | Broken | Broken | Broken | No appointment-linked inventory consumption record was found. Inventory catalogue/stock does not establish which products were consumed for a service. |
| Completion | Broken | Broken | Broken | UI sends completed from confirmed; RPC rejects because only in_service → completed is legal. Payment must also be paid. |
| Break start/end | Friction / Partial | Friction / Partial | Friction / Partial | RPC locks open shift and break, limits planned breaks, and records overrun. Duplicate attempts should conflict rather than create a second active break; not race-tested in browser. |
| Early return | Friction / Partial | Friction / Partial | Friction / Partial | Stylist can end break; readiness confirmation is a separate required action before booking readiness is restored. |
| Performance / attribution | Friction / Partial | Friction / Partial | Friction / Partial | Completion trigger creates commission ledger rows where an active rule applies. Staff UI reports month-to-date, not daily; the completion path is currently unreachable from visible status actions. |
| Clock-out | Broken | Broken | Friction / Partial | Open-break guard exists; active-service guard is absent in manual clock-out RPC. No end-of-day browser run. |
| Customer cancels mid-day | Friction / Partial | Friction / Partial | — | Customer cancellation is constrained by status and cancellation window. Stylist can cancel own pending/confirmed appointment, but no browser race was executed. |
| Reception reschedules | — | Friction / Partial | — | Reschedule RPC locks appointment and rejects after service has started; status RPC also locks row. UI does not live-refresh an already-open schedule when another user reschedules. |
| Walk-in assignment | — | Friction / Partial | — | Walk-in creation is receptionist/manager/admin-only. Stylist depends on reception assigning the walk-in to their schedule; no self-claim flow identified. |
| Early break return after schedule change | — | Friction / Partial | — | Break end and readiness are separate. Manager/receptionist can request return; stylist accepts/declines, then ends break. |
| Attendance correction | — | Friction / Partial | Friction / Partial | Staff may submit only their own correction with reason >= 8 characters. Manager/admin reviews; RPC rejects self-review and locks request. Browser submission/review not executed. |
| Missed/no-show | — | Friction / Partial | — | Confirmed appointments may be marked no-show only once start time has passed; database rejects early no-show. |
| Other stylist attendance | — | — | Friction / Partial | Workforce page scopes staff reads to own staff ID/branch; workforce tables have RLS enabled with no direct authenticated policies. Server/API negative request not executed. |
| Own correction approval | — | — | Friction / Partial | API restricts review to management; RPC additionally rejects `p_actor = staff_id`. This is a verified server/RPC guard, not a live attack test. |
| Other branch schedule / financial data | — | — | **Security Fail** | Appointment RLS staff predicate omits branch assignment; schedule/history and performance appointment reads also omit explicit staff branch filtering. |
| Management financial reports | — | — | Friction / Partial | Management reports are role-guarded; staff performance is restricted to the current staff identity. Commission ledger direct reads fail closed under RLS. No authenticated browser attack test. |
| Duplicate clicks | Friction / Partial | Friction / Partial | Friction / Partial | Clock-in uses advisory lock/duplicate-day guard; break and status transitions use row locks/state validation; correction requests reject a second pending request. No idempotency contract or race harness was exercised for appointment status. |
| Concurrent receptionist edit vs service start | — | Friction / Partial | Friction / Partial | Reschedule and status RPCs both lock appointment row; reschedule rejects if service started. Database serialization appears sound; browser ordering/stale-state behaviour untested. |
| Slow/offline network | Friction / Partial | Friction / Partial | Broken for appointment status control | Workforce and correction forms catch network errors. `StatusActions.run` has no try/catch/finally, so fetch rejection can leave `busy=true` and controls disabled. |
| Expired session recovery | Friction / Partial | Friction / Partial | Friction / Partial | API returns 401 when session cannot be resolved. UI/browser redirect and recovery path not exercised. |

## 5. Workflow & journey gap log

### WFL-001 — Stylist appointment controls diverge from the database state machine

- **Scenario & stage:** Stylist A — Arrival → Service start → Completion.
- **Severity:** Critical.
- **Trigger / reproduction:** Open a stylist schedule containing a confirmed appointment whose start time has passed. Inspect the available actions. The UI offers Complete, No-show and Cancel; it does not offer Arrived, Waiting or Start service.
- **Actual system behaviour:** `lib/salon/staff.ts::nextActions` exposes `confirmed → completed`. The live `set_appointment_status_for_salon` RPC permits `confirmed → arrived → waiting → in_service → completed`. A direct Complete request while still confirmed is rejected as `invalid_transition`; generic `dbFail` maps unregistered database exceptions to HTTP 500.
- **Expected product behaviour:** A single explicit service lifecycle with server-authoritative state transitions: Confirm (where permitted) → Arrived → Waiting → Start service → Complete. Each action must be visible only when legal and must show the resulting state.
- **Root cause / fix direction:** UI action helper was authored as a simplified status list and its unit test codifies the incorrect confirmed-to-completed shortcut. Align the UI state machine to the RPC contract; do not weaken the RPC.
- **Acceptance criteria:** Each legal transition is reachable from the stylist UI; illegal transitions are absent or rejected with typed 409 responses; two concurrent transition requests produce one committed transition; appointment timeline/audit events reflect every state change.

### WFL-002 — Stylist cannot access the customer profile or structured allergy information

- **Scenario & stage:** Stylist A — Customer profile and notes review.
- **Severity:** High.
- **Trigger / reproduction:** From the stylist schedule, try to open the customer record and inspect profile notes/allergies.
- **Actual system behaviour:** Schedule displays customer name, phone and generic appointment `notes`; staff navigation has no customer directory. `app/app/[role]/customers/[id]/page.tsx` requires manager/admin. Live `appointments` and `profiles` schema has no allergy-specific column, and no allergy table was found. `appointment_consent_records` stores consent metadata, not allergy/contraindication data.
- **Expected product behaviour:** Stylist can access the minimum necessary customer profile for an appointment they are assigned to, including structured allergies, sensitivities, contraindications, preferences and relevant historical service notes, with privacy boundaries and audit logging.
- **Root cause / fix direction:** Customer CRM is management-scoped and appointment notes are being used as an unstructured substitute for service-safety data.
- **Acceptance criteria:** Assigned stylist can read only the customer information needed for their appointment; another stylist/branch cannot access it; allergies are structured, timestamped and visible before service start; sensitive edits are permissioned and audited.

### WFL-003 — No appointment-linked product consumption workflow

- **Scenario & stage:** Stylist A — Service execution / Products used.
- **Severity:** High.
- **Trigger / reproduction:** Start a service and attempt to record products/quantities consumed against the appointment.
- **Actual system behaviour:** Inventory catalogue and inventory movement tables exist, but the live schema scan found no appointment-linked product-consumption table/column or inventory foreign key to `appointments`. No stylist service-execution component was identified that captures products used per appointment.
- **Expected product behaviour:** Stylist records product/variant, quantity, unit, optional waste/reason and service association during execution; inventory is decremented atomically and the appointment retains an immutable consumption record.
- **Root cause / fix direction:** Inventory operations and appointment execution are separate domains without a service-consumption bridge.
- **Acceptance criteria:** Product consumption is tied to appointment, stylist, branch and service; concurrent consumption cannot overspend stock; retries are idempotent; corrections/waste are audited; completion cannot silently lose required product records.

### WFL-004 — Cross-branch appointment read boundary is incomplete

- **Scenario & stage:** Stylist C — Attempts to view another branch's schedule / performance.
- **Severity:** Critical — Security.
- **Trigger / reproduction:** With a staff identity, attempt to query appointments assigned to that same staff identity at a branch other than the staff profile's active branch.
- **Actual system behaviour:** Live appointment SELECT RLS policy's staff clause checks `staff_id = auth.uid()` and active staff membership but does not require `branch_id` to be in an active branch assignment. The appointment composite FK verifies salon/staff identity but does not enforce branch equality with `staff_profiles.branch_id`. The stylist schedule/history privileged reads filter by staff ID without explicit branch predicate. The staff performance appointment query and tip query also omit explicit branch filtering for the staff role.
- **Expected product behaviour:** All stylist reads are scoped by `salon_id`, active staff membership, and the exact assigned branch. Direct PostgREST queries and server routes must enforce the same boundary.
- **Root cause / fix direction:** Branch authorization is enforced inconsistently at page level and is absent from the staff branch of the appointments RLS policy; privileged queries bypass RLS and must carry their own predicates.
- **Acceptance criteria:** A staff account cannot read another branch's appointment, customer, attendance, tip, commission or performance records via UI, API or direct authenticated PostgREST. Add negative tests using the same staff ID with a deliberately cross-branch appointment fixture. Confirm database constraints reject mismatched appointment/staff branch assignment where that is the intended data model.

### WFL-005 — Manual clock-out can close a shift while a service is active

- **Scenario & stage:** Stylist A — Clock-out; Stylist B — mid-day service extension.
- **Severity:** High.
- **Trigger / reproduction:** With an open attendance entry and an appointment in `in_service`, submit `clock_out` to `/api/v1/salon/workforce`.
- **Actual system behaviour:** `record_workforce_time_for_salon` locks the open time entry and rejects clock-out if a break is active, but the manual `clock_out` branch does not query active appointments before setting `clock_out_at = now()`. The separate scheduled auto-clock-out function does explicitly defer clock-out while an appointment is active.
- **Expected product behaviour:** Manual clock-out must be rejected while an appointment is in service or another active service obligation exists, unless a manager-authorized handover/transfer closes the service responsibility.
- **Root cause / fix direction:** Manual and scheduled clock-out paths have inconsistent active-appointment guards.
- **Acceptance criteria:** Clock-out returns 409 while a service is active; the stylist receives the appointment requiring completion/transfer; once the service is completed or formally transferred, clock-out succeeds exactly once.

### WFL-006 — Appointment status controls can become permanently busy after a network failure

- **Scenario & stage:** Stylist C — Offline / slow network / duplicate-click resilience.
- **Severity:** Medium.
- **Trigger / reproduction:** Click a status action and interrupt the network or force fetch to reject before a response is received.
- **Actual system behaviour:** `components/status-actions.tsx::run` sets `busy=true`, awaits fetch, then sets `busy=false`; there is no try/catch/finally. A rejected fetch bypasses the reset and leaves the control disabled for the mounted component.
- **Expected product behaviour:** The control always returns to an actionable state after success, server rejection, timeout or network failure. If commit outcome is ambiguous, the UI must reconcile current appointment state before allowing a retry.
- **Root cause / fix direction:** Missing exception-safe request lifecycle in the appointment action component.
- **Acceptance criteria:** Simulated offline, timeout, 401, 409 and 500 responses never leave the control permanently disabled; retry does not duplicate a state transition; stale state is reconciled from the server.

### WFL-007 — Clock-in can succeed without a schedule that service-start requires

- **Scenario & stage:** Stylist A — Clock-in → Service start.
- **Severity:** High.
- **Trigger / reproduction:** Use a staff member/branch/day with no `staff_hours` row. Clock in, then attempt to start an assigned appointment.
- **Actual system behaviour:** `record_workforce_time_for_salon` only applies the early-start check when a schedule row exists; it does not reject a missing schedule. `set_appointment_status_for_salon` explicitly rejects service start with `stylist_schedule_missing` when no schedule row exists.
- **Expected product behaviour:** Either clock-in must require a valid schedule, or the system must create an explicit authorized exception that also permits service start and is auditable.
- **Root cause / fix direction:** Attendance and appointment-start rules disagree about whether a schedule is mandatory.
- **Acceptance criteria:** A stylist cannot enter an unusable clocked-in state; valid schedule/early-start exceptions work end-to-end; error messages identify the corrective action.

### WFL-008 — Confirmation action ignores the deposit requirement

- **Scenario & stage:** Stylist A — Review pending appointment / confirm.
- **Severity:** Medium.
- **Trigger / reproduction:** Open a pending appointment whose `payment_status = unpaid` and click Confirm.
- **Actual system behaviour:** `nextActions` exposes Confirm for every pending appointment. The status RPC rejects `pending → confirmed` when payment status is unpaid with `deposit_required`.
- **Expected product behaviour:** The stylist sees the payment/hold state and a permitted action. The UI must not offer a confirmation action the server is guaranteed to reject.
- **Root cause / fix direction:** Client action eligibility does not incorporate the appointment payment state.
- **Acceptance criteria:** Unpaid pending bookings cannot present a misleading Confirm action; paid/deposit-paid bookings can be confirmed where policy allows; expired holds show a clear recovery path.

### WFL-009 — Performance is monthly, not a daily service/revenue closeout

- **Scenario & stage:** Stylist A — Personal performance check.
- **Severity:** Medium.
- **Trigger / reproduction:** Open My performance after completing a service and look for today's service value, completed count, commission and tips.
- **Actual system behaviour:** Staff dashboard shows today's appointment counts plus completed count/service value for the current month. Performance page is current-month scoped. Commission accrual is trigger-driven on completed status when an applicable rule exists. No dedicated daily personal revenue summary was found.
- **Expected product behaviour:** Stylist can inspect today's completed services, attributable service value, accrued commission, tips, cancellations/no-shows and attendance time without accessing team/management financial data.
- **Root cause / fix direction:** Existing performance page is a monthly analytics report, not an operational daily closeout.
- **Acceptance criteria:** Daily and month-to-date figures are clearly separated; totals reconcile to completed appointments and commission ledger; cancelled/no-show appointments do not inflate completed service value; data refreshes after state changes without manual reload.

### WFL-010 — Reception-only walk-in creation creates an operational handoff

- **Scenario & stage:** Stylist B — Walk-in assignment.
- **Severity:** Medium.
- **Trigger / reproduction:** During an unplanned walk-in, try to view/claim or accept the walk-in from the stylist workspace.
- **Actual system behaviour:** `/app/[role]/walk-ins` requires receptionist, manager or admin. Staff navigation does not expose walk-ins or the arrivals workspace. A receptionist/manager must create and assign the appointment before it appears in the stylist schedule.
- **Expected product behaviour:** Preserve reception control over customer identity, pricing and payment, but give the stylist a clear incoming assignment/acceptance handoff and live schedule update.
- **Root cause / fix direction:** Walk-in intake is a reception workflow with no stylist-facing assignment notification/acknowledgement contract.
- **Acceptance criteria:** Reception can assign a walk-in to an eligible stylist; the stylist receives a visible, current assignment; double assignment and overlapping slots are rejected; payment/consent rules remain enforced.

### WFL-011 — Reception cannot reschedule, and the open stylist schedule can go stale

- **Scenario & stage:** Stylist B / C — Receptionist reschedules while stylist is viewing or starting service.
- **Severity:** High.
- **Trigger / reproduction:** Submit a reschedule through `/api/v1/salon/appointments/[id]/reschedule` using a receptionist session; then repeat with an authorized manager while the stylist schedule is open.
- **Actual system behaviour:** The route delegates to `reschedule_appointment_for_salon`. The live RPC authorizes customer self-service, branch manager, owner and admin; it does not authorize receptionist. Reception therefore receives a forbidden database result before any reschedule occurs. For authorized actors, the RPC locks the appointment row and rejects rescheduling when status is not pending/confirmed or service has started; `set_appointment_status_for_salon` also locks the same row. The stylist schedule page has no periodic refresh/realtime subscription and can continue displaying the old time until navigation/refresh.
- **Expected product behaviour:** Receptionists must be able to perform the specific appointment reschedule operations delegated to their role and assigned branch, while manager approval remains required only for explicitly high-risk changes. Preserve row-lock serialization and notify/refresh the stylist schedule.
- **Root cause / fix direction:** The API route accepts the receptionist session but the database RPC role matrix omits receptionist; separately, database concurrency is stronger than the client freshness model.
- **Acceptance criteria:** Authorized receptionist reschedule succeeds only within assigned branch and policy; out-of-branch and unauthorized changes fail at RPC; if reschedule wins, stylist sees the new time before acting; if service start wins, reschedule returns a conflict; no stale action can start the wrong appointment; notification and audit trail identify the actor/change.

### WFL-012 — No authenticated stylist browser acceptance suite

- **Scenario & stage:** All — repeatable release acceptance.
- **Severity:** High.
- **Trigger / reproduction:** Inspect `playwright.config.mjs` and `tests/e2e`.
- **Actual system behaviour:** Playwright test matching is limited to anonymous and mocked specs. Current E2E files cover anonymous marketplace and mocked professional-application lifecycle, not an authenticated stylist shift. No real stylist browser execution evidence is available in this audit.
- **Expected product behaviour:** A repeatable authenticated journey covering the full shift and negative authorization/resilience scenarios.
- **Root cause / fix direction:** E2E environment is deliberately configured with an unreachable local Supabase URL and anonymous-only/mocked test modes.
- **Acceptance criteria:** Secure test identities and isolated data; authenticated A/B/C flows; screenshots/traces on failure; desktop/mobile; slow/offline network; expired session; cross-role/branch negative requests; race/double-submit tests.

## 6. Scenario-specific conclusions

### Stylist A — Normal working day

**Cannot complete the requested working day in the current stylist UI.** Clock-in and break controls have server-side workflows, but the service journey is blocked by missing appointment transitions. Customer profile/allergy review and appointment-linked product consumption are also unavailable. Performance is month-to-date rather than a daily service closeout. Manual clock-out needs an active-service guard.

### Stylist B — Unexpected operational changes

- **Customer cancellation:** The appointment RPC permits a stylist to cancel their own pending/confirmed booking. Customer cancellation is subject to the configured cancellation window and valid status.
- **Reschedule:** The RPC serializes the change and refuses it after service start, but it authorizes customer, manager and owner/admin actors—not receptionist. A receptionist attempt is rejected by the RPC before the concurrency path. The stylist's already-open schedule may remain stale.
- **Walk-in:** Reception/management owns walk-in creation. Stylist autonomy depends on a reliable assignment handoff.
- **Early break return:** Supported as a two-step operation: end break, then confirm readiness. A request from reception/management does not end the break automatically.
- **Attendance correction:** Staff can request a correction for their own entry with a mandatory reason. Management reviews it; the RPC prevents self-review.
- **No-show:** The UI offers no-show only for a started confirmed appointment, and the RPC independently rejects an early no-show.

### Stylist C — Restricted permissions and resilience

- **Other stylist attendance:** Server page query scopes staff to own staff ID; workforce tables have RLS enabled without direct authenticated policies. Source-level denial is present, but no authenticated negative request was executed.
- **Self-approval:** API permits only manager/admin review; the RPC independently rejects self-review. This is a strong defense-in-depth control.
- **Other branch schedule:** Security Fail at policy design: appointment staff SELECT predicate has no branch check, and privileged schedule/history/performance reads omit explicit branch filtering in the identified paths.
- **Management financial reports:** Management pages are role-guarded; staff performance is limited to the current staff identity. Commission/attendance tables deny direct authenticated reads via RLS.
- **Double-clicks:** Attendance and break operations have row/advisory locks and duplicate-state guards; status transitions serialize on the appointment row. No real concurrent request test was run.
- **Concurrent reschedule/start:** Database row locking and the reschedule status guard provide a sound serialization boundary; client freshness is incomplete.
- **Slow/offline network:** Workforce controls catch network errors; appointment status controls do not and can remain stuck busy.
- **Expired session:** API helpers return 401 when the verified session is absent. Browser redirect, token refresh and return-to-work recovery remain unverified.

## 7. Phase 2 sign-off and Phase 3 inputs

<badge>Sign-off withheld</badge>

Phase 2 is **not accepted as an end-to-end operational pass**. Source and live-schema workflow tracing is complete, but authenticated browser execution for Stylists A, B and C remains outstanding. Phase 3 should not treat this report as proof that the current journey is usable.

### Structural blockers Phase 3 must solve

1. **Appointment state machine first:** one coherent stylist service lifecycle with Arrived, Waiting, Start, In progress and Complete. The UI and database must share the same transition contract.
2. **Customer context at point of service:** assigned-stylist access to customer profile, structured allergy/contraindication information and relevant notes, with least-privilege access.
3. **Service execution and product consumption:** appointment-linked products/quantities and inventory effects; no silent separation between service completion and stock usage.
4. **Operational home / daily closeout:** clock-in state, today's schedule, arrival/service actions, break/readiness, today's completed work, revenue attribution and clock-out should form one continuous workspace.
5. **Concurrency-aware schedule:** real-time or reliable refresh/notification when reception cancels, reschedules or assigns a walk-in; stale actions must return a conflict and reconcile.
6. **Attendance/service consistency:** manual clock-out must not strand an active service; clock-in and service-start schedule requirements must agree.
7. **Branch security as a first-class invariant:** enforce active branch scope in RLS and every privileged query; do not rely on navigation hiding or client filtering.
8. **Resilient interactions:** exception-safe controls, duplicate-submit handling, explicit ambiguous-outcome reconciliation, session expiry recovery and accessible status feedback.

### Phase 3 must not do

- Do not solve the appointment state machine by relaxing database transition guards.
- Do not expose manager-only customer directories or team financial reports to stylists.
- Do not treat free-text appointment notes as an allergy/contraindication model.
- Do not deduct inventory without an immutable appointment-linked consumption record.
- Do not mark browser acceptance from source inspection or unit tests alone.

### Final disposition

- [x] Repository workflow source traced.
- [x] Live database workflow functions, RLS flags/policies and key constraints inspected read-only.
- [x] Critical UI/RPC state mismatch identified.
- [x] Reschedule serialization and commission accrual trigger inspected.
- [x] Security and resilience gaps documented.
- [ ] Stylist A authenticated browser journey executed.
- [ ] Stylist B authenticated browser journey executed.
- [ ] Stylist C cross-role/cross-branch negative requests executed.
- [ ] Double-click and concurrent-request tests executed.
- [ ] Slow/offline network and expired-session browser recovery executed.
- [ ] Desktop/mobile and keyboard acceptance captured.

**No application code, schema, live database records, migrations, environment variables or Render deployments were changed during this audit.**
