# Phase 2D Sequence 53 — scheduled workforce clock-out and early-start integrity

**Branch:** `feature/independent-marketplace-booking`  
**Supabase project:** existing Lilland Salon (`tqcrorcnawcdlvscztfr`)  
**Migration applied:** `20261220122302_workforce_active_appointment_clockout_and_early_start_guards_v1`

## Findings

### Scheduled auto-clockout could close an active service

The active `lilland-scheduled-shift-auto-clockout` cron job runs every minute. Its function previously closed open staff time entries at scheduled shift end without checking whether an appointment was still in service or a confirmed appointment was currently underway. It also always recorded the scheduled end, which could understate actual service overtime.

### Approved early-start transition did not revalidate staff status

The active `lilland-early-start-transition` cron job also runs every minute. An early-start request could be approved while the staff member and branch were active, then the staff profile, salon membership or branch could be deactivated before the scheduled transition. The worker previously inserted a time entry without rechecking those conditions.

## Remediation applied

### Auto-clockout

- The worker now skips clock-out while a staff member has an in-service appointment without a service end, a service-started appointment without a service end, or a confirmed appointment currently underway.
- Once no active appointment remains, it computes the actual clock-out as the later of scheduled shift end and the latest completed service end (falling back to the appointment's scheduled end for completed/no-show/elapsed confirmed appointments).
- Open break records and the staff time entry use that computed clock-out.
- Audit metadata now records scheduled end, actual clock-out and overtime minutes.
- Existing shift row lock, break accounting, notification and audit behavior remain.

### Early-start transition

- Before creating a time entry, the worker locks and revalidates the staff profile, salon membership, staff profile/branch assignment and branch.
- The actor must still have an active profile, active `staff` salon membership, active staff profile assigned to the request branch, and an active branch.
- If any condition is no longer true, the request moves to `needs_review`, a reason is recorded, and a blocked-transition audit event is written. No time entry is created.
- The existing open-shift conflict path now also records a review note and audit event.
- The worker retains `FOR UPDATE SKIP LOCKED` request processing and the existing transactional time-entry/audit behavior.

Both functions remain SECURITY DEFINER with an empty search path. Existing cron jobs and their every-minute schedules remain active.

## Live verification

- Migration history records `20261220122302`.
- Both functions compile and remain SECURITY DEFINER with `search_path=''`.
- anon/authenticated EXECUTE remain false; service_role EXECUTE remains true.
- Both cron jobs remain active; no schedule change.
- Both workers were invoked inside a rollback-only database subtransaction. The probe rolled back all writes.
- One existing open shift remained open after the rollback probe; no approved untransitioned early-start request was present.
- No staff time entry, appointment, break, notification, audit row or payroll evidence was changed by the probe.

## Acceptance limits

- Source-contract tests were added; CI run #3539 passed dependency audit, type check, lint, unit tests, production build and anonymous/mock browser acceptance.
- No isolated staff identity with a live appointment, inactive membership or deactivated branch was available for authenticated/cron E2E acceptance.
- The active cron jobs remain enabled; no external messages were sent by the rollback-only probe.
- No deployment, merge, M-Pesa activation or subscription enforcement occurred.

**Result:** Scheduled clock-out now preserves active services and records their actual end, while early-start transition independently revalidates staff and branch eligibility.
