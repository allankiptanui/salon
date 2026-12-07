# Phase 2 notification provider setup

The application creates an in-app notification first. The database trigger creates one idempotent external delivery job per channel only where the user has explicitly opted in to transactional or marketing messages.

## Server-only environment variables

Configure these only in the local environment for local testing. Do not commit values.

### Email (Resend)
- `RESEND_API_KEY`
- `RESEND_FROM_EMAIL` — verified sender identity

### SMS and WhatsApp (Twilio)
- `TWILIO_ACCOUNT_SID`
- `TWILIO_AUTH_TOKEN`
- `TWILIO_SMS_FROM` — SMS-capable sender
- `TWILIO_WHATSAPP_FROM` — approved WhatsApp sender in Twilio format, e.g. `whatsapp:+12345678900`
- `TWILIO_STATUS_CALLBACK_URL` — absolute public HTTPS URL pointing to `/api/v1/notifications/twilio/status`
- `NOTIFICATION_DISPATCH_SECRET` — high-entropy secret for the worker endpoint

Never expose these values through `NEXT_PUBLIC_*` variables or client code.

## Dispatch
A trusted scheduler or operator calls `POST /api/v1/notifications/dispatch` with `Authorization: Bearer <NOTIFICATION_DISPATCH_SECRET>`. The worker claims up to 25 jobs using `FOR UPDATE SKIP LOCKED`, sends them, records provider references and retries transient failures with backoff. Jobs are marked `sent` when a provider accepts them; they are not marked `delivered` until a signed Twilio callback confirms delivery.

For Twilio callbacks, configure the exact public callback URL in `TWILIO_STATUS_CALLBACK_URL`. The callback validates `X-Twilio-Signature` against the exact configured URL and request parameters.

## Consent and missing configuration
Users manage email/SMS/WhatsApp transactional and marketing preferences in Notifications. External messages are not queued unless the matching preference is opted in. In-app notifications are unaffected. Missing recipient details are recorded as suppressed; missing provider configuration is recorded as failed with `provider_not_configured`, not silently discarded. An administrator can retry a failed job after configuring its provider.

## Operational safeguards
- Use HTTPS and a scheduler secret with sufficient entropy.
- Restrict access to environment variables and rotate credentials if exposed.
- Configure verified sender identities and comply with channel-specific opt-in/opt-out requirements.
- Test only with consenting test recipients during local acceptance.
- Delivery callbacks update provider delivery state; absence of a callback leaves a job at `sent`, not `delivered`.
- No SMS/WhatsApp/email delivery is claimed until a real provider is configured and tested.
