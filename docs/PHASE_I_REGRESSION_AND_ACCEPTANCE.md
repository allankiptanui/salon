# Phase I — Regression and Acceptance Gate

**Target branch:** `phase-2-payment-completion`  
**Merge/deployment:** Not approved; no merge or deployment performed  
**M-Pesa:** Disabled  
**Email verification / SMS OTP:** On hold

## Automated verification

The latest fully completed CI run on commit `e9fa1aad` passed the high-severity dependency audit, TypeScript, ESLint, unit tests and production build.

The branch commit `502c329b` passed CI, including the high-severity dependency audit, TypeScript, ESLint, unit tests and production build. The workforce integrity migration added after that run requires a fresh CI run on the new branch head.

Earlier CI failures were traced to the invalid `owner` session-role comparison in the staff-transfer route and missing active-shift props on the hours page. Both were corrected. Do not disregard the failed historical runs; the current head must have its own successful workflow.

## Read-only Supabase verification

The existing Supabase project received the approved Phase E/F/G migrations; schema, function privileges and migration ledger were then verified with read-only queries.

Verified:

- Queue transition RPC exists; only `service_role` can execute it.
- Overtime review RPC exists; only `service_role` can execute it.
- Staff transfer request/review RPCs exist; only `service_role` can execute them.
- `staff_transfer_requests` has RLS enabled and direct browser-role SELECT denied.
- Incident detail columns exist on `manager_requests`; RLS is enabled, browser-role SELECT is denied and service-role SELECT is allowed.
- M-Pesa feature flag is `false`; the STK endpoint returns HTTP 503 before creating a payment or calling Safaricom.

The migration ledger currently contains 76 records through `20261207172139`, including `atomic_manager_request_audit`. Several recorded version timestamps differ from source filename prefixes; the mapping is documented in `PHASE_2_DATABASE_MIGRATION_RECONCILIATION.md`. Do not rename or replay migrations to align timestamps without confirming the existing tooling's behavior.

## Scope and regression boundaries

- Changes are confined to `phase-2-payment-completion`.
- No merge was performed.
- No production deployment or promotion was triggered.
- The existing Supabase database schema was changed by the approved workforce integrity migration in addition to the earlier Phase E/F/G migrations; no Supabase settings, credentials or secrets were changed.
- The existing Supabase project and free-tier resources are retained.
- M-Pesa remains disabled; callback handling is retained only for safe reconciliation of legacy attempts.
- Email ownership verification and SMS OTP are not active. Temporary email/password signup does not prove email ownership.
- No offline mode is claimed.
- External email/SMS/WhatsApp delivery remains dependent on provider/domain configuration.

## Manual acceptance still required

The repository and CI cannot prove actual browser usability or physical salon operations. Complete the following before approving the phase:

1. Run the application locally and sign in separately as customer, receptionist, staff, manager and admin.
2. Test desktop, tablet and mobile layouts, including 320px width and 200% zoom.
3. Complete the full customer journey: registration, family booking, pricing, deposit instructions, appointment status, reschedule, cancellation, waitlist and review.
4. Complete the reception journey: walk-in, existing-customer match, QR scan, queue call, appointment offer, slot hold, cash deposit, receipt and end-of-day drawer reconciliation.
5. Complete staff schedule, clock-in/out, break, overtime, time-off, attendance correction submission/review, missed clock-in reporting/manager verification, actual service duration and transfer acceptance.
6. Complete manager branch operations, incident escalation, incident resolution, cash reconciliation and staff exceptions.
7. Complete admin branch oversight, user/role controls, transfer approval, incident assignment, escalated overtime and reporting.
8. Test concurrent actions from two browser sessions for booking, queue transitions, cash posting, refunds, overtime review and incident updates.
9. Test network interruption during every money/state-changing workflow; retry manager-request submission with the same key and confirm exactly one request, audit entry and notification set are created. Reuse a key with altered details and confirm HTTP 409.
10. Complete keyboard-only and screen-reader checks for navigation, calendars, dialogs, forms, toasts, tables and charts.
11. Verify external notifications only when providers and domains are intentionally configured.
12. Keep M-Pesa provider acceptance as a separate final phase after the cash and booking lifecycle has passed.

