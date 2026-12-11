# Phase 2 expanded local acceptance test plan

**Target branch:** `phase-2-payment-completion`  
**Database:** Existing Supabase project `tqcrorcnawcdlvscztfr`  
**Deployment:** Do not deploy until this plan is completed and the user explicitly approves deployment.  
**Payment sequencing:** M-Pesa/Daraja remains the final integration and is not part of these tests.

## Local startup

1. Fetch and switch to `phase-2-payment-completion`.
2. Install dependencies with `npm.cmd ci`.
3. Copy the existing Supabase URL, publishable key and service-role key from the existing environment into local `.env.local`. Never commit that file.
4. Set `NEXT_PUBLIC_SITE_URL=http://localhost:3000`.
5. Start with `npm.cmd run dev`.
6. Use disposable role-specific test accounts created through Supabase Auth Admin and remove them after acceptance. Do not insert directly into `auth.users`, run seed scripts, or replay migrations.

Google Calendar tests additionally require the OAuth client and encryption/state secrets described in `GOOGLE_CALENDAR_SETUP.md`. SMS/WhatsApp dispatch is not enabled until a provider and credentials are selected.

## A. Role and branch isolation

- Sign in as customer, staff, receptionist, manager and admin using disposable role-specific test accounts.
- Verify each portal exposes only its role-authorised navigation and actions.
- Verify manager and receptionist API responses are limited to actively assigned branches; an inactive or unassigned branch must return no appointments. Confirm direct authenticated SELECT on server-only appointment tables remains denied unless explicitly required and separately secured.
- Verify staff can read only their own assigned appointments and customers can read only their own appointments.
- As admin, select one branch and verify dashboard KPIs, calendar, bookings, team, reports and workforce views are restricted to that branch.
- Select a service and verify the stylist filter contains only active qualified stylists for the selected branch.
- Confirm the staff test account is the active staff account (Allan); do not use Daisy as an active stylist test account.

## B. Booking lifecycle and priority

- Create an appointment through the customer booking wizard.
- Verify branch, service, stylist, standard duration, recent average duration and expected finish time.
- Verify the customer sees the pending/payment state and staff, manager and admin can find the same booking in their authorised portals.
- Complete the configured deposit/payment test path; verify only the authoritative successful payment state allows confirmation.
- Verify paid bookings are not displaced by waived or unpaid bookings.
- Have a manager waive a deposit using each eligible policy. Confirm reason, policy, audit event, customer notice and admin notice.
- Try the loyalty waiver below the configured completed-visit threshold and service-recovery waiver without a qualifying low review; both must be rejected.

## C. Rescheduling, cancellation and reactivation

- Customer reschedules an eligible pending/confirmed booking to an available slot.
- Try a conflicting slot and verify the old booking remains unchanged.
- Customer cancels; verify a manager follow-up is created.
- Stylist declines; verify a separate stylist-decline follow-up is created for the manager.
- Manager requests clarification from the stylist; stylist responds; manager resolves the case.
- Admin requests an explanation from the manager.
- Manager reactivates a cancelled appointment in a free slot.
- Attempt reactivation into a conflicting slot; it must be unavailable. Select another valid slot and verify the original cancellation remains in history.

## D. Staff operations and compensation

- Verify the staff hours page lists active assigned services and durations.
- Add/revoke a stylist service as manager/admin. Verify stylist and manager notifications and the visible change actor/reason history.
- Clock in, start a break, end a break and clock out. Verify recorded minutes and timestamps.
- Submit overtime against an open shift, clock out, then verify actual overtime is calculated where scheduled hours exist.
- Verify manager approval and admin escalation for configured thresholds.
- Complete a fully paid appointment and verify the commission ledger accrues once.
- Verify manager approval and admin payout actions update the ledger and notify the stylist.
- Record a cash tip, reconcile it as manager, mark payout as admin, and verify each transition is auditable.
- Confirm tips remain separate from service revenue and commission.

## E. Reviews, recommendations and customer engagement

