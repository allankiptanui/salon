# Phase G — Management Dashboard and Workforce Exceptions

**Target branch:** `phase-2-payment-completion`  
**Scope:** Manager/admin operational overview, workforce exceptions, incident escalations and permanent staff transfers  
**Deployment:** No manual deployment, promotion or merge

## Implemented in the branch

- Manager dashboard branch selection supports one assigned branch or all authorised branches.
- Admin dashboard can view all active branches or select one.
- Workforce exception counts include pending time-off and overtime requests, with admin visibility for overtime escalated to `needs_admin_approval`.
- Incident escalation counts are branch-scoped and distinguish active from resolved/closed requests.
- Incident submission captures a structured category and optional occurrence timestamp; admin triage supports assignment to an active admin/owner, status updates, response notes and a required resolution summary before closure.
- Incident closure records the resolution timestamp and closing administrator; the database adds category and resolution constraints plus inbox/assignment indexes.
- Permanent staff transfer requests are submitted by authorised managers and reviewed by admin/owner.
- Transfer review checks effective date, open shifts, future appointments and overlapping time-off before moving the stylist's active branch and weekly hours.
- Transfer request/review RPCs are service-role only; `staff_transfer_requests` has RLS enabled and no direct anon/authenticated SELECT grant.
- Staff transfer approval and workforce exception data are surfaced on the management dashboard.

## Hardening during review

- Removed session-role comparisons against `owner`; owner accounts are represented by the `admin` session role, while the database RPC continues to recognise the `owner` membership.
- Updated the hours page to pass the active shift start and break totals to shared clock controls.
- Admin dashboard overtime counts now include both `pending` and `needs_admin_approval`; manager counts remain limited to requests awaiting manager action.

## Transactional audit migration

- Source: `supabase/migrations/20261207241000_atomic_manager_request_audit.sql`
- Manager request submission and admin triage now call transactional RPCs that write the request state and audit record in one transaction; notifications are part of that transaction.
- Admin updates include an expected `updated_at` token. A stale concurrent edit returns HTTP 409 instead of overwriting a newer decision.
- Applied to the existing Supabase project as ledger migration `20261207172139` (`atomic_manager_request_audit`).

## Database verification

The incident-detail migration is recorded as `20261207171533` (`phase_g_incident_escalation_details`); the transactional manager-request migration is recorded as `20261207172139` (`atomic_manager_request_audit`). Read-only catalog checks confirm both transactional RPCs exist and are executable by `service_role` only; `anon` and `authenticated` cannot execute them. Incident columns and table access controls were also verified. These migrations were applied to the existing Supabase project at the user's explicit direction.

## Acceptance outstanding

- Verify managers see only assigned branches and can select all their authorised branches.
- Verify admins can select any active branch and view consolidated totals.
- Verify branch exception counts match the underlying request tables.
- Verify incident submissions require a category, retain occurrence time, and appear in the admin triage inbox.
- Verify only active admin/owner accounts can be assigned to an incident.
- Verify incident closure is rejected without a non-empty resolution summary and records resolver/time.
- Verify concurrent admin updates return a conflict rather than silently overwriting a newer incident update.
- Verify incident escalations disappear from active counts after resolution and remain available in history.
- Verify a manager can request transfer only from an assigned source branch to an active target branch.
- Verify admin cannot approve before the effective date.
- Verify approval is blocked while the stylist has an open shift, future appointment crossing the effective date, or overlapping approved/pending time off.
- Verify approval updates the staff profile branch and weekly hours exactly once.
- Verify the stylist sees the new branch and old branch managers lose visibility after the effective date.
- Verify service assignments and service availability at the target branch are reviewed after transfer; branch-specific services may need manager reassignment.
- Verify transfer request/review actions create audit entries and notify the affected stylist.

## Known follow-up

- A permanent transfer moves the active staff profile branch and weekly hours; branch-specific service availability should be reviewed and reassigned where needed.
- Cross-branch transfer approval remains a sensitive admin action and should be included in final owner-level acceptance testing.
