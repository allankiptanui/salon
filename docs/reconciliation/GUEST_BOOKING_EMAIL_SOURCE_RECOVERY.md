# Guest booking and email-delivery migration source recovery

Date: 2026-12-27  
Target database: existing Supabase project `lilland-salon` (`tqcrorcnawcdlvscztfr`)  
Review branch: `integration/full-reconciliation`  
Method: fetched five source migrations from `phase-3-notifications-hardening`; read-only comparison with live migration ledger, catalog objects and function definitions.

## Executive result

The five migration versions below are absent from the live migration ledger. This does **not** mean that all related schema is absent: several guest-booking and notification tables already exist from other applied migrations. The live database has the earlier guest notification queue/claim routine and appointment status workflow, but does not have the Resend webhook idempotency/atomic processor or the newer email-only claim functions from the reviewed source set.

One of the five files (`20261214133000_appointment_transactional_email_reliability.sql`) explicitly says it is committed for review and isolated testing only and is not applied to production by that workflow. It must not be treated as an approved production migration or replayed.

## Source recovery

All five source files were recovered from `phase-3-notifications-hardening`:

| Migration | Source blob | Live ledger |
|---|---|---|
| `20261214120000_guest_booking_compulsory_account_completion.sql` | `6f94de2c19d01a78dff595215419ce5259fd5e43` | No matching version |
| `20261214121000_resend_webhook_idempotency.sql` | `6f33424a95a493f98cd65d0b2a1cd61b5dc01ae3` | No matching version |
| `20261214121500_process_resend_webhooks_atomically.sql` | `44f3a29b3fea085815154289ad0451fd5b804c91` | No matching version |
| `20261214122000_email_first_delivery_pipeline.sql` | `fdfdc0938f4f07d702d45e669afdd703bd40cc92` | No matching version |
| `20261214133000_appointment_transactional_email_reliability.sql` | `fdcec424f34acb17c33adba13959584adf6bc29b` | No matching version; source explicitly review/test-only |

The absence of these ledger versions is a provenance gap, not authorization to apply them. Compare current schema and application callsites before proposing any forward-only changes.

## Live state observed

### Existing guest-booking objects

Live objects include:
- `guest_booking_claims`
- `guest_notification_delivery_jobs`
- `walk_in_booking_invites`
- `appointment_slot_holds`

Live functions include:
- `book_guest_appointment_for_salon_with_age(...)`
- `book_guest_appointment_with_policy_consent_for_salon(...)`
- `claim_guest_booking_for_customer(text,uuid)`
- `claim_guest_notification_jobs(integer)`
- `expire_guest_booking_holds(uuid,uuid)`

The reviewed source migration `20261214120000` adds `get_guest_booking_claim_for_signup(text)`, a server-only lookup for an unclaimed, unexpired guest booking whose appointment and payment hold remain pending/valid. That exact function is absent from the live function catalog. The source function revokes EXECUTE from public/anon/authenticated and grants it only to service_role.

The live `claim_guest_booking_for_customer(text,uuid)` does validate token hash, expiry, appointment state, customer role and active profile, exact email equality, confirmed Auth email, and one-time claim state. It converts the guest appointment to a customer-linked appointment and starts the configured payment hold. It is a separate flow from the missing pre-signup lookup.

### Resend webhook pipeline

Live `resend_webhook_events` table exists with the reviewed schema migration version absent from the ledger. The live catalog does **not** contain `process_resend_webhook_event(text,text,text,text,text)`.

The recovered `20261214121500` source defines an atomic SECURITY DEFINER processor that inserts the deduplication event and updates normal/guest delivery jobs, bounce counts, suppressions and email preferences in one transaction. It is service_role-only. That processor is not present in the live function catalog.

Live tables `email_suppressions` and `email_soft_bounces` also exist, but their existence alone does not prove the Resend webhook processing path is active.

### Email-first delivery claim functions

The live catalog does not contain:
- `claim_email_notification_delivery_jobs(integer)`
- `claim_guest_email_notification_jobs(integer)`

It does contain the earlier `claim_guest_notification_jobs(integer)` routine. That routine claims encrypted guest notification jobs across channels and checks invite/slot-hold validity, but it is not the email-only claim contract introduced in `20261214122000`.

The recovered email-first migration creates an email-only normal-job claimer and an email-only guest-job claimer. The latter resets expired processing leases, suppresses expired invitations/holds, and uses `FOR UPDATE SKIP LOCKED`. Do not replace the existing multi-channel guest claimer without reviewing the deployed dispatcher and channel behavior.

### Appointment transactional email reliability migration

Live `set_appointment_status_for_salon(uuid,uuid,uuid,text)` and `set_appointment_status_with_reason_for_salon(uuid,uuid,uuid,text,text)` exist. The inspected live four-argument function performs role/branch checks, appointment transitions, workflow events, notifications and audit. It does not match the recovered 202612141330 source's new event-key/email-required notification contract.

The source migration adds `appointment_id`, `event_key`, `email_required` to notifications; `required_delivery` to notification jobs; a trigger that enqueues durable email delivery; replaces the email claimer to honor required transactional email; and replaces appointment status functions to create idempotent event-key notifications and required transactional email jobs.

**Critical provenance note:** the migration header explicitly labels this file as review/isolated-test only and says it is not applied to production by that workflow. Its absence from the ledger is expected, not a production drift defect. Do not apply it to the live database. Before considering any equivalent future migration, verify all existing notification enqueue triggers, event-key uniqueness, route behavior, required-delivery semantics, and compatibility with current appointment status RPCs.

## Risks and required follow-up

1. **Guest signup recovery:** inspect the deployed signup/guest-claim route to determine whether it needs the missing server-only claim lookup or uses a different lookup mechanism. Do not expose token lookup to anon/authenticated.
2. **Resend webhooks:** inspect the deployed webhook route and exact event signature verification. Determine whether it writes `resend_webhook_events` directly or calls another atomic processor. Confirm duplicate delivery and rollback semantics before introducing a replacement.
3. **Email dispatch:** inspect deployed worker/cron/Render service callsites and channel routing. The live database exposes an older multi-channel guest claimer but not the email-first claim functions. Confirm whether email-first behavior is implemented outside SQL or remains a gap.
4. **Transactional appointment email:** keep the 202612141330 source isolated. It replaces core appointment status RPCs and queue triggers; it requires full regression testing of every appointment transition, payment guard, cancellation reason, audit, event-key idempotency, required delivery, suppression, retries and dispatch.
5. **Migration history:** recover the original PR/commit lineage for the four potentially production-relevant migrations and identify why their ledger versions are absent while some objects exist. Do not reconstruct and replay historical migrations solely from a source snapshot.
6. **Verification:** use a disposable database or approved test project for SQL tests, replay/concurrency tests and webhook signature tests. No live writes are authorized by this report.

## Verification boundary

- Source files: fetched from exact branch `phase-3-notifications-hardening`.
- Live ledger: read-only query; all five exact version prefixes returned no ledger rows.
- Live catalog: read-only inspection of related tables and functions.
- Live database changes: none.
- Application route/worker callsites: not yet fully reconciled in this report.
- Tests, typecheck, build, browser acceptance, webhook replay tests: not run.
- Production migration/deployment: none.

## Recommended next sequence

Inspect the current guest signup and Resend webhook/dispatch callsites on the strongest application source branch, then map each RPC to its actual worker/route caller. Only after that should a forward-only migration proposal be prepared for genuinely missing behavior. Keep the review-only appointment transactional email migration isolated pending its own acceptance review.
