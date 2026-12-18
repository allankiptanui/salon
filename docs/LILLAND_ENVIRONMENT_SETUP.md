# Lilland Salon — environment and credential setup

This guide explains which environment variables the application uses, where to obtain each credential, and when it is safe to enable the related integration. The canonical variable names are in the repository-root `.env.example`.

**Never paste credentials into ChatGPT, GitHub issues, source files, screenshots or this document.** Enter them directly into your local `.env.local` or the relevant provider/Vercel secret manager. Never commit `.env.local`.

## 1. Start with the existing Supabase project

Use the existing Lilland Salon Supabase project. Do not create a replacement project.

1. Open the Supabase Dashboard and select the Lilland Salon project.
2. Open **Project Settings → API**.
3. Copy the **Project URL** into `NEXT_PUBLIC_SUPABASE_URL`.
4. Open **API Keys → Publishable and secret API keys**.
5. Copy the publishable key into `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`.
6. Create/copy a server secret key into `SUPABASE_SECRET_KEY`.
7. Keep `SUPABASE_SERVICE_ROLE_KEY` empty unless an older deployment still requires the legacy fallback. Do not disable legacy keys until all deployed consumers have migrated.

| Variable | Required | Where to get it | Client or server |
|---|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Yes | Supabase → Project Settings → API → Project URL | Public |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Yes | Supabase → Project Settings → API Keys → Publishable key | Public |
| `SUPABASE_SECRET_KEY` | Yes for privileged server routes | Supabase → Project Settings → API Keys → Secret key | Server only; bypasses RLS |
| `SUPABASE_SERVICE_ROLE_KEY` | Legacy fallback only | Supabase → Project Settings → API → legacy service_role key | Server only; migrate away |
| `NEXT_PUBLIC_SITE_URL` | Yes | Local: `http://localhost:3000`; deployed: canonical HTTPS origin | Public |

The new Supabase secret key is not a JWT. Keep it server-side and never send it in an Authorization bearer header to Supabase REST/Edge Function endpoints. The app's server-side Supabase client handles the key; do not manually expose it to the browser.

Official guide: https://supabase.com/docs/guides/getting-started/api-keys

## 2. Google Maps Geocoding API v4

Required for the address-search/geocoding feature. This is the key you said you will configure locally.

1. Open https://console.cloud.google.com/.
2. Create or select a Google Cloud project for Lilland development.
3. Enable **Geocoding API**.
4. Open **APIs & Services → Credentials** and create an API key.
5. For local prototyping, the Google Maps Platform Demo Key may be used within its strict test quota. It is not a production key.
6. Restrict the key to the Geocoding API. Do not use it in browser code.
7. Add it to `.env.local` as `GOOGLE_MAPS_API_KEY`.

| Variable | Required | Where to get it | Client or server |
|---|---|---|---|
| `GOOGLE_MAPS_API_KEY` | Yes for geocoding | Google Cloud Console → APIs & Services → Credentials | Server only |

Do not create `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY`. The application calls Geocoding API v4 from a Next.js server route and returns selected candidates to the browser. Check quota and billing before production use.

Official instructions:
- https://developers.google.com/maps/documentation/geocoding/get-api-key-v4
- https://developers.google.com/maps/documentation/geocoding/geocoding
- https://developers.google.com/maps/billing-and-pricing/pricing

## 3. Email delivery with Resend

Configure this only when ready to test booking emails.

1. Create/sign in to https://resend.com/.
2. Create an API key in **API Keys**.
3. Add the sending domain in **Domains**.
4. Publish the DNS records Resend provides at your domain registrar/DNS host.
5. Wait until Resend verifies the domain; use a sender address on that verified domain.
6. Create the webhook endpoint pointing to the deployed URL `/api/v1/notifications/resend/status`.
7. Copy the webhook signing secret into `RESEND_WEBHOOK_SECRET`.

| Variable | Required | Where to get it |
|---|---|---|
| `RESEND_API_KEY` | Yes for email sending | Resend → API Keys |
| `RESEND_FROM_EMAIL` | Yes for email sending | An address on a Resend-verified domain |
| `RESEND_WEBHOOK_SECRET` | Yes for signed delivery callbacks | Resend → Webhooks → endpoint signing secret |

A configured API key does not prove delivery works. Verify a test email, then confirm the signed webhook updates the matching outbox row.

Official docs: https://resend.com/docs

## 4. SMS and WhatsApp with Twilio

