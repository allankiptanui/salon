# Phase 2D Sequences 25–30 — enforcement boundary audit

**Repository:** `allankiptanui/salon`  
**Branch:** `feature/independent-marketplace-booking`  
**Supabase project:** Lilland Salon (`tqcrorcnawcdlvscztfr`)  
**Audit mode:** read-only; no schema, policy, grant, trigger, data, provider, payment, or rollout changes.

## Executive result

Sequences 25–30 advanced the enforcement-boundary audit using repository source and live Supabase metadata. This is an inventory and safety review, not authorization to enable subscription restrictions.

Repository-tree reconciliation found **102 API route handlers**. Sequence 24 had 16 mappings. The previous Sequence 25 pass reported 85 additional files source-inspected, but those 85 were not serialized into the canonical manifest. A fresh comparison therefore found **86 route paths absent from the 16-entry manifest**; the apparent one-route discrepancy was a documentation/serialization error, not a missing handler. This update added all 86 missing entries. The canonical manifest now contains **102 unique handler paths matching all 102 route files**. All 102 are mapped at the static route-source level; this does not mean every downstream function body, helper, trigger, worker or Storage policy has been exhaustively traced.

## Sequence 25 — remaining API handler inspection

The additional source review covered marketplace moderation and media, salon admin configuration, membership/branch management, signup and provider onboarding, Google Calendar, customer profile/family/preferences, notification callbacks, public queue/check-in/invites, reporting, appointment lifecycle, M-Pesa initiation, waitlist, walk-ins, rewards/referrals/reviews, media, staff, workforce schedules, and reception handovers.

### Important route-to-writer observations

- Several salon admin routes use `guard(...)` and then the server-side `admin()` client for direct table writes. Examples include age pricing, branch access/assignment, branch creation and settings, cash limits, commission/discount rules, customer feed, rewards, and profile/member changes.
- Some operations use server-side RPCs instead of direct writes: approvals, policies/settings, receptionist provisioning, manager requests, staff transfers, appointment deposit waivers, commission attribution, discounts, appointment replacement, queue transitions/offers, waitlist acceptance, M-Pesa payment creation, and QR rotation.
- Customer family, preferences, favorites, referrals, waitlist, reviews and notification preference routes include direct row writes. Their actor/tenant predicates must be preserved at the server boundary because these handlers use privileged server access.
- Public token routes use hashed bearer tokens, rate limits and/or idempotency fingerprints. Their token checks and row locks are protected obligations; subscription checks must not strand check-in, accepted invitations or queue recovery.
- Google Calendar OAuth uses state bound to the authenticated user and salon; token storage is server-side and encrypted. Calendar sync is ancillary and must not roll back an accepted booking.
- Provider onboarding and media routes use request-bound authenticated clients for selected profile/service writes and private Storage operations; provider account membership and profile ownership remain required.
- M-Pesa initiation route explicitly returns unavailable while `MPESA_ENABLED` is false. It must remain reserved/inactive; callback and reconciliation paths must never be subscription-gated.
- Notification provider status callbacks verify provider signatures and update delivery ledgers/jobs. Callback replay, suppression and delivery recovery are protected operations.
- Reports are read/export operations with role/branch scope and audit records; report visibility may be classified separately from mutation capability.

**Sequence 25 closure:** all 102 route paths are now represented in the canonical manifest. The previous 'one missing route' statement is superseded: 86 paths were missing from the serialized manifest, despite the earlier source-inspection note. They have now been added and independently reconciled against the repository tree.

## Sequence 26 — RPC and SECURITY DEFINER metadata cross-check

A live Postgres catalogue query checked the RPCs referenced by the newly inspected routes. The returned set contained 37 routine rows (including overloaded signatures).

- Every queried routine was marked `SECURITY DEFINER`.
- Anonymous EXECUTE was false for every queried routine.
- Authenticated EXECUTE was false for all queried routines except `review_professional_application`, which has authenticated EXECUTE and uses its platform-admin moderation authorization.
- The other queried functions exposed EXECUTE to `service_role`; therefore their effective authorization depends on the calling server handler and on actor/tenant validation inside each function.
- Most queried functions use `search_path=public`; `review_professional_application` has a broader configured path (`pg_catalog, public, auth, private`). This is a function-by-function hardening review item, not proof of exploitability.
- Exact overloads matter: `submit_manager_request_for_salon` has two signatures in the live catalogue. Calls and grants must be tracked by identity arguments, not function name alone.

**Boundary conclusion:** service-role-only RPC grants prevent direct authenticated RPC invocation but do not make a route safe by themselves. Every service-role caller must authenticate, enforce role and tenant/branch membership, validate resource ownership, and pass a verified actor. Function-body review and exact signature-to-caller mapping remain required before any enforcement gate is designed.

## Sequence 27 — direct table writes, grants and RLS

Live metadata was queried for route-touched salon and marketplace tables.

