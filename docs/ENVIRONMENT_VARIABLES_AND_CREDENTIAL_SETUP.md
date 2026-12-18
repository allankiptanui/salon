# Lilland Salon — environment variables and credential setup

Use this checklist with the root `.env.example`. Copy it to `.env.local` for local development. Never commit real values or paste secrets into chat. For hosted deployments, add the values in Vercel → Project → Settings → Environment Variables and select Development, Preview or Production deliberately.

## Core Supabase settings — required

Project: `lilland-salon` · ref `tqcrorcnawcdlvscztfr` · region `eu-west-1`.

| Variable | Source / purpose |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase Dashboard → Project Settings → API → Project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase Dashboard → Settings → API Keys → Publishable key (`sb_publishable_...`); browser-safe |
| `SUPABASE_SECRET_KEY` | Supabase Dashboard → Settings → API Keys → Secret keys (`sb_secret_...`); server-only, bypasses RLS |
| `SUPABASE_SERVICE_ROLE_KEY` | Legacy `service_role` fallback only; migrate to `SUPABASE_SECRET_KEY` |
| `NEXT_PUBLIC_SITE_URL` | Local: `http://localhost:3000`; hosted: canonical HTTPS origin without trailing slash |

Supabase recommends the new publishable/secret keys and schedules legacy `anon`/`service_role` key deprecation in early 2027. Existing legacy keys remain valid until explicitly disabled. This branch prefers `SUPABASE_SECRET_KEY`; the dependency minimum is Supabase JS 2.120.0. Never expose a secret key in browser code, `NEXT_PUBLIC_*`, logs or source control.

Official guide: https://supabase.com/docs/guides/getting-started/api-keys

## Google Maps geocoding — add when local setup is ready

| Variable | Source / purpose |
|---|---|
| `GOOGLE_MAPS_API_KEY` | Server-only key for Google Geocoding API v4. For local testing, use the Google Maps Demo Key; for production, create a restricted key in Google Cloud Console, enable Geocoding API, and configure billing/quotas. |

Do not use a `NEXT_PUBLIC_` prefix. The Demo Key is testing-only and has strict daily limits; it is not a production credential. The app's server route returns candidate addresses and requires explicit selection.

Official links:
- https://developers.google.com/maps/demo-key
- https://developers.google.com/maps/documentation/geocoding/get-api-key-v4
- https://developers.google.com/maps/documentation/geocoding/geocoding
- https://developers.google.com/maps/billing-and-pricing/pricing

## Email — Resend

| Variable | Source / purpose |
|---|---|
| `RESEND_API_KEY` | Resend Dashboard → API Keys |
| `RESEND_FROM_EMAIL` | Verified sender/domain from Resend Dashboard → Domains |
| `RESEND_WEBHOOK_SECRET` | Resend Dashboard → Webhooks → signing secret for the configured status endpoint |

Verify domain DNS before sending. API credentials alone do not prove delivery is working. Docs: https://resend.com/docs

## SMS and WhatsApp — Twilio

| Variable | Source / purpose |
|---|---|
| `TWILIO_ACCOUNT_SID` | Twilio Console → Account Info |
| `TWILIO_AUTH_TOKEN` | Twilio Console → Account Info |
| `TWILIO_SMS_FROM` | Approved phone number or Messaging Service |
| `TWILIO_WHATSAPP_FROM` | Approved WhatsApp sender in Twilio format |
| `TWILIO_WHATSAPP_TEMPLATE_SID` | Twilio Content Template Builder |
| `TWILIO_STATUS_CALLBACK_URL` | Deployed HTTPS URL ending `/api/v1/notifications/twilio/status` |

Production WhatsApp requires an approved sender/template. The independent marketplace outbox supports email/SMS/WhatsApp preferences and consent. Email is the default. SMS/WhatsApp are queued only after the user opts in and Supabase Auth confirms the phone. The in-app phone-verification flow is implemented, but it will send codes only after Supabase Dashboard → Authentication → Providers → Phone is enabled, phone confirmations are turned on, and a Twilio SMS provider with a Messaging Service SID is configured. This Auth configuration is separate from the app's TWILIO_* environment variables used to send booking notifications. Docs: https://www.twilio.com/docs

