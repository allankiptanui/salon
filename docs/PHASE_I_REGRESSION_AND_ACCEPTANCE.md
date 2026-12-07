# Phase I — Regression and Acceptance Gate

**Target branch:** `phase-2-payment-completion`  
**Merge/deployment:** Not approved; no merge or deployment performed  
**M-Pesa:** Disabled  
**Email verification / SMS OTP:** On hold

## Automated verification

The latest completed CI run on commit `e9fa1aad` passed:

- High-severity dependency audit gate
- TypeScript type check
- ESLint
- Unit tests
- Production build

Subsequent Phase G incident UI/API commits have completed type check, lint and unit tests in their current workflow run; production build was still running at the time of this report. Treat the latest branch as pending until the final workflow run completes successfully.

Earlier CI failures were traced to the invalid `owner` session-role comparison in the staff-transfer route and missing active-shift props on the hours page. Both were corrected. Do not disregard the failed historical runs; the current head must have its own successful workflow.

## Read-only Supabase verification

The existing project was queried without applying or altering database objects.

Verified:

- Queue transition RPC exists; only `service_role` can execute it.
- Overtime review RPC exists; only `service_role` can execute it.
- Staff transfer request/review RPCs exist; only `service_role` can execute them.
- `staff_transfer_requests` has RLS enabled and direct browser-role SELECT denied.
- Incident detail columns exist on `manager_requests`; RLS is enabled, browser-role SELECT is denied and service-role SELECT is allowed.
- M-Pesa feature flag is `false`; the STK endpoint returns HTTP 503 before creating a payment or calling Safaricom.

The migration ledger currently contains 75 records through `20261207171533`. Its `name` values map to source files in the branch, but several recorded version timestamps differ from source filename prefixes. The mapping is documented in `PHASE_2_DATABASE_MIGRATION_RECONCILIATION.md`. Do not rename or replay migrations to align timestamps without confirming the existing tooling's behavior.

## Scope and regression boundaries

- Changes are confined to `phase-2-payment-completion`.
- No merge was performed.
- No production deployment or promotion was triggered.
- No Supabase settings, credentials, secrets or production resources were changed by the assistant.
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
5. Complete staff schedule, clock-in/out, break, overtime, time-off, actual service duration and transfer acceptance.
6. Complete manager branch operations, incident escalation, incident resolution, cash reconciliation and staff exceptions.
7. Complete admin branch oversight, user/role controls, transfer approval, incident assignment, escalated overtime and reporting.
8. Test concurrent actions from two browser sessions for booking, queue transitions, cash posting, refunds, overtime review and incident updates.
9. Test network interruption during every money/state-changing workflow; retry must not create duplicate records.
10. Complete keyboard-only and screen-reader checks for navigation, calendars, dialogs, forms, toasts, tables and charts.
11. Verify external notifications only when providers and domains are intentionally configured.
12. Keep M-Pesa provider acceptance as a separate final phase after the cash and booking lifecycle has passed.

## Known remaining limitations

- A staff-submitted missed-punch correction request workflow is not implemented; staff currently notify managers, who can make audited corrections.
- Manager request submission and triage now use transactional RPCs for state and audit writes, but the new migration `20261207241000_atomic_manager_request_audit.sql` is pending live verification. Until it is applied, the API deliberately returns HTTP 503 rather than falling back to non-atomic writes.
- Manager request submission does not yet include a client idempotency key; a retry after a lost response could create a duplicate request once the transactional RPC is installed.
- Some workforce ledger notifications/audit writes are best-effort after the primary status update.
- Reports intentionally cap each dataset at 10,000 rows and suppress authoritative totals when truncated.
- Visual and assistive-technology acceptance remains manual.
- Physical QR scanning, real printer output and cash till reconciliation require salon-floor testing.

## Release decision

**Not ready for production release.** The code-level work is substantially advanced, but final CI on the latest branch head and manual local acceptance must pass first. M-Pesa, email verification, SMS OTP and deployment remain on hold.
