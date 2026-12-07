# Phase E — Reception and Queue Operations

**Target branch:** `phase-2-payment-completion`  
**Scope:** Reception walk-in creation, QR queue, appointment offers and queue-state integrity  
**Deployment:** No manual deployment, promotion or merge  
**Database:** Existing Supabase project only; no migration applied by this phase

## Verified in source

- Receptionists, managers and admins have branch-scoped walk-in and QR queue access.
- Public QR check-in validates Kenyan mobile numbers, recipient age, selected service and transactional-message consent.
- Queue access tokens are random, hashed at rest and time-limited.
- Customers can see only their own queue entry through the private access token.
- Staff queue refreshes automatically and exposes call, return-to-queue, leave, cancel and appointment-offer workflows.
- Appointment offers validate stylist/service/branch eligibility and use temporary database slot holds.
- The appointment invitation is single-use; acceptance creates a normal pending appointment and leaves payment confirmation to the existing deposit workflow.

## Hardening completed during review

- Reception walk-in service discovery now includes both salon-wide services and branch-specific services.
- Reception and queue stylist lists now require an active staff membership as well as an active branch staff profile.
- Existing staff/admin profiles are rejected as walk-in customers even when no active membership exists in the current salon.
- Queue positions now count only customers whose status is `waiting`; called and offered entries are not shown as waiting positions.
- Public queue position is calculated from the branch/day queue number, avoiding timestamp tie ambiguity.
- Added a transactional queue transition RPC migration. A return-to-queue, leave or cancellation of an offered entry now releases its active slot hold and invalidates unconsumed invitations in the same database transaction as the status change and audit record.

## Database migration requirement

The source change to `PATCH /api/v1/salon/queue` depends on:

- `supabase/migrations/20261207234000_atomic_walkin_queue_transitions.sql`

This migration has been committed to the working branch but has **not** been applied to Supabase. Until it is applied through an approved non-production workflow, queue status mutations using the new RPC will return a missing-function error. No production database change was made by this phase.

A read-only audit found that the Supabase migration ledger records versions through `20261207122952`, while several later QR/queue functions and triggers are already present in the live schema. This indicates the migration ledger and live schema are not fully aligned (for example, SQL may have been applied outside migration tracking). Reconcile that history before replaying or applying further migrations; do not blindly run the pending migration set.

## Acceptance outstanding

- Verify receptionist/manager users cannot read or mutate unassigned branch queues.
- Verify admin can monitor all active branches.
- Verify salon-wide services and branch-specific overrides both appear at reception.
- Verify only active, branch-assigned stylists qualified for the selected service are offered.
- Verify positions are branch/day scoped and waiting-only.
- Verify called/offered entries show their correct state without a misleading queue position.
- Verify QR check-in replay returns the same queue entry and changed-payload replay is rejected.
- Verify queue transitions are conflict-aware under two reception users acting simultaneously.
- Verify cancelling/leaving/returning an offered customer releases the hold and invalidates the invitation atomically.
- Verify expired offers release holds and return queue entries to waiting.
- Verify a held slot cannot be booked by another customer.
- Verify public queue links expose no other customer's name, phone or queue details.
- Verify manual invitation copying remains available when no notification provider is configured.
- Verify the customer is never told an estimated wait time unless a reliable estimate is actually calculated.

## Limitations

- Physical QR print/scan testing remains outstanding.
- Live SMS/WhatsApp/email delivery remains blocked on provider setup and explicit transactional consent.
- No offline mode is claimed; the queue requires a working network connection.
- M-Pesa remains on hold.