- Submit a review only for a completed appointment.
- Verify duplicate reviews are rejected and pending reviews do not influence public recommendation metrics.
- Publish a review as manager/admin and verify ratings show sample size.
- In booking, verify stylist recommendations are service-specific and use verified rating sample plus average actual duration.
- Publish a customer feed tip and an announcement. Verify announcements create in-app notifications; promotional offers do not trigger unsolicited bulk notices.
- Favourite and unfavourite a stylist; verify the customer dashboard reflects the change.

## F. Loyalty, referrals, rewards and waitlist

- Complete and fully pay an appointment; verify loyalty points accrue exactly once.
- Verify tier thresholds and tier changes using the admin-configured values.
- Claim a valid referral code before the referred customer's first completed appointment.
- Verify self-referral, duplicate referral and post-first-visit referral claims are rejected.
- Complete the referred customer's first qualifying paid appointment; verify both referral rewards accrue once.
- Create a reward as admin; redeem as customer; approve and fulfil as manager/admin.
- Reject a redemption and verify points are returned exactly once.
- Join the waitlist, receive a manager offer, and accept it before expiry. Verify a normal pending booking and deposit hold are created.
- Attempt to accept an expired or already-taken offer; verify no duplicate booking is created.

## G. Google Calendar

- Connect a customer Google account and a staff Google account.
- Confirm an appointment and verify one event is created in each connected calendar.
- Reschedule and verify the existing event is updated rather than duplicated.
- Cancel and verify mapped events are removed.
- Disconnect and verify the salon-side token and event mappings are removed.
- Verify failed sync produces an in-app notification without changing the authoritative salon booking/payment state.

## H. Reports, settings and policies

- Select a branch and verify the branch report includes branch KPIs, stylist/service breakdown, cancellation source, deposit waivers, follow-ups, tips, commissions, overtime and appointment/customer detail.
- Verify the customer report contains only that customer's appointments, payments, tips, reviews, loyalty and reward activity.
- Print a report and save as PDF. Export the summary PNG.
- Save a policy draft, publish a new version, verify the old published version is retired, and confirm customers receive an in-app policy notice.
- Verify customers can view only currently published/effective policy documents.

## I. Notifications and final integrity checks

- Verify booking, confirmation, cancellation, reschedule, deposit waiver, stylist decline, service assignment, overtime, tip, commission, review, waitlist, reward and policy notifications.
- Verify every high-impact action has an audit record with actor, timestamp, branch and reason where applicable.
- Verify no customer can access another customer's records, no staff can access another branch, and no manager can access unassigned branches.
- Verify no duplicate loyalty, commission or waitlist booking records are created by repeated requests.
- Verify no confirmed booking is silently overwritten.

## Not in this test pass

- M-Pesa Daraja STK, callback verification, reconciliation and electronic tips: intentionally reserved for the final implementation stream.
- SMS/WhatsApp delivery: requires selecting a provider and configuring its credentials. In-app notifications are available.
- Legal policy wording: the policy centre is versioned and operational, but actual legal text must be reviewed by qualified Kenyan legal/tax advisers before publication.


## J. Customer family profiles and dependent booking

- Sign in as a customer and create a child profile with a valid date of birth and explicit guardian consent.
- Create a dependent profile without a date of birth; verify the profile can be saved and later requires a manually entered age during booking.
- Edit a profile and verify the updated name, relationship and date of birth are displayed.
- Try a future or malformed date of birth; the API must reject it.
- Try to fetch, update or deactivate a family profile belonging to another customer or another salon; the API must return no record and must not reveal whether that profile exists.
- Remove a profile; verify it disappears from the active list while historical appointments remain unchanged.
- Start a booking and select a saved profile with a date of birth. Verify recipient name and age are filled from the saved profile and the price quote reflects age on the appointment date.
- Change the appointment date across the recipient's birthday; verify the displayed age and quote update.
- Tamper with the client request's recipient name or age while supplying a saved family-member ID; verify the booking API uses the stored name and recalculated age.
- Supply a family-member ID owned by another customer; verify booking is rejected.
- Confirm the resulting appointment snapshots recipient name, age, age category and resolved price independently of later family-profile edits/deactivation.

## K. Discount authorization

