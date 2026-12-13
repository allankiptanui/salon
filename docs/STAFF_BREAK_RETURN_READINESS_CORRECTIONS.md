# Staff break return, readiness and correction workflow

This feature is implemented on `feature/salon-operations-workforce-redesign`. The migration is additive and must be applied to a local/test Supabase project before production rollout.

## Behaviour

1. **Early break end:** A stylist can end a 20- or 40-minute break whenever ready. The actual elapsed minutes are recorded; planned unused minutes are not carried forward. The existing maximum of two breaks and 40 planned minutes per shift remains in force.
2. **Return requests:** Assigned receptionists can send customer-driven requests; assigned managers can send customer-driven or urgent requests. The stylist accepts or declines. Neither decision changes the break timestamps or attendance. The stylist still ends the break manually.
3. **Booking readiness:** Starting a break clears `ready_for_bookings_at`. Ending it does not restore readiness. The stylist must explicitly confirm readiness. `get_slots_for_salon` excludes that stylist while an open shift has no readiness timestamp, preventing the UI and booking engine from disagreeing.
4. **Break-end correction:** A stylist can request a corrected end timestamp for their own break. An assigned receptionist or manager can approve/reject; self-review is prohibited. Approval preserves the original timestamp in the request, updates the break, and recalculates `staff_time_entries.break_minutes` from all completed break rows.
5. **Audit and notifications:** Each request, response, readiness confirmation and correction review writes an audit record and relevant notification within the same database transaction as the state transition.

## Security

- Both request tables have RLS enabled and no direct `anon` or `authenticated` table privileges.
- Mutations are performed by narrowly scoped RPCs and invoked by the authenticated server route.
- RPCs verify salon membership, staff ownership, branch assignment, reviewer role and self-review restrictions.
- New RPC execution is revoked from `PUBLIC`, `anon` and `authenticated`; only `service_role` can invoke them.
- The booking-slot RPC is restricted to `service_role` for the server-side booking API.

## Local verification checklist

- [ ] Apply the migration to the local/test Supabase project.
- [ ] Confirm a 20-minute break ended after 7 minutes records 7 actual minutes and does not create 13 transferable minutes.
- [ ] Confirm a 40-minute break can end early and the second-break allowance remains based on planned duration.
- [ ] Confirm a receptionist can send a customer request only for an active break in an assigned branch.
- [ ] Confirm only a manager can send an urgent request.
- [ ] Confirm accept/decline leaves `ended_at` and `break_started_at` unchanged.
- [ ] Confirm ending the break expires any pending return request.
- [ ] Confirm same-day online, reschedule and waitlist slots remain unavailable after break end until readiness is confirmed.
- [ ] Confirm walk-in availability and the final walk-in booking RPC reject a stylist who has not confirmed readiness.
- [ ] Confirm future service dates remain bookable while the stylist is temporarily on a current-day break.
- [ ] Confirm correction requests are limited to the stylist's own break and a pending request cannot be duplicated.
- [ ] Confirm receptionist/manager reviewers are branch-scoped and cannot review their own request.
- [ ] Confirm corrected intervals cannot overlap another break.
- [ ] Confirm approved corrections preserve original/proposed timestamps and recalculate merged totals without double-counting.
- [ ] Run `npm test`, `npm run lint` and `npm run build` locally.
- [ ] Run Supabase security/performance advisors against the local/test project.

## Deployment boundary

Do not apply this migration to the production Supabase project or deploy the application until the local/test checklist passes. No production data is changed by committing this migration.
