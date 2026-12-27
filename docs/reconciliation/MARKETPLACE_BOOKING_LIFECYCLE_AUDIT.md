# Marketplace booking lifecycle audit

**Audit branch:** `feature/independent-marketplace-booking`  
**Audited source ref:** `2144dfe994d661029040fd7847a9a0cbed506fe8`  
**Integration target:** `integration/full-reconciliation`  
**Audit type:** source and migration review; no code or database changes  
**Status:** lifecycle is substantially implemented, but not ready for wholesale integration or release.

## Executive assessment

The Marketplace branch contains a broad independent-provider lifecycle: signup and setup, application submission, verification documents, administrator moderation, public profile/service publication, date-specific availability, five-minute booking holds, provider acceptance/decline, customer cancellation, customer/provider rescheduling, event-driven notifications, completed-booking reviews and review moderation.

Several controls are well designed: authenticated ownership checks, database-side submission/review RPCs, append-only lifecycle events, private verification storage, row locks and advisory locks around booking operations, exclusion constraints, idempotency keys, immutable review history, and reuse of the existing notification outbox.

However, the source review found release-blocking gaps and integration conflicts:

1. The booking slot engine does not enforce the configured minimum booking notice or maximum advance-booking window. Since both hold creation and confirmation depend on this engine, a caller can potentially reserve a slot outside the provider's own published booking-policy window.
2. The legacy public-profile and public-reputation RPCs do not consistently reject a suspended/deleted profile owner or inactive provider account. The later suspension-guard migration replaces booking-options/search paths, but not these two RPCs.
3. Both independent booking-confirmation RPC versions need the provider-owner suspension/deletion guard. The later discovery/slot guard does not repair the confirmation RPCs.
4. Marketplace moderation still relies on the legacy `profiles.role='admin'` / `private.is_platform_admin()` predicate. That is not the same authorization boundary as the newer Lilland platform-capability model, which separates Salon admin authority from Lilland Platform Owner/moderator authority and requires AAL2 for privileged platform actions.
5. The cancellation/reschedule implementation has structural acceptance checks, but the full concurrent and authenticated customer/provider lifecycle has not been demonstrated in this reconciliation run.
6. Setup-progress event writes are best-effort and separate from progress updates. This is not the primary lifecycle blocker, but it can leave the application progress ledger incomplete while the UI reports success.

**Disposition:** retain the branch as the source of Marketplace functionality, but integrate only after forward-only fixes and acceptance evidence. Do not merge its migration history wholesale into the consolidated application.

---

## 1. Provider onboarding and application lifecycle

### Observed implementation

The branch provides:
- Professional signup with legal consent and a resumable application record.
- Independent provider account creation.
- Profile, service, location/service-area, availability, booking-policy and payout-readiness setup.
- Verification record/document submission through the private `professional-verification` storage bucket.
- Application submission through `submit_professional_application`.
- Platform review decisions: approve, request changes, reject.
- Application section progress and append-only application events.

The submission RPC derives the actor from `auth.uid()`, requires confirmed email, locks the application and profile, verifies their exact linkage, validates active services, delivery-mode-specific locations/service areas, active availability and an eligible verification record, then updates the profile/application and appends the submission event in one transaction.

The review RPC derives the reviewer from `auth.uid()`, checks the database administrator predicate, locks the application and profile, rejects stale states, requires a meaningful note for request-changes/rejection, changes publication/application status, and appends the decision event in one transaction.

The later submission authorization-hardening migration adds database-side checks for an active independent provider account, active owner membership and a non-suspended/non-deleted owner profile, and checks delivery modes against active services. Preserve that hardening; do not revert to the earlier submission function body.

### Findings

**P1 — Marketplace moderation authorization is not reconciled with platform capabilities.**

The application-review route checks `profiles.role='admin'`; the SQL `private.is_platform_admin()` helper also treats an active `profiles.role='admin'` as a platform administrator. Verification and review endpoints use the same legacy role concept.

