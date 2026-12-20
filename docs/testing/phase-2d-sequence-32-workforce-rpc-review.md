# Phase 2D Sequence 32 — workforce and attendance RPC review

**Scope:** Live definitions for workforce clocking, breaks, readiness, attendance corrections, time off, early starts, overtime and transfers; current API callers; uniqueness indexes.

## Findings

- Reviewed the 23 workforce/transfer RPC names exposed by the current API routes, including both overloads of `record_workforce_time_for_salon`.
- All inspected writers are SECURITY DEFINER with `search_path=public`; EXECUTE is denied to anon/authenticated and granted to service_role. The routes first obtain a verified `getSession()` identity and validate role/action/branch before calling the service-role client.
- The core clock writer checks an active salon membership, requires actor=staff for self-service attendance, validates the active branch and staff profile/manager-receptionist assignment, and locks the open time entry for clock-out/break transitions.
- Database uniqueness protects one open shift per staff/salon and one open break per time entry. Early-start requests have a unique active staff/scheduled-start key; break correction and break return requests each have one-pending-per-break constraints; missed-clock-in requests have one pending request per staff/salon.
- Break corrections and attendance corrections lock the relevant time-entry/request rows, validate time ranges and overlaps, recalculate break totals, and append audit records.
- Time-off submission locks the staff profile before checking overlaps and inserting; this serializes same-staff requests. Approval locks the request and validates active staff branch, appointment conflicts and approved time-off overlap.
- Overtime submission uses a transaction advisory lock scoped to salon/staff/time-entry and locks the time entry; actual duration is derived from schedule and breaks. Review enforces reviewer hierarchy, branch assignment for receptionist/manager and escalation to admin for higher-risk cases.
- Staff transfer review is admin/owner-only; it locks the transfer request and source staff profile, checks target branch active, open shift, future appointment and time-off conflicts before moving staff profile and hours.
- `respond_staff_break_return_for_salon`, `confirm_staff_ready_for_bookings_for_salon` and `finish_staff_overtime_for_salon` use service-role actor parameters but bind the subject row to `p_actor` (staff_id) and lock the affected records. Their current API caller separately enforces the staff role.

## Risks / follow-up

1. These functions trust `p_actor` because they are service-role-only. That is acceptable only while every caller derives it from verified session claims and no alternate untrusted caller is introduced. Keep this callsite contract explicit.
2. Some manager/receptionist checks are route-plus-RPC combined; preserve branch assignment checks in both layers for new writers.
3. No isolated test identities are available, so cross-branch denial, reviewer hierarchy and concurrent attendance acceptance remain unproven by authenticated E2E.

## Enforcement boundary

All attendance, break, readiness, time-off, overtime, correction, transfer and payroll evidence operations are protected workforce obligations. They must remain baseline and available during any subscription delinquency or rollout. Do not gate clock-out, break completion, correction, approval, transfer completion or payroll evidence recovery.

**Outcome:** No live defect requiring immediate schema change was confirmed in this sequence. Audit only; no SQL, grants, RLS, function, trigger, data or application code changed.