- As admin, create a percentage rule scoped to a branch and service with a cap and future expiry. Verify it appears only in authorized scope.
- Deactivate and reactivate the rule; verify managers cannot configure rules.
- As manager, apply a valid rule to an unpaid pending appointment in an assigned branch with a reason.
- Verify gross price, discount amount, net appointment price, immutable rule snapshot, actor, branch and audit record.
- Try a rule from another branch/service, an inactive/expired rule, a zero-net discount, duplicate application, a second stacked discount and an appointment with a successful payment. All must be rejected.
- Retry the same idempotency key; verify the original discount record is returned without a second application.
- Verify a manager cannot apply a discount in an unassigned branch and a customer/staff/receptionist cannot use the route.
- Verify deposit waiver and discount records remain separate and are both visible in financial reports.

## K. Notification channels and consent

- For each test recipient, opt in separately to transactional email, SMS and WhatsApp. Leave marketing opt-in off.
- Create a transactional notification and verify in-app plus one queued job per opted-in channel, with no duplicate jobs after replay.
- Create a salon broadcast and verify it is classified as marketing; it must not queue email/SMS/WhatsApp for a recipient without marketing opt-in.
- Opt out of one channel and verify subsequent jobs are not created or claimed for that channel.
- Configure Resend and Twilio test credentials/senders and a trusted dispatch scheduler. Verify provider acceptance is recorded as sent, not delivered.
- Verify Twilio signed callbacks move accepted jobs to delivered/failed; reject invalid signatures.
- Force transient provider failure and verify backoff/retry; remove provider configuration and verify safe failed state with provider_not_configured.
- Retry a failed job as admin after restoring configuration.
- Confirm receptionist can see own in-app notifications and preferences but cannot read another user's notifications.
- Record provider idempotency and retry outcomes; acknowledge Twilio dispatch is at-least-once across crash/retry boundaries.

## L. Custom financial report reconciliation

- Generate the same date/branch range as the source appointment, payment, cash drawer, reconciliation, tip, commission, adjustment, discount and waiver ledgers.
- Verify appointment gross, discounts and net payable reconcile independently from cash/digital collections.
- Verify deposits and balances are identified by payment kind and payment method/status filters narrow only the appropriate payment rows.
- Verify cash drawer opening float, collections, expenses, refunds, expected/count close and variance agree with the cash reconciliation source.
- Verify deposit waiver amount is shown for new waiver snapshots; historical waivers without a snapshot are clearly marked unavailable.
- Verify successful payments, refunds and outstanding balances reconcile per appointment; refunded payments are not counted as outstanding cash collected.
- Verify tips, commissions, adjustments/reversals and payouts are separate from service revenue and cash drawer movements.
- Export CSV, print/save as PDF and download custom summary PNG. Verify each export carries the selected period and filters.
- As manager, attempt to export another branch; it must be denied. As admin, verify all active branches can be selected.
- Confirm each export creates an audit record with actor, filters, period and row count.

## M. Commission edge cases

- Configure overlapping commission rules for salon-wide, branch-only, service-only and branch+service scopes. Verify branch+service wins, then service, then branch, then salon-wide.
- Verify effective date boundaries and historical rule snapshots.
- Record one service attribution and complete an appointment; verify commission uses the net price after discount.
- Record split service/stylist attributions whose gross values sum exactly to the appointment gross. Verify discount is prorated and each eligible attribution accrues once.
- Try attribution for inactive staff, an unassigned stylist/service, another branch, a completed appointment, an allocation exceeding gross, and completion with allocations not summing to gross. All must be rejected.
- Replay completion and attribution requests; verify no duplicate commission accrual.
- Request a positive adjustment and a negative reversal. Verify reason, actor, idempotency and audit history.
- Attempt a reversal above remaining accrued commission; it must be rejected.
- Verify a manager can review only another manager's adjustment in an assigned branch, cannot approve their own request and cannot mark it paid.
- Verify admin approval and payout transitions require method/reference and create a payout record with actor/time/idempotency. Verify the affected stylist notification.
- For cash payout/recovery, verify an open branch drawer is required and an expense/adjustment cash movement is created; verify it appears in the daily reconciliation. For bank/other, verify the payout remains separately auditable and does not change drawer cash. M-Pesa payout is not available before the final M-Pesa stage.
- Reconcile adjusted/payout balances to commission ledger without rewriting original accrual rows.