The newer platform security model distinguishes Salon Business Owner/Admin from Lilland Platform Owner and platform capabilities. Salon admin access must not implicitly confer global Marketplace verification, professional approval, review moderation or platform policy authority. Replace the legacy global moderation predicate with the approved platform capability (and AAL2 where required), and repeat the capability check inside every privileged RPC. Preserve separate capability grants for distinct duties such as professional verification, application moderation and review moderation.

**P2 — Application progress history can silently diverge.**

The setup route writes section progress with service-role table operations, then inserts `section_progress_updated` events separately. Event insertion errors are logged but swallowed. The route may therefore report successful progress refresh while the append-only history is missing. Progress synchronization is also performed in multiple separate writes.

Use one server-side transactional RPC for section progress and its event records, or make the API explicitly return a degraded/error result when event persistence fails. Do not allow the progress event ledger to silently diverge from the progress state.

**Acceptance still required:** authenticated test-only professional signup, setup, verification upload, submission, request-changes, resubmission, approval, rejection, duplicate submission and cross-account access denial. Static source inspection is not an authenticated lifecycle test.

---

## 2. Verification and qualification moderation

### Positive controls

- Verification records are owned by the professional profile/provider account.
- The database guard permits owners to submit a verification only after at least one document exists.
- Verification metadata is constrained to a matching provider/profile/verification storage path.
- The verification bucket is private; document objects are uploaded under a structured path.
- The administrator document endpoint requires an active admin session, validates the verification UUID, only serves records in submitted/under-review states, and returns short-lived signed URLs with private/no-store response caching.
- Qualification and verification status are distinct from self-attested qualification data.
- Professional moderation transitions are recorded by database triggers in an append-only moderation event table.

### Findings

**P1 — Reuse the platform capability boundary for document access and moderation.**

The verification-document endpoint and SQL verification moderation guard still use the legacy administrator role model. A signed URL is a bearer credential for the document lifetime; issuance must be restricted to the intended platform verification capability, not a Salon tenant administrator role. Re-check the capability at the route and database layers and keep the signed URL lifetime short.

**P2 — Verify all qualification public-read rules together with profile publication.**

The schema allows qualifications to be self-attested, verified/rejected, and marked public. Acceptance must prove that public profile RPCs expose only approved/public qualifications, never document paths, private evidence, reviewer notes or unverified claims. Also test expired qualifications and revoked/changed verification status.

---

## 3. Profile, service and media publication

The provider setup flow creates services as drafts and only permits the owner to publish a service after the professional profile is published. Public media routes reviewed earlier check profile discoverability, active independent provider account, service state and owner status; the profile media route also checks exact avatar/cover path prefixes and image extensions. The portfolio media route relies more heavily on database constraints/storage policy for path validation.

### Findings

**P1 — Complete the global suspension guard across every public profile surface.**

The original `private.get_independent_professional_public_profile(uuid)` and `private.get_independent_professional_reputation(uuid)` definitions do not join the profile owner to `public.profiles` to reject suspension/deletion, and the reputation query does not independently require an active independent provider account. The later `20261223109000_marketplace_legacy_discovery_suspension_guard_v1.sql` replacement covers booking-options/search, not these two functions.

Add forward-only replacements for both RPCs. Preserve their exact return contracts, public/private field filtering, ACLs and empty-search-path hardening. Add tests for active, suspended, deleted, inactive-provider, unpublished and non-discoverable profiles. A suspended or deleted owner must not remain visible through cached or alternate public read paths.

**P2 — Make portfolio media path validation explicit.**

The portfolio signed-URL route checks moderation/visibility/profile/provider state but does not apply the same explicit path-prefix and extension validation as the profile-media route. Confirm equivalent constraints are enforced at the database/storage layer; otherwise add the same canonical path validation before signing. Test path traversal, cross-provider paths, wrong bucket, unexpected extensions, orphaned objects and moderation revocation.

---

## 4. Availability, discovery and booking policy

### Positive controls

The shared availability core uses provider-local time, weekly rules, date-specific exceptions, approved time off, appointment busy intervals, active holds, service duration and before/after buffer snapshots. The public preview returns only service IDs and a bounded list of slot starts; it does not expose appointments, customer records, hold IDs or full provider schedules. The booking path uses the same slot engine, reducing divergence between public availability and actual booking.

