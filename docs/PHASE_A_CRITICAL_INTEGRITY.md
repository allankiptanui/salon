# Phase A — Critical Integrity and Operational Defects

**Target branch:** `phase-2-payment-completion`  
**Scope:** Source changes and read-only verification only  
**Deployment:** No manual deployment, promotion, merge or production change  
**Supabase:** Existing project only; no schema changes or settings changes in this phase  
**M-Pesa:** Disabled until the separately approved final integration phase

## Source changes committed

- Added `lib/salon/payment-availability.ts` as the explicit payment-channel release control. M-Pesa remains disabled.
- Replaced the customer deposit STK-push form with clear cash-at-reception instructions, the configured deposit amount, remaining service balance and pending-deposit explanation.
- Added a server-side guard to the M-Pesa initiation endpoint. A direct POST returns HTTP 503 with `payment_method_unavailable`; no payment row or STK prompt is created by this path while disabled.
- Removed the Safaricom reconciliation action from payment history while the integration is on hold. Existing historical payment records remain readable.
- Deleted `app/api/v1/debug-session/route.ts`.
- Corrected two colliding migration source filenames to their already-recorded Supabase migration versions:
  - `20261207101923_exact_commission_discount_allocation.sql`
  - `20261207122952_reissue_walkin_booking_invite.sql`
  These are filename corrections only. No migration was applied and no database schema or migration history was changed.
- Added payment-channel release tests.
- Expanded navigation tests to include receptionist and assert its current navigation contract.
- Added server-side email/password registration using the existing Supabase Auth Admin API. New users are auto-confirmed without sending confirmation email/SMS, linked to the single active Lilland salon, rate-limited and then signed in through the normal password flow. Server-side confirmation-password validation is covered by unit tests.
- Added a cash-collection guard that blocks a new cash payment while a legacy M-Pesa attempt for the same appointment is still `initiating` or `pending`, preventing a late callback from creating a double collection.
- Updated the existing auth validation regression expectation to include the required confirm-password field.

## Existing database controls rechecked read-only

Against the existing Supabase project:

| Check | Result |
|---|---:|
| Public tables without RLS | 0 |
| Browser-role TRUNCATE/TRIGGER/REFERENCES grants | 0 |
| Browser SELECT grants on appointments | 0 |
| Appointments missing branch/service | 0 |
| Appointment branch/service cross-salon mismatches | 0 |
| Payments missing/mismatched appointment | 0 |
| Duplicate payment idempotency keys | 0 |
| Invalid commission basis/amount rows | 0 |
| Invalid discount snapshots | 0 |
| Cash drawer entries with non-positive amount | 0 |
| Closed drawer variance formula mismatches | 0 |
| Daily cash reconciliation formula mismatches | 0 |

The branch helper `can_read_salon_branch(uuid,uuid)` is a narrowly scoped SECURITY DEFINER predicate that uses `auth.uid()` and checks active manager/receptionist membership plus active branch assignment. Authenticated execution is required by the appointment RLS policy; it returns only a boolean and does not return appointment data. Anonymous execution is not granted.

A reusable read-only SQL verification script is stored at `supabase/verification/phase_a_critical_integrity.sql`.

## Acceptance still outstanding

- Full authenticated browser/API tests for customer, staff, receptionist, manager and admin, including inactive/unassigned branch denial.
- Reconciliation of actual cash drawers and daily reconciliations against source records; the read-only anomaly checks above are not a substitute for full transaction-by-transaction reconciliation.
- Local browser test of cash-at-reception instructions and partial-deposit behaviour.
- One legacy M-Pesa payment was still `pending` at the verification snapshot. The cash payment API now blocks a second cash collection for an appointment with an `initiating`/`pending` M-Pesa row, protecting against a late callback and double collection. This legacy attempt must be reconciled during the final M-Pesa phase; no provider request or database mutation was made in Phase A. The API preflight prevents cash collection when the pending row is already visible, but this is not a substitute for transaction-level serialization against a callback that starts concurrently. Atomic callback/cash coordination remains a final M-Pesa financial-integrity requirement.
- Supabase's leaked-password protection advisor remains open. Enabling it requires an Auth project setting change, which is outside the no-production-infrastructure-change boundary.
- Temporary signup deliberately auto-confirms email addresses without proving email ownership, as requested while domain/DNS and sender setup are on hold. This is a temporary trust trade-off: do not treat an unverified email as a verified contact, and restore email verification before production launch. SMS OTP and external notification delivery remain on hold.
- GitHub CI must pass on the latest branch head. A Vercel status of `Deployment rate limited` is an external build quota condition, not an application test result.
- No local browser session or local filesystem execution was available in this implementation session.

## Safety

No production database writes, migrations, Auth settings changes, credential changes, branch merges or manual deployments were performed.