## Not complete until

- GitHub Actions typecheck, lint, unit tests and production build all pass on the latest branch commit.
- The rollback-only database test and authenticated local browser/API tests above pass.
- External provider credentials and scheduler are configured and real test deliveries are evidenced.
- The full seven-step Phase 2 acceptance is signed off. M-Pesa remains the final integration stage.


## QR walk-in, booking invitation and age pricing

1. Generate a branch QR link as admin; confirm manager can rotate only assigned branch links and receptionist cannot rotate them.
2. Scan the public branch link. Check that the correct branch and only active services for that branch are shown.
3. Check in a child with consented SMS/WhatsApp/email and a valid configured child price. Verify the queue entry stores the contact name, recipient name, age, category, price variant, consent and channel.
4. Repeat the same check-in request with the same idempotency key and payload; it must return the same queue entry. Reuse the key with different details; it must fail.
5. Check in an adult and verify adult price fallback/variant. Check an age outside all configured ranges and confirm a safe error.
6. Open the queue link in another browser; verify it cannot access the first customer's queue. Confirm automatic status refresh and branch-local position.
7. Confirm receptionist and manager queue access is limited to active branch assignments; admin can view all branches.
8. Call a customer, offer an eligible stylist/time, verify the 10-minute hold, and attempt a competing normal booking. The competing booking must be rejected while the hold is active.
9. Let the invitation expire. Verify the hold is released and the customer can return to waiting.
10. Accept an invitation after email sign-up and after existing-account sign-in. Verify the invitation is single-use and the booking carries forward recipient name, age, category and exact price snapshot.
11. Verify the booking remains pending deposit until successful payment; failed or expired deposit does not confirm it.
12. Verify consented guest messages are queued encrypted, dispatched through the selected provider, and callbacks update sent/delivered/failed. No-consent check-ins must not create guest message jobs.
13. Verify child/adult price snapshots and receipts remain unchanged after a later price edit.
14. Remove disposable accounts and fixtures; confirm no test data remains.


## Reception-to-appointment conversion follow-through

- Check in a guest using the branch QR and verify the entry appears in the reception queue with the correct queue number, recipient, service, age-based price and branch.
- Call the customer and verify the customer queue page changes to the called state without exposing another customer's details.
- Offer a slot only to a stylist who is active at that branch and qualified for the requested service. Try an inactive, unassigned or unqualified stylist; the server must reject the offer.
- Verify the slot hold is created atomically, blocks overlapping ordinary bookings, and is visible in reception with the stylist, appointment time and expiry.
- Refresh the reception queue while an offer is active; verify the offer details remain visible from persisted hold data and are not lost with the browser component state.
- Accept the invitation as the intended customer. Verify the queue entry changes to converted and is linked to exactly one pending appointment.
- Verify the appointment is visible in the customer, staff, receptionist and manager booking views according to their branch/ownership permissions.
- Verify the appointment remains awaiting deposit and is not confirmed merely because the invitation was accepted. Record a permitted cash deposit and verify the existing cash reconciliation workflow controls confirmation.
- Return an unaccepted offer to the queue; verify the held slot is released and the invitation can no longer be accepted.
- Let an offer expire; verify the queue returns to waiting and the expired invitation cannot create an appointment.
- Try accepting the same invitation twice, accepting it from a second customer account, and replaying the acceptance request after a network timeout; verify single-use/idempotent behavior and no duplicate appointments.
- Verify the reception queue shows the current offer state, but never exposes the raw invitation token to other customers or unauthorised roles.

- While an offer remains active, refresh reception and use **Reissue invitation link**. Verify the previous token is invalidated, the new link opens the same offer, and the original slot expiry is not extended.
- Try reissuing after the hold expires or after the customer accepts; the API must reject the request and must not create another appointment or extend the hold.