SMS and WhatsApp are optional. The database now stores channel preferences and explicit consent. SMS/WhatsApp jobs are only enqueued when the user has a verified Supabase Auth phone number and enabled the relevant channel. Do not enable these channels until the phone-verification UI, consent UX and delivery tests are accepted.

1. Create/sign in to https://console.twilio.com/.
2. Copy the Account SID and Auth Token from **Account Info**.
3. Configure an SMS-capable number or Messaging Service and copy the sender.
4. For WhatsApp, register/approve the WhatsApp sender in Twilio.
5. Create and approve the Content Template used by the application; copy its Content SID.
6. Set the callback URL to your deployed HTTPS endpoint ending in `/api/v1/notifications/twilio/status`.
7. Configure the same callback URL in the Twilio sender/Messaging Service settings.

| Variable | Required | Where to get it |
|---|---|---|
| `TWILIO_ACCOUNT_SID` | Yes for Twilio | Twilio Console → Account Info |
| `TWILIO_AUTH_TOKEN` | Yes for Twilio | Twilio Console → Account Info |
| `TWILIO_SMS_FROM` | For SMS | Twilio SMS number or Messaging Service sender |
| `TWILIO_WHATSAPP_FROM` | For WhatsApp | Approved Twilio WhatsApp sender |
| `TWILIO_WHATSAPP_TEMPLATE_SID` | For template WhatsApp | Twilio Content Template Builder |
| `TWILIO_STATUS_CALLBACK_URL` | For signed callbacks | Deployed HTTPS callback URL |

Do not assume the WhatsApp sandbox can message arbitrary customers. Production use requires sender approval and applicable template approval.

Official docs: https://www.twilio.com/docs

## 5. Supabase Auth phone verification (dashboard configuration)

The independent notification settings page uses Supabase Auth's phone-change OTP flow to verify a user's phone before allowing SMS/WhatsApp consent. This is **separate from** the Twilio booking-notification sender variables in `.env.local`.

Before testing phone verification:

1. In Supabase Dashboard → **Authentication → Providers → Phone**, enable the Phone provider.
2. Configure an SMS provider supported by the current Supabase Auth settings (for example, Twilio) and enter the provider credentials in the Supabase Auth dashboard fields. Do not assume that setting `TWILIO_ACCOUNT_SID` and `TWILIO_AUTH_TOKEN` in the Next.js app automatically configures Supabase Auth.
3. Configure the OTP message template, rate limits and any provider sender/service identifier required by the dashboard.
4. Test with a phone number you control and confirm Supabase Auth records `phone_confirmed_at` before enabling SMS/WhatsApp preferences.
5. Keep OTP verification and transactional booking notifications as separate concerns: Supabase Auth sends verification codes; the Lilland notification dispatcher sends booking updates.

No additional Next.js environment variable is currently required for the Auth phone provider when it is configured in Supabase Dashboard. If Supabase's provider configuration asks for Twilio credentials, enter them there directly and protect them as provider secrets.

Official guide: https://supabase.com/docs/guides/auth/phone-login

## 5. Application-generated secrets

These are not obtained from a vendor. Generate them locally with a cryptographically secure random generator. Use separate values.

| Variable | Purpose | Generate |
|---|---|---|
| `NOTIFICATION_DISPATCH_SECRET` | Bearer secret protecting the scheduled notification worker endpoint | `openssl rand -base64 32` |
| `GUEST_NOTIFICATION_ENCRYPTION_KEY` | Encrypts guest notification payloads | `openssl rand -base64 32` |
| `GOOGLE_CALENDAR_TOKEN_ENCRYPTION_KEY` | Encrypts stored Calendar OAuth refresh tokens; must decode to exactly 32 bytes | `openssl rand -base64 32` |
| `GOOGLE_CALENDAR_STATE_SECRET` | Protects OAuth state | `openssl rand -base64 32` |

Do not reuse one secret for multiple purposes. Preserve encryption keys: losing one can make previously encrypted payloads or tokens unreadable. Keep backup copies in a secure secrets manager, not in Git.

## 6. Google Calendar OAuth (optional)

Only configure if provider calendar synchronization is being enabled.

1. Open https://console.cloud.google.com/.
2. Select the same or a dedicated Google Cloud project.
3. Enable **Google Calendar API**.
4. Configure the OAuth consent screen and the minimum scopes required.
5. Create an OAuth 2.0 Client ID for a web application.
6. Add the exact redirect URI from `GOOGLE_CALENDAR_REDIRECT_URI` to the OAuth client's authorized redirect URIs.
7. Copy the client ID and secret into the matching environment variables.