### P1 — Booking policy window is not enforced by the slot engine

The provider policy schema includes:
- `minimum_notice_hours`
- `advance_booking_days`
- `cancellation_notice_hours`
- `reschedule_notice_hours`

The reviewed `private.compute_independent_booking_slots_core(...)` checks that a slot is in the future and that it fits the availability/time-off/appointment/hold windows. It does not read or enforce `minimum_notice_hours` or `advance_booking_days`. The public preview date bound of 366 days is only a technical request bound; it is not enforcement of the provider's configured policy.

The hold creator validates that the requested start appears in the shared slot engine. Confirmation validates the held slot and current service/provider state, but does not add the missing policy-window check. Therefore, a client can potentially request a slot that is technically available but violates the provider's configured booking window.

**Required fix:** enforce both policy values in the authoritative private slot core and revalidate them when creating a hold and confirming a booking. Use the professional's timezone for policy date calculations and define exact boundary semantics (inclusive/exclusive) for minimum notice and maximum advance date. Public previews must use the same rules. Add boundary tests immediately before, exactly at and immediately after each cutoff, including timezone/date transitions.

Also verify that `minimum_notice_hours` and `advance_booking_days` are included in the public booking-options response and customer-facing policy text so UI and SQL cannot disagree.

---

## 5. Booking holds, confirmation and provider response

### Positive controls

- Hold creation derives the customer from `auth.uid()`, validates an active customer profile and an idempotency key.
- A provider-profile advisory transaction lock serializes hold creation for that professional.
- Existing active holds are reused only for the same customer/idempotency key; reused expired/consumed keys are rejected.
- Holds snapshot duration and buffer values and expire after five minutes.
- Exclusion violations are mapped to a slot-unavailable result.
- Confirmation locks the hold, verifies ownership/expiry, checks service/provider/profile state, rechecks appointment overlap, creates a pending appointment, claims the hold and appends a booking-created event in one transaction.
- Provider accept/decline is server-side, checks provider-account management authority, locks the appointment, transitions only pending appointments and records an event.
- Booking events feed the existing notification outbox.

### P1 — Provider-owner suspension/deletion is missing from confirmation RPCs

Both `private.confirm_independent_booking` and `private.confirm_independent_booking_v2` need to verify the profile owner in `public.profiles` is not suspended/deleted. The reviewed confirmation function checks that the professional profile is published and provider account active, but that is not equivalent to confirming the owner remains active.

The later provider suspension guard improves discovery and slot computation but does not replace the confirmation functions. The existing acceptance script expects the `_v2` confirmation body to include owner suspension/deletion predicates; source inspection indicates this assertion is not satisfied on the reviewed code. The legacy overload also needs explicit coverage.

**Required fix:** replace both confirmation function bodies in a forward-only migration. Keep hold ownership/expiry, customer account validation, provider account type/status, service publication, location validation, idempotency, lock ordering, overlap protection, event insertion, wrapper signatures and grants unchanged. Add tests that suspend/delete the provider owner after a hold is created but before confirmation; confirmation must fail and no appointment/event must be committed. Test both overloads and direct private/public execution grants.

**P1 — Revalidate policy and publication state at the final write boundary.**

The confirmation transaction must revalidate every condition that can change between preview, hold and confirmation: owner status, provider account status/type, profile publication/discoverability, service publication/active state, policy window, location eligibility and hold validity. Do not rely on a page-level or earlier availability result.

---

## 6. Cancellation, no-show and rescheduling

The branch contains a later cancellation/rescheduling migration. It adds a customer cancellation cutoff based on `cancellation_notice_hours`, a one-customer-reschedule-per-booking limit, provider approval for a customer-proposed change to a confirmed booking, provider-initiated rescheduling with a reason, expiring holds for proposed replacement slots, request/event history, and a trigger that releases pending reschedule proposals when the appointment leaves the confirmed state.