## K. Phase A critical release controls

- Register a new customer using email and password with matching confirm-password; verify the account is created without sending an email confirmation or SMS OTP and the customer is linked to the active Lilland salon.
- Submit mismatched passwords directly to the signup API; verify the server rejects the request.
- Repeat signup requests rapidly; verify the shared rate limit returns 429.
- Try to register an email that already exists; verify the response does not disclose whether that account exists.
- Verify the new account receives only the customer role and cannot self-assign staff/manager/admin authority.
- Verify a pending or initiating legacy M-Pesa attempt blocks cash collection for the same appointment with `external_payment_pending`.
- Verify M-Pesa initiation POST returns `payment_method_unavailable` while the feature release control is disabled; no STK prompt or new M-Pesa payment row is created.
- Verify the customer appointment page shows cash-at-reception instructions and does not offer an M-Pesa phone field or initiation button.
- Verify the read-only SQL checks in `supabase/verification/phase_a_critical_integrity.sql` return PASS for all controls. Do not apply migrations or change grants while running this script.


## L. Phase B navigation and receptionist acceptance

- Sign in as receptionist and verify Calendar and Customers appear in navigation and dashboard shortcuts.
- Open the calendar and verify it is read-only: no status mutation controls are displayed.
- Change the calendar branch filter and verify only branches assigned to the receptionist are selectable.
- Attempt to open the manager calendar URL as receptionist; verify the request is rejected/not found.
- Verify calendar appointments show customer and stylist labels, date, time and status for assigned branches only.
- Search bookings by customer full name and partial phone number.
- Search using Kenyan local phone format (07...) and +254 format; verify both find the same customer.
- Search by full appointment UUID and booking note.
- Verify the receptionist customer directory only shows customers with history in assigned branches.
- Verify receptionist list/detail views show name and phone but not email, total spend, appointment price or private notes.
- Attempt to open another role's customer detail URL; verify access is denied.
- Verify manager/admin customer directory still shows its authorised email and financial fields.
- Verify sidebar grouping: Operations, Customers, Cash desk, Workforce, Finance, Insights and Administration.


## M. Phase C shared design system acceptance

- Verify appointment statuses use the same label and tone in customer, reception, staff, manager and admin views.
- Verify payment states distinguish unpaid, deposit paid, partial, succeeded, failed, refund pending and refunded.
- Verify queue states distinguish waiting, called, offered, converted and left.
- Verify unknown statuses fall back to a neutral readable label.
- Verify light and dark theme token contrast.
- Verify high-contrast and larger-text preferences.
- Verify keyboard focus is visible on links, buttons, inputs, date picker controls and dialogs.
- Verify native dialog focus handling, Escape close and focus return.
- Verify reduced-motion settings suppress transitions and animations.
- Verify loading, empty, error and success states on the major data-dependent pages.
- Verify mobile navigation and dense tables remain usable at 320px viewport width.


## N. Phase D customer experience acceptance

- Select a saved family profile with a date of birth and verify age is calculated for the appointment date.
- Verify age immediately before, on and after the recipient's birthday.
- Switch from a DOB profile to a profile without DOB; verify the age is cleared and must be entered manually.
- Switch from a dependent to "Myself"; verify the account holder's default age is restored and the dependent's age is not reused.
- Switch between two no-DOB family profiles; verify recipient age remains blank until entered.
- Rapidly change branch, stylist and date while availability is loading; verify only the latest response is rendered.
- Verify an old slot is cleared as soon as the selected date changes.
- Simulate an availability network failure; verify the error is actionable and retry works.
- Simulate a booking network interruption; retry the same intended booking and verify idempotency prevents a duplicate appointment.
- Verify family-member IDs are checked against the authenticated guardian and active salon before booking.
- Verify customer cancellation/reschedule rules, completed-appointment review eligibility and duplicate-review rejection.
- Verify waitlist offers do not reserve a slot until accepted and expire without creating an appointment.

## O. Phase E reception and queue acceptance

