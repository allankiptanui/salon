# Phase 2C-5 — independent notification delivery operations

## Scope
Strengthen the independent marketplace notification outbox without activating production schedules or sending real messages.

## Sequence 1 changes
- The administrator retry endpoint accepts `jobType: "independent"` and retries only failed or suppressed independent jobs.
- Retry updates are conditional on the prior state to prevent concurrent double-retry; successful retry is audited.
- Resend bounce and complaint webhooks disable the recipient's independent marketplace email preference and suppress queued/retry email jobs.
- Independent dispatch uses the outbox's ten-attempt limit. Backoff is 1m, 5m, 15m, 1h, 6h, 12h, 1d, 2d, 3d, 3d.

## Sequence 2 changes
- Expired independent `processing` leases are moved to `failed` with `dispatch_lease_expired_outcome_unknown`; they are not automatically resent because the provider may already have accepted the message.
- The worker reliability migration was applied to the existing Lilland Salon Supabase project as migration version `20261219210907` and the repository migration filename now matches that applied version.
- Network exceptions, missing provider references, and provider 5xx responses are parked as `failed` with an explicit ambiguous-outcome reason. A manual administrator retry is required after review.
- Independent sent-state writes are conditional on the job still being `processing`, preventing a late dispatcher write from overwriting a callback's terminal status. A failed status persistence attempt is retried once and then reconciled by reading the job before it is treated as unresolved.
- Resend callbacks are deduplicated by Svix event ID; Twilio callbacks are deduplicated by message SID and status.
- A private provider-event ledger stores event metadata and a SHA-256 digest, not raw callback payloads. It has RLS enabled and is service-role-only.
- Callback transitions are monotonic for independent jobs: delivery callbacks update only `sent` jobs, while Twilio updates only `sent` or `processing` jobs.
- Callbacks received before the provider reference is persisted remain pending and are replayed after the dispatcher records the provider reference. Unfinished callback reconciliation is retried on later worker invocations.
- Resend bounce/complaint replay also disables the independent email preference and suppresses queued/retry email jobs.

## Safeguards
- No cron job or scheduler was enabled.
- No provider credentials or sender configuration were changed.
- No real customer messages were sent.
- Independent delivery jobs and provider callback events remain inaccessible to anon/authenticated roles.
- No production or preview deployment, merge, or PR was performed.

## Acceptance still required
- Run the new Vitest contract tests and the full CI build/typecheck suite.
- Complete authenticated runtime verification of the applied worker reliability migration using isolated test jobs.
- Exercise stale-lease recovery and callback replay with isolated test jobs.
- Exercise signed Resend and Twilio callbacks using authorized test recipients.
- Confirm provider-side delivery and callback ordering.
- Keep reminder and dispatch scheduler activation as a separate approval after end-to-end delivery acceptance.

## Sequence 3 — administrator reconciliation visibility
- Extended the platform administrator marketplace notification operations page with pending callback count and the latest 50 provider callback records.
- Shows provider, event type, shortened provider reference, linked delivery job, processing state, and processing error.
- Does not display recipient email/phone, notification body, or raw callback payload.
- Added a source-contract test for the operations view and its data-minimization boundary.
- This is read-only observability; it does not trigger retries, send messages, or activate schedules.