The customer UI displays cancellation/reschedule cutoffs and directs late cancellation to contact the professional. A confirmed booking remains intact until the provider accepts a customer-proposed replacement time. This is the correct general conservation model.

### Findings and acceptance gaps

- The policy defaults to 24 hours if no policy row exists. Keep this fallback explicit in both public booking-options and customer UI.
- Provider-initiated rescheduling is immediate and requires a reason. Test customer notification and the policy cutoff/notice semantics for provider-initiated moves.
- Provider reschedule idempotency is event-key based. Test concurrent retries, key reuse with a different target, and failure after the appointment update but before event insertion (the SQL transaction should roll back both).
- Provider/customer request and response paths use locks. Verify the lock order under simultaneous cancellation, provider reschedule, customer request and provider approval.
- Confirm expired/declined/cancelled reschedule requests release their holds and cannot later be accepted.
- Confirm a proposed replacement slot remains reserved for the full approval window and is released on timeout/decline.
- Confirm the original confirmed slot remains occupied until the new slot is accepted; after acceptance, the old interval is released and the new interval becomes authoritative.
- The customer cancellation function is idempotent for an already-cancelled booking when the matching customer cancellation event exists. Test duplicate calls and ensure exactly one event/outbox notification.
- The cancellation migration does not implement a cancellation fee or refund. Do not add fee/refund or payment side effects as part of this reconciliation; payment acceptance remains a separate gate.
- The existing no-show/service-start/service-completion lifecycle must be included in tests so that cancellation/rescheduling cannot bypass terminal status rules.

The repository contains SQL acceptance files and component-level tests, but this reconciliation did not execute them against a disposable database or run authenticated browser acceptance. Treat the implementation as structurally present, not runtime accepted.

---

## 7. Reviews and reputation

### Positive controls

- Review eligibility is limited to the authenticated customer's own completed independent appointments with a recorded service end.
- One review per appointment is enforced by a unique constraint.
- Provider self-review is rejected, including an active provider-account membership check.
- Rating/comment constraints are validated in the database.
- Submission and immutable review-event insertion occur in one transaction.
- Reviews default to pending moderation and are not public until published.
- The public reputation result marks reviews as verified and aggregates at most one review per customer/provider in its current query.
- Review moderation checks the legacy platform-admin helper and records the decision/event.

### Findings

**P1 — Public reputation needs owner/provider active-state filters.**

The original reputation RPC filters published reviews, completed appointments, published/discoverable professional profiles, but does not require the provider account to be active/independent or the profile owner to be non-suspended/non-deleted. Apply the same public visibility predicate to profile, booking-options, discovery, media and reputation. Otherwise a suspended/deleted professional can retain public reputation content even when other discovery paths are guarded.

**P1 — Review moderation must use platform capability authorization.**

Review moderation currently uses the legacy `private.is_platform_admin()` helper. Reconcile it with the platform-capability model, require the specific moderation capability and AAL2 where appropriate, and preserve immutable review history. Do not give Salon tenant admins global review moderation authority by virtue of their salon role.

**P2 — Reputation aggregation semantics need explicit product acceptance.**

The query counts only the latest published review per customer/provider, not every completed booking review. Confirm this is the intended rating methodology. If repeat customers may submit one review per completed appointment, decide whether all reviews count, only the latest counts, or the public display is deduplicated while the average includes all eligible reviews. Document and test the chosen rule.

---

## 8. Notifications and operational integration

Booking, cancellation, reschedule and review events use the independent appointment event/outbox architecture. This is preferable to creating a parallel Marketplace notification system.

Acceptance must verify:
- one source event produces the intended recipient/channel jobs once;
- customer/provider channel consent and preferences are respected;
- event retries are idempotent;
- cancelled appointments suppress pending reminders;
- accepted/declined/expired reschedule requests send the correct party a notice;
- worker retries do not duplicate delivered messages;
- private destination/location data is never included in public or unintended recipient payloads;
- delivery failures remain observable and recoverable.

Do not treat a SQL outbox row as proof of successful SMS, email or WhatsApp delivery.