- Verify reception walk-in service selection includes salon-wide services and branch-specific services.
- Verify the eligible stylist list excludes inactive memberships, inactive staff profiles, other branches and stylists not assigned to the selected service.
- Verify a staff/admin profile cannot be reused as a walk-in customer contact.
- Verify a valid Kenyan phone number matches an existing customer regardless of local or +254 format; duplicate profiles are surfaced for manual resolution.
- Verify a guest walk-in creates one customer profile, one salon customer association and one pending/unpaid appointment.
- Verify repeated walk-in submission with the same idempotency key returns the same appointment; changed recipient/service/staff/time with the same key is rejected.
- Verify queue position is calculated separately for each branch and queue date and counts only waiting entries.
- Verify called and offered entries do not inflate waiting positions in staff or public queue views.
- Verify a called customer is prompted to return to reception rather than shown a misleading waiting position.
- Verify a stale public queue token, revoked QR token and expired access token do not reveal queue data.
- Verify two reception users attempting conflicting queue transitions receive one success and one conflict response.
- Verify returning an offered entry to waiting, marking it left or cancelling it atomically releases the active hold and invalidates unconsumed invitation links.
- Verify a held stylist/time cannot be booked by a competing appointment.
- Verify expired offers release their holds and restore the queue entry to waiting.
- Verify queue actions create actor/branch/status audit entries.
- Verify a customer receives an in-app status notice and the queue screen does not promise an unsupported wait-time estimate.
- Before testing the new atomic queue transition endpoint, reconcile the existing Supabase migration ledger against live functions/triggers and apply `20261207234000_atomic_walkin_queue_transitions.sql` only through the approved non-production workflow. Do not replay migrations blindly or deploy production.

- Verify staff queue and queue API show only the current `Africa/Nairobi` queue date.
- Verify a prior-day active public queue link displays an expired state and does not show a waiting position.
- Verify reception queue API does not return guest email addresses when the UI only requires the phone contact.


## P. Phase F staff scheduling and workforce acceptance

- Verify staff schedule and calendar show only the signed-in stylist's appointments and branch.
- Verify workforce queries are filtered by staff ID or authorised branch before applying limits.
- Seed more than 500 recent records across branches and verify each branch/staff view still returns the correct scoped records.
- Force one workforce query to fail and verify the page displays a data warning rather than claiming that the section is empty.
- Verify clock-in is idempotently protected by the one-open-shift constraint; a second clock-in returns a conflict.
- Verify clock-out is blocked while a break is open and break-end is blocked when no break exists.
- Verify break start/end intervals, total break minutes and net worked hours agree.
- Verify manager attendance correction requires a reason, is branch-scoped and records old/new values plus actor in audit history.
- Verify time-off requests use inclusive end dates in the UI and correct exclusive end boundaries in storage.
- Verify time-off approval is blocked when existing appointments conflict and prevents new bookings after approval.
- Verify a manager approving overtime over 120 minutes produces `needs_admin_approval`, not a false `approved` response.
- Verify the API, staff notification and manager/admin dashboard all display the actual overtime decision status.
- Verify admin/owner can approve or reject escalated overtime and the decision is audited.
- Verify simultaneous tip reconciliation/payout attempts cannot apply the same status transition twice.
- Simulate network interruption during commission payout and adjustment; retry the same request and verify no duplicate payout or adjustment is created.
- Verify staff, manager and admin role scopes for tips, commissions, adjustments and payout references.
- Apply `20261207235000_return_overtime_review_status.sql` only through the approved non-production workflow after reconciling migration history; do not deploy or modify production resources.


## P. Phase F staff scheduling and workforce acceptance