- RLS was enabled on all queried tables in the sample.
- Many salon operational tables had no authenticated table grants and no RLS policies. Those routes therefore rely on the server-side service-role client and their application-level authorization. RLS being enabled does not constrain service-role access.
- The inspected salon tables with no authenticated grants included several financial, appointment-adjacent, queue, family, waitlist, settings, audit, and workforce tables.
- Selected provider tables intentionally allow authenticated direct writes with row-level policies, including `independent_services` and `professional_profiles`; the policy predicates bind the row to provider-account management or the professional's own profile.
- Provider availability, time-off, portfolio and verification policies also include actor/profile/provider-account predicates. UPDATE policies include `WITH CHECK` in the inspected policies.
- The sample did not show FORCE RLS on these tables. Service-role code remains outside ordinary RLS enforcement.

**Required future control:** feature admission must cover (1) request handlers, (2) authenticated direct table writes, (3) RPCs, and (4) worker/trigger paths. A route-only check is incomplete for provider-owned tables.

## Sequence 28 — triggers, workers, webhooks and schedules

Live metadata confirmed two active `pg_cron` jobs, both workforce-related:
- `auto_clock_out_scheduled_staff_shifts()` — every minute.
- `transition_approved_staff_early_starts()` — every minute.

No subscription enforcement, entitlement refresh, rollout sampling, or subscription billing cron job was present in the active cron inventory.

Important trigger families on route-touched tables include:
- Appointment payment-hold management, staff booking-readiness enforcement, walk-in hold conflict prevention, queue status synchronization, commission accrual on completion, and customer loyalty/referral rewards.
- Notification insertion enqueues external delivery jobs.
- Independent service/profile/portfolio/verification ownership and publication guards, plus moderation-event logging.
- Reception handover audit.
- Workforce clock-in overlap, break-readiness and overtime reconciliation.

These triggers encode operational, financial, consent, and integrity obligations. Subscription enforcement must not disable them or block payment callbacks, refund/reversal processing, queue expiry/recovery, notification dispatch/retry, attendance corrections, overtime reconciliation, or audit evidence.

## Sequence 29 — Storage and media boundary review

Live Storage metadata showed three buckets:

| Bucket | Public | Size limit | Allowed MIME types |
|---|---:|---:|---|
| `professional-portfolio` | No | 50 MiB | JPEG, PNG, WebP, MP4 |
| `professional-verification` | No | 15 MiB | JPEG, PNG, WebP, PDF |
| `salon-media` | Yes | 5 MiB | JPEG, PNG, WebP |

- Portfolio object policies bind the object path to provider account and professional profile, and to the professional or provider manager. Read access is provider-account scoped.
- Verification uploads are private and require the authenticated professional's own profile plus a verification record in an allowed submission state. Verification evidence is compliance material and must not become a paid-only feature.
- Salon media is a public bucket. Upload/update/delete paths are handled through privileged server routes; public reads are intentional. Any future capacity limit must be atomic across all upload entry points and preserve compensating deletion when the database write fails.
- Professional portfolio and verification media use short-lived signed URLs in the inspected public media endpoints. The Supabase December 2 signed-URL expiration change concerns custom token generation; the inspected routes use the SDK signed-URL API rather than hand-built Storage JWTs, so no custom-token change was indicated by this audit.

## Sequence 30 — consolidated enforcement-readiness result

The consolidated boundary evidence is not yet gate-ready:

1. One API route remains to reconcile against the 102-route tree count.
2. The 85 newly inspected routes still need to be serialized into the canonical per-handler manifest; this report records the source-level findings but does not claim the manifest contains all 102 handlers.
3. RPC body-level actor/tenant checks and exact overload mapping remain incomplete for the full route set.
4. Direct-write table and RLS coverage must be expanded beyond the sampled tables and linked to every handler and alternate writer.
5. Trigger and worker inventory must be mapped to all affected feature keys and protected-obligation exceptions.
6. Storage upload and delete boundaries need per-route path/ownership checks and cross-reference to object policies.
7. Owner-approved feature classifications, commercial plans, cohort semantics, monitoring thresholds, rollback policy, and authenticated AAL2/non-owner acceptance are still outstanding.

### Enforcement state

- `isSubscriptionEnforcementEnabled()`: false.
- Effective mode: compatibility.
- Feature classifications: unclassified.
- Plans, price versions and provider subscriptions: none configured in the prior verified baseline.
- Rollout draft: compatibility, 0% pilot, empty cohort.
- M-Pesa: reserved and inactive.
- No subscription scheduler active.
- No provider access restrictions introduced.

### No changes made

No database DDL or DML, grants, RLS policies, functions, triggers, Storage policies or objects, cron jobs, provider records, subscriptions, prices, invoices, payments, feature classifications, enforcement state, deployment, merge, or branch creation were changed.

## Next required work

The next audit should complete the RPC function-body/overload review and statement-level table, trigger, worker and Storage cross-reference. The route-level manifest is now complete, but it is not yet a complete database-writer manifest. Do not implement feature gates until those remaining boundaries are verified and owner-approved commercial and rollback decisions exist.
