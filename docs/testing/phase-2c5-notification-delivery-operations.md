# Phase 2C-5 — independent notification delivery operations

## Scope
Strengthen the existing independent marketplace notification outbox without activating production schedules or sending real messages.

## Changes
- The administrator retry endpoint now accepts `jobType: "independent"` and retries only failed or suppressed independent jobs.
- Retry updates are conditional on the prior state to prevent concurrent double-retry; successful retry is audited.
- Resend bounce and complaint webhooks now disable the recipient's independent marketplace email preference as well as updating delivery status.
- Independent dispatch now uses the outbox's declared ten-attempt limit. Backoff is 1m, 5m, 15m, 1h, 6h, 12h, 1d, 2d, 3d, 3d.
- The existing reminder generator, queue claims, provider callbacks and idempotency constraints are reused.

## Safeguards
- No cron job or scheduler was enabled.
- No provider credentials or sender configuration were changed.
- No real customer messages were sent.
- Outbox table remains inaccessible to anon/authenticated roles.
- No new tables or RPCs are introduced.

## Acceptance still required
- CI tests and build.
- Authenticated administrator retry against an isolated test job.
- Signed Resend bounce/complaint callback against an isolated recipient.
- Provider-side delivery and callback acceptance using authorized test recipients.
- Reminder and dispatch scheduler activation remains a separate approval after end-to-end delivery acceptance.
