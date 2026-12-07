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


## Resend delivery-status webhook

Configure a Resend webhook endpoint at `https://<your-domain>/api/v1/notifications/resend/status` and subscribe to:
- `email.delivered`
- `email.delivery_delayed`
- `email.bounced`
- `email.complained`
- `email.failed`

Store the endpoint's signing secret as server-only `RESEND_WEBHOOK_SECRET`. The route verifies the exact raw request body with the Svix `svix-id`, `svix-timestamp` and `svix-signature` headers, accepts the active v1 signature, and rejects timestamps outside a five-minute replay window. A delivered event marks the job delivered. Bounce and complaint events mark the job failed and turn off both transactional and marketing email preferences for that user. A delayed event leaves the job sent while recording the delay; Resend handles its own delivery retries.

Do not use the dispatch worker to resend an email after Resend has accepted it; Resend's delivery lifecycle is handled by its webhook. If a webhook is unavailable, the job remains `sent` rather than being incorrectly marked delivered.


## Guest QR booking invitations

QR walk-in check-ins can opt into one transactional channel (SMS, WhatsApp or email). This consent is stored separately from marketing preferences. When reception creates an appointment offer, the application writes an encrypted payload to `guest_notification_delivery_jobs`; raw invitation links are not stored in plaintext in the outbox. The existing notification dispatcher claims these jobs and sends through the configured Twilio/Resend adapters. Provider acceptance is marked `sent`; Twilio and Resend callbacks update delivery status. If a provider is not configured, the job remains queued for retry. A scheduled dispatcher is required for automatic delivery; until it is configured, staff can copy the one-time invitation link and share it manually.

Guest payload encryption currently derives its AES-256-GCM key from `SUPABASE_SERVICE_ROLE_KEY`. Rotating that key while encrypted guest jobs are queued will make those payloads undecryptable; drain or expire queued guest jobs before rotating the service-role key. Do not log payloads or invitation URLs.
\n\nGuest booking invitation outbox payloads use AES-256-GCM. Configure `GUEST_NOTIFICATION_ENCRYPTION_KEY` as a stable random secret of at least 32 characters in the server environment. Do not use a `NEXT_PUBLIC_` variable, do not commit the value, and keep it stable while queued guest notifications exist.\n\n\nFor WhatsApp, configure `TWILIO_WHATSAPP_TEMPLATE_SID` with a Meta/Twilio-approved Content Template containing two variables: `{{1}}` for the appointment-offer title and `{{2}}` for the offer details and secure link. The dispatcher will not send free-form WhatsApp messages without this approved template; jobs remain queued until it is configured. SMS continues to use the standard message body.\n