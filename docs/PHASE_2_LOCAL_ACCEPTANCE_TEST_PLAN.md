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
6. Use the existing test accounts and existing database records. Do not run seed scripts or replay migrations.

Google Calendar tests additionally require the OAuth client and encryption/state secrets described in `GOOGLE_CALENDAR_SETUP.md`. SMS/WhatsApp dispatch is not enabled until a provider and credentials are selected.

## A. Role and branch isolation

- Sign in as customer, staff, manager and admin.
- Verify each portal exposes only its role-authorised navigation and actions.
- Verify manager data is limited to assigned branches.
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