## Application-generated secrets

Generate locally; these are not provider-issued credentials.

| Variable | Purpose |
|---|---|
| `GUEST_NOTIFICATION_ENCRYPTION_KEY` | High-entropy encryption key for guest notification payloads; use at least 32 random bytes |
| `NOTIFICATION_DISPATCH_SECRET` | Separate bearer secret for `POST /api/v1/notifications/dispatch` |

Example: `openssl rand -base64 32`. Generate a different value for each variable. Never reuse Supabase, Resend or Twilio credentials.

## Google Calendar OAuth — optional

| Variable | Source / purpose |
|---|---|
| `GOOGLE_CALENDAR_CLIENT_ID` | Google Cloud Console → APIs & Services → Credentials → OAuth 2.0 Client ID |
| `GOOGLE_CALENDAR_CLIENT_SECRET` | Same OAuth client |
| `GOOGLE_CALENDAR_REDIRECT_URI` | Exact registered callback; local default `http://localhost:3000/api/v1/integrations/google-calendar/callback` |
| `GOOGLE_CALENDAR_TOKEN_ENCRYPTION_KEY` | Generate 32 random bytes and base64-encode; decoded value must be exactly 32 bytes |
| `GOOGLE_CALENDAR_STATE_SECRET` | Separate high-entropy OAuth state secret |

Enable Google Calendar API, configure the OAuth consent screen and register exact local/hosted redirect URIs.

## Safaricom Daraja / M-Pesa — deferred; leave blank

| Variable | Source / purpose |
|---|---|
| `MPESA_ENVIRONMENT` | Keep `sandbox` for future controlled tests |
| `MPESA_CONSUMER_KEY`, `MPESA_CONSUMER_SECRET` | Daraja developer portal application |
| `MPESA_SHORTCODE` | Approved PayBill/short-code configuration |
| `MPESA_PASSKEY` | Daraja Lipa Na M-Pesa Online credentials |
| `MPESA_TRANSACTION_TYPE` | Must match the approved payment rail |
| `MPESA_CALLBACK_TOKEN` | Separately generated callback verification secret |
| `MPESA_DEPOSIT_PERCENT` | Current placeholder is 30; confirm the independent-marketplace policy before any charge |

Portal: https://developer.safaricom.co.ke/

The payment ledger is deployed, but no checkout adapter or live payment processing is active. Do not enable live payments simply because credentials are entered.

## Reserved — do not configure until code ships

- `CRON_SECRET`: other future scheduled jobs.
- `SENTRY_DSN`, `SENTRY_AUTH_TOKEN`: Sentry SDK/build integration.
- `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`: future distributed cache/rate limiting.
- Payment-provider-specific keys: only after gateway selection and commercial approval.

## Local setup

1. Copy `.env.example` to `.env.local`.
2. Add the Supabase URL and publishable key.
3. Add `SUPABASE_SECRET_KEY` for privileged server routes.
4. Set `NEXT_PUBLIC_SITE_URL=http://localhost:3000`.
5. Add `GOOGLE_MAPS_API_KEY` after completing the local Google setup.
6. Add Resend/Twilio/Calendar credentials only when testing those integrations.
7. Leave M-Pesa values blank.

Run `npm ci`, `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`. Do not send keys to ChatGPT; enter them directly into `.env.local` or the relevant secret manager.

For the notification scheduler, wait until the stable production hostname and dispatch secret are approved. Then follow the Vault-backed Supabase Cron steps in [the infrastructure runbook](./INDEPENDENT_MARKETPLACE_INFRASTRUCTURE_AND_MILESTONES.md#scheduled-notification-dispatch). Do not schedule against a temporary Vercel preview URL.