## Known remaining limitations

- Staff can submit attendance correction requests against an existing time entry; managers can approve or decline requests within their assigned branches. Approval updates the time entry and writes the audit record in the same database transaction; the staff member and relevant managers receive notifications. A pending request blocks duplicate requests for the same shift.
- Missed clock-ins are handled through a separate request ledger. Staff can claim an actual start time and optional end time within the previous seven days, with a reason. A manager/admin must verify and approve; approval creates the attendance entry and audit record transactionally. Requests cannot overlap existing attendance, only one pending request per staff member is allowed, self-approval is blocked, and rejection requires a reason. Open-shift claims create an open attendance entry so the staff member can clock out normally after approval.
- Attendance writes now pass through a database overlap guard. It serializes concurrent changes per staff member and rejects overlapping closed or open intervals, including manager corrections that previously could bypass the request-level overlap check.
- Overtime actual minutes are reconciled automatically when an attendance interval or recorded break changes. The calculation uses the applicable `Africa/Nairobi` scheduled finish and subtracts only the portion of recorded breaks overlapping overtime. Open shifts retain `actual_minutes = null`; if corrected/recorded actual overtime exceeds the request, pending or approved requests are escalated to `needs_admin_approval` rather than remaining incorrectly approved.
- Manager request submission and triage use transactional RPCs for state, audit and notification writes; migrations are applied and RPC privileges were verified.
- Manager request submission now requires a client UUID idempotency key. The key is retained after a network failure and reused for retry; reusing the same key with different request details is rejected. A unique database constraint serializes simultaneous retries, and the stored request response is replayed without duplicate audit entries or notifications.
- The `manager_request_idempotency` table has RLS enabled, no direct `anon`/`authenticated` access, and service-role-only access. Its RPC is also service-role-only.
- Some workforce ledger notifications/audit writes are best-effort after the primary status update.
- Reports intentionally cap each dataset at 10,000 rows and suppress authoritative totals when truncated.
- Visual and assistive-technology acceptance remains manual.
- Physical QR scanning, real printer output and cash till reconciliation require salon-floor testing.

## Release decision

**Not ready for production release.** The previous branch head passed CI, but the latest workforce integrity commit still needs its own CI run and manual local acceptance must pass first. M-Pesa, email verification, SMS OTP and deployment remain on hold.


## Workforce application-layer integrity acceptance

- Workforce missed-clock-in and attendance-correction queues resolve staff names from the profile directory; branch filtering remains applied before rendering.
- Recent attendance rows show correction controls only after a shift is closed. Open shifts remain managed through the live clock controls; staff are not offered an unusable correction form for an open shift.
- Net shift hours use recorded break intervals, clip break intervals to the shift bounds, merge overlapping break intervals so they are never deducted twice, and fall back to the legacy `break_minutes` summary only when no detailed break rows exist.
- If the detailed break total and legacy summary differ materially, the row displays a reconciliation warning rather than silently hiding the mismatch.
- Overtime rows show requested minutes, actual minutes (or pending clock-out), current status, and any manager/admin review or escalation note. Nairobi-local timestamps are used for the created time.
- Overtime rejection requires a reason of at least eight characters in both the interface and API. Manager approval limits and administrator escalation remain enforced by the database review function.
- Automated unit coverage verifies net-duration calculations, legacy fallback, overlapping break intervals, shift-boundary clipping, and invalid time ranges.

Manual local acceptance remains required for real clock-in/out, break transitions, staff correction submissions, manager approvals, overtime escalation and admin decisions. The application UI changes are not a substitute for testing with the actual staff/manager/admin accounts and branch assignments.