| Variable | Required | Where to get it |
|---|---|---|
| `GOOGLE_CALENDAR_CLIENT_ID` | Only if enabled | Google Cloud → APIs & Services → Credentials → OAuth Client ID |
| `GOOGLE_CALENDAR_CLIENT_SECRET` | Only if enabled | Same OAuth client |
| `GOOGLE_CALENDAR_REDIRECT_URI` | When enabled | Must exactly match the registered callback URL |
| `GOOGLE_CALENDAR_TOKEN_ENCRYPTION_KEY` | When storing refresh tokens | Generate as described above |
| `GOOGLE_CALENDAR_STATE_SECRET` | When OAuth state is used | Generate as described above |

## 7. Safaricom Daraja / M-Pesa — deliberately deferred

Do not obtain or enter production M-Pesa credentials yet. The payment ledger exists, but no independent marketplace checkout adapter is active. M-Pesa remains on hold until the payment milestone, merchant policy, sandbox tests and explicit activation approval.

The reserved variable names are:
- `MPESA_ENVIRONMENT`
- `MPESA_CONSUMER_KEY`
- `MPESA_CONSUMER_SECRET`
- `MPESA_SHORTCODE`
- `MPESA_PASSKEY`
- `MPESA_TRANSACTION_TYPE`
- `MPESA_CALLBACK_TOKEN`
- `MPESA_DEPOSIT_PERCENT`

When authorized, obtain Daraja credentials from https://developer.safaricom.co.ke/. Confirm the correct PayBill/Till rail and business deposit policy before enabling any charge. Do not assume the current 30% placeholder is approved for production.

## 8. Reserved variables — do not configure yet

These names are placeholders for future infrastructure and are not currently required by the application:

- `CRON_SECRET`: reserved for future authenticated scheduled tasks. The current notification dispatcher uses `NOTIFICATION_DISPATCH_SECRET`.
- `SENTRY_DSN`, `SENTRY_AUTH_TOKEN`: add only after Sentry SDK/build integration is implemented.
- `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`: add only after Redis-backed rate limiting/cache is implemented.
- Payment gateway-specific keys: add only after a Kenya-compatible gateway is selected and commercial terms are approved.

## 9. Local setup and validation

From the repository root in PowerShell:

```powershell
Copy-Item .env.example .env.local
npm ci
npm run typecheck
npm run lint
npm test
npm run build
npm run dev
```

Enter the values directly in `.env.local`. Restart the local Next.js process after changing environment values. Do not share the file or commit it.

For local setup, configure only:
- Supabase URL and publishable key.
- Supabase secret key for privileged server routes.
- `NEXT_PUBLIC_SITE_URL=http://localhost:3000`.
- Google Maps key when ready to test address lookup.

Leave email, Twilio and Calendar blank until those integrations are being tested. Leave all M-Pesa values blank.

## 10. Vercel Preview and Production

In Vercel → Project → Settings → Environment Variables:

1. Add variables individually; never upload `.env.local`.
2. Select **Preview** for feature-branch testing. Use separate test credentials where possible.
3. Keep **Production** values separate and unchanged until a production release is separately authorized.
4. After changing a variable, create a new deployment for that environment; existing deployments do not receive updated values.
5. Never set server secrets with a `NEXT_PUBLIC_` prefix.

## 11. Notification scheduler activation gate

The independent booking outbox and dispatcher are implemented. The database has `pg_cron`, `pg_net` and Vault available; the HTTP extension is enabled, but the recurring job must remain **unscheduled** until a stable production hostname exists and the dispatch secret is stored in Vault.

Once production is approved:
1. Add `NOTIFICATION_DISPATCH_SECRET` to the Vercel Production environment.
2. Store the canonical HTTPS dispatcher URL and the same dispatch secret in Supabase Vault.
3. Create the five-minute Supabase Cron job using the SQL template in `docs/INDEPENDENT_MARKETPLACE_INFRASTRUCTURE_AND_MILESTONES.md`.
4. Trigger a controlled test notification and confirm the outbox and provider callback state.
5. Monitor `cron.job_run_details`, `net._http_response` and delivery-job statuses.

Do not schedule the job against a temporary preview URL. Never place the secret directly in migration SQL or a committed script.

## 12. Final security checks

- No secret is present in Git history, client bundles, `NEXT_PUBLIC_` variables or logs.
- Google API key is server-only and API-restricted.
- Supabase publishable key is used in browser code; secret key is server-only.
- Resend/Twilio callbacks verify signatures before changing delivery state.
- SMS/WhatsApp requires verified phone and explicit user opt-in.
- M-Pesa stays disabled until the payment milestone is approved.