- Clock in from the staff portal; verify one open shift is created and visible after refresh.
- Attempt concurrent clock-in requests; verify one-open-shift protection prevents duplicates.
- Start a break; verify clock-out is blocked until the break is ended.
- End the break; verify a detailed break interval and total break minutes are recorded.
- Verify the staff clock panel shows Nairobi clock-in time and live net shift duration, subtracting completed and active breaks.
- Clock out before, at and after scheduled finish; verify actual overtime is calculated against the scheduled finish.
- Verify unpaid breaks overlapping the overtime period are excluded from actual overtime.
- Verify actual overtime above requested minutes is escalated for admin review and generates notifications.
- Verify managers can review only requests in their assigned branches and requests above 120 minutes are escalated.
- Verify admin can decide escalated overtime; duplicate/stale decisions return a conflict.
- Verify overtime rejection requires a reason and approval can include an optional note.
- Submit attendance correction; verify invalid ranges and missing reasons are rejected and before/after values are audited.
- Submit time-off requests with invalid, overlapping and over-90-day ranges; verify rejection.
- Attempt leave approval with existing appointments; verify approval is blocked until appointments are reassigned or rescheduled.
- Verify approved leave removes affected staff slots from public booking availability.
- Verify open shifts older than 31 days remain visible; closed entries older than 31 days remain outside recent history.
- Verify staff sees only own records, managers see only assigned branches and admins see only authorised branches.
- Verify workforce date/time display remains correct in `Africa/Nairobi` even when the runtime timezone is UTC.
- Verify all controls are keyboard accessible and usable on narrow mobile screens.
- Verify interrupted requests do not cause duplicate attendance entries or duplicate overtime requests.


## Q. Phase H reporting, accessibility and performance acceptance

- Verify pagination returns every row up to the configured 10,000-row cap, including when the PostgREST project max_rows is 1,000.
- Verify stable ordering across pages when records share the same created/starts timestamp.
- Verify query failures return an error state rather than a partial total presented as complete.
- Verify datasets exceeding 10,000 rows are marked incomplete and financial totals are shown as unavailable.
- Compare customer and manager report totals with direct SQL aggregates for the same date/branch filters.
- Verify manager performance ratings are derived only from reviews linked to appointments in the selected branch.
- Verify managers can select all authorised branches on workforce and performance pages.
- Verify a confirmation dialog's title and description are announced by screen readers.
- Verify error toasts are announced assertively and success toasts politely.
- Complete keyboard-only tests for all role navigation, dialogs, date pickers, calendars, tables and forms.
- Complete screen-reader checks for empty, loading, error, success and confirmation states.
- Verify 200% zoom and 320px mobile width preserve all critical actions.
- Verify high-contrast, dark theme, large text and reduced-motion preferences across all portals.


## R. Phase G management dashboard and staff transfer acceptance

- Verify manager branch selector supports all assigned branches and never includes unassigned branches.
- Verify admin branch selector supports all active branches and individual branch drill-down.
- Verify manager workforce exception counts include only pending requests requiring manager action.
- Verify admin overtime exception count includes both pending and `needs_admin_approval`.
- Verify incident escalation counts are scoped to the selected branch set and resolved incidents leave the active count.
- Verify manager transfer request is restricted to an assigned source branch and an active target branch.
- Verify admin/owner transfer approval is blocked before the effective date.
- Verify transfer approval is blocked by open shifts, appointments crossing the effective date and conflicting time off.
- Verify transfer approval changes the staff profile branch and weekly hours once, preserves historical appointments and ledger branch IDs, and creates audit/notification records.
- Verify target-branch service assignments are valid after transfer and reassign any branch-specific services that are not offered at the target.
- Verify a stylist's new branch visibility and old branch access after transfer.

- Verify incident submission requires a category and stores the optional occurrence timestamp.
- Verify admin triage lists incident category, branch, priority, status, assigned admin, occurrence time and resolution details.
- Verify only active admin/owner memberships can be assigned to incidents.
- Verify an incident cannot be closed with a missing/blank resolution summary.
- Verify closure records `resolved_at` and `closed_by`, and reopening clears both.
- Verify two admins editing the same incident cannot overwrite each other's updates; the stale update returns HTTP 409.

- Verify manager request creation writes both the request and audit event atomically; force an audit insert failure and verify the request row is rolled back.
- Verify admin request status/assignment/resolution updates and audit entries commit or roll back together.
- Verify a stale `expectedUpdatedAt` returns HTTP 409 and cannot overwrite the latest incident triage state.
- Verify request creation/update endpoints return HTTP 503 while the transactional RPC migration is absent; they must not fall back to direct non-atomic writes.