---

## 9. Integration disposition

| Area | Disposition | Required before integration |
|---|---|---|
| Signup and application setup | Selective reuse | Move moderation to platform capabilities; transactional progress history |
| Verification documents | Selective reuse | Capability-gated access, signed URL and privacy acceptance |
| Profile/service publication | Selective reuse | Complete global suspension checks and media path validation |
| Availability and public preview | Reuse after correction | Enforce minimum notice and advance-booking policy in shared SQL core |
| Slot holds | Reuse after correction | Revalidate policy at hold/confirmation boundaries |
| Booking confirmation | Do not integrate as-is | Fix both confirmation overloads for owner suspension/deletion |
| Provider accept/decline | Selective reuse | Platform/provider authority and notification acceptance |
| Cancellation/rescheduling | Selective reuse | Concurrency, expiry, release, idempotency and authenticated acceptance |
| Verified reviews | Selective reuse | Public reputation suspension guard and capability-based moderation |
| Notification outbox | Reuse shared infrastructure | End-to-end retry, consent, suppression and delivery evidence |

### Required forward-only remediation sequence

1. Reconcile Marketplace moderation and verification with platform capability grants and AAL2. Keep Salon admin authority separate.
2. Add provider owner active-state checks to public profile and reputation RPCs.
3. Add owner active-state checks to both booking-confirmation RPC overloads.
4. Enforce `minimum_notice_hours` and `advance_booking_days` in the shared slot core and final hold/confirmation checks.
5. Verify portfolio media path validation and qualification/public-read privacy.
6. Make application progress state/event updates atomic or fail closed.
7. Add/update SQL acceptance tests for every finding, then run them on an explicitly disposable Supabase environment.
8. Run authenticated browser acceptance with dedicated test-only provider, customer and platform moderator identities.
9. Only after acceptance, selectively port the required migrations and app code into the reconciliation branch. Reconcile migration dependencies and the target migration ledger first; never replay historical migrations.

## 10. Verification boundary

This report is based on source files, migration definitions, tests and existing audit documents in the Marketplace branch snapshot. It is not evidence that the current live Supabase schema matches those files. No migration was applied, no live database was queried, no test suite was executed, no authenticated browser workflow was run, and no deployment or merge was performed during this audit.

The historical onboarding audit document in the Marketplace branch records that onboarding migrations and structural checks were applied/executed on the live project on 2026-12-19, while also stating that authenticated lifecycle acceptance remained outstanding. That historical statement was not independently revalidated here. Treat the live migration ledger and schema as unresolved until a fresh read-only comparison is authorized and performed.



## Follow-up reconciliation — booking policy and suspension guards (2026-12-27)

The migration-source reconciliation now confirms that the earlier suspension gaps are closed in the forward migration sequence:

- `20261223108000_marketplace_global_suspension_provider_guard_v1.sql` replaces both private booking-confirmation implementations and joins the professional owner profile with `suspended_at IS NULL` and `deleted_at IS NULL`. It also applies owner-state checks in public profile and slot-computation paths.
- `20261223109000_marketplace_legacy_discovery_suspension_guard_v1.sql` applies the owner-state guard to legacy booking-options, search and reputation RPCs.
- `20261227140000_independent_reputation_provider_eligibility_v1.sql` further requires an active independent provider account and at least one active published service before public reputation is returned.

The remaining booking-policy gap is now addressed in source by `20261227200000_independent_booking_policy_window_enforcement_v1.sql`. The shared slot core reads the professional's configured `minimum_notice_hours` and `advance_booking_days`; when no policy row exists it preserves the public booking-options defaults of 2 hours and 60 days. Because slot holds delegate to this core, the same boundary applies to direct hold creation as well as slot previews. The correction preserves the existing slot-core signature and its owner suspension checks.

A structural acceptance script was added at `supabase/tests/marketplace_booking_policy_window_acceptance.sql`. It has not been executed. No authenticated fixture, concurrent booking, hold-expiry, policy-change, or browser acceptance test has been run in this sequence. No migration was applied to live Supabase.
