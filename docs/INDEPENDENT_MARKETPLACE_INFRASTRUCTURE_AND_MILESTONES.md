# Lilland Salon — infrastructure, environment and milestone runbook

This document is the setup contract for the independent-professional marketplace and the existing salon application. It records the services, environment variables, credential sources, security boundaries, rollout order and acceptance criteria. The step-by-step credential acquisition guide is [LILLAND_ENVIRONMENT_SETUP.md](./LILLAND_ENVIRONMENT_SETUP.md); the canonical variable-name template is the repository-root `.env.example`. The payment-provider boundary and activation contract is [INDEPENDENT_PAYMENT_GATEWAY_ADAPTER_CONTRACT.md](./INDEPENDENT_PAYMENT_GATEWAY_ADAPTER_CONTRACT.md).

## 1. Current deployment boundary

- Application: Next.js 15 App Router, TypeScript and Tailwind.
- Database/auth/storage: the existing Lilland Salon Supabase project in `eu-west-1`. Keep using the project already configured for this application; do not create a replacement project or replay the feature migrations.
- Marketplace data: Postgres/PostGIS RPCs, privacy-safe discovery projections, separate independent-provider bookings and payment context.
- Hosting: Vercel. A feature-branch preview is not a production release.
- Location search: Google Geocoding API v4 server route. The API key is not yet configured; address lookup remains unavailable until it is.
- Notifications: the independent booking lifecycle writes a private outbox for customers and provider owners/admins. Per-user email/SMS/WhatsApp preferences and explicit SMS/WhatsApp consent timestamps are implemented. SMS/WhatsApp enqueueing additionally requires a Supabase Auth phone marked verified; the dispatcher only resolves a verified phone. Resend/Twilio credentials, verified senders, approved WhatsApp templates and signed webhook setup are still required. The dispatcher claims jobs, retries transient failures and callbacks update delivery state. `pg_cron`, `pg_net` and Vault are available, but the recurring dispatcher schedule remains intentionally inactive until a stable production URL and secret are configured.
- Google Calendar: OAuth integration points exist; configure only if calendar sync is required for the provider workflow.
- Payments: a provider-agnostic independent-appointment payment ledger now exists for intents, captured transactions, refunds, provider settlements, signed-webhook inbox records and append-only events. It is server-only and has no checkout route or live gateway adapter enabled. M-Pesa/Daraja remains deliberately deferred; do not enable live payment processing.
- Subscription schema: monthly/annual subscription primitives and invoice/payment records exist in Supabase. A platform-admin catalog workspace now supports plan definitions, monthly/annual price versions, typed entitlements and sales activation, with append-only catalog audit events. No plans or prices have been created. The independent appointment payment ledger is separate from salon payments and provider subscription payments. Provider owners/admins have a read-only billing workspace.
- Search scale: current free-tier Postgres/PostGIS retrieval and ranking is the active design. Elasticsearch/S2 infrastructure is deferred until scale justifies cost and explicit approval.

## 2. Environment files and secret handling

1. Copy `.env.example` to `.env.local` in the repository root.
2. Put local development values in `.env.local` only. Never commit it, paste secrets into chat, or add credentials to source code.
3. Add production/preview values separately in Vercel → Project → Settings → Environment Variables. Select the intended environment (Development, Preview or Production) deliberately.
4. Redeploy the relevant preview after changing Vercel environment variables. A running deployment does not inherit newly added values.
5. Keep server credentials server-only. Never prefix secrets with `NEXT_PUBLIC_`.
6. The Supabase publishable key is designed for browser use; database authorization still depends on RLS and narrow RPC permissions. The Supabase service-role key bypasses RLS and must only be used by trusted server routes.
7. Use separate credentials for development and production wherever the provider supports it. Restrict API keys by API, origin, IP or environment where possible; rotate any exposed key.

## 3. Environment variable catalogue

### A. Core application and Supabase — configure first

| Variable | Required? | Where to obtain it | Exposure |
|---|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Yes | Supabase Dashboard → Project Settings → API → Project URL | Public |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Yes | Supabase Dashboard → Project Settings → API → Publishable key | Public |
| `SUPABASE_SECRET_KEY` | Only for server routes that use privileged Admin API operations; preferred current key | Supabase Dashboard → Project Settings → API Keys → Secret keys (format `sb_secret_...`) | Server only; never expose |
| `SUPABASE_SERVICE_ROLE_KEY` | Legacy fallback only while migrating existing environments | Supabase Dashboard → Project Settings → API Keys → legacy `service_role` key | Server only; rotate/migrate to `SUPABASE_SECRET_KEY` |
| `NEXT_PUBLIC_SITE_URL` | Yes | Your local URL for development; deployed canonical HTTPS URL for each Vercel environment | Public |

Use the existing Lilland Salon project values. Do not create a new Supabase project. Supabase now recommends publishable and secret keys and schedules deprecation of legacy `anon` and `service_role` keys in early 2027; existing legacy keys continue to work until explicitly disabled. This branch now prefers `SUPABASE_SECRET_KEY` and retains `SUPABASE_SERVICE_ROLE_KEY` only as a backward-compatible fallback. Create/use the new publishable and secret keys in Settings → API Keys. The lockfile now pins Supabase JS 2.120.0, and the dependency minimum has been raised to the same release for current key compatibility. Never put a secret key in a browser bundle, client component, public variable, logs or support ticket. The current Supabase client accepts the new `sb_secret_...` key through the same server-only client constructor.

### B. Google Maps address lookup — configure when ready

| Variable | Required? | Where to obtain it | Exposure |
|---|---|---|---|
| `GOOGLE_MAPS_API_KEY` | Required for address geocoding route | Google Cloud Console → create/select project → enable Geocoding API → Credentials → API key | Server only |

The current route calls Google Geocoding API v4 from the server and returns up to five candidate addresses with coordinates. For local development, the Google Maps Demo Key can be used within its testing limits; it is not a production credential. Restrict the key to the Geocoding API. Do not add a `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY`. For a production key, use the billing account and quotas appropriate to the project. The Google Maps Demo Key is for testing/prototyping only and has strict daily limits; do not use it as a production credential.

Official setup:
- https://developers.google.com/maps/documentation/geocoding/get-api-key-v4
- https://developers.google.com/maps/documentation/geocoding/geocoding
- https://developers.google.com/maps/billing-and-pricing/pricing

### C. Email delivery — configure before enabling transactional email

| Variable | Required? | Where to obtain it | Exposure |
|---|---|---|---|
| `RESEND_API_KEY` | Required for Resend delivery | Resend Dashboard → API Keys | Server only |
| `RESEND_FROM_EMAIL` | Required for sending | Resend Dashboard → Domains; use a verified sender/domain | Server configuration |
| `RESEND_WEBHOOK_SECRET` | Required only when Resend webhook signature verification is enabled | Resend Dashboard → Webhooks → signing secret for the endpoint | Server only |

Verify the sending domain and its DNS records before sending customer messages. Configure the webhook endpoint in the provider dashboard and use the exact endpoint URL shown by the application. Do not treat an API key alone as proof that email delivery is operational.

Official setup: https://resend.com/docs

### D. SMS and WhatsApp — configure after sender approval

| Variable | Required? | Where to obtain it | Exposure |
|---|---|---|---|
| `TWILIO_ACCOUNT_SID` | Required for Twilio delivery | Twilio Console → Account Info | Server only |
| `TWILIO_AUTH_TOKEN` | Required for Twilio delivery | Twilio Console → Account Info | Server only |
| `TWILIO_SMS_FROM` | Required for SMS when using a Twilio phone number/messaging service | Twilio Console → Phone Numbers or Messaging Service | Server configuration |
| `TWILIO_WHATSAPP_FROM` | Required for WhatsApp sending | Twilio WhatsApp sender configuration; use the approved WhatsApp sender in Twilio format | Server configuration |
| `TWILIO_WHATSAPP_TEMPLATE_SID` | Required for approved template-based WhatsApp messages | Twilio Content Template Builder | Server configuration |
| `TWILIO_STATUS_CALLBACK_URL` | Required for delivery-status callbacks | Your deployed HTTPS URL ending in `/api/v1/notifications/twilio/status` | Server configuration |

Also configure the Twilio status callback URL in the relevant Messaging Service/sender settings. WhatsApp production delivery requires an approved sender and approved templates where applicable. Do not assume a sandbox sender can message arbitrary customers.

Two application-generated secrets are also required by the current notification dispatch design:

| Variable | Required? | How to generate it | Exposure |
|---|---|---|---|
| `GUEST_NOTIFICATION_ENCRYPTION_KEY` | Required when guest notification payload encryption is enabled | Generate a cryptographically random high-entropy secret (32 bytes minimum) | Server only |
| `NOTIFICATION_DISPATCH_SECRET` | Required for protected notification-dispatch endpoint | Generate a separate random bearer secret; do not reuse another key | Server only |

Generate random secrets locally, for example with `openssl rand -base64 32`. Keep the encryption and dispatch secrets distinct.

Official setup: https://www.twilio.com/docs

### E. Google Calendar OAuth — optional provider integration

| Variable | Required? | Where to obtain it | Exposure |
|---|---|---|---|
| `GOOGLE_CALENDAR_CLIENT_ID` | Only if calendar integration is enabled | Google Cloud Console → APIs & Services → Credentials → OAuth 2.0 Client ID | Server configuration |
| `GOOGLE_CALENDAR_CLIENT_SECRET` | Only if calendar integration is enabled | Same OAuth client credentials | Server only |
| `GOOGLE_CALENDAR_REDIRECT_URI` | Yes when OAuth is enabled | Must exactly match the registered redirect URI; local default is shown in `.env.example` | Server configuration |
| `GOOGLE_CALENDAR_TOKEN_ENCRYPTION_KEY` | Yes when refresh tokens are stored | Generate 32 random bytes and base64-encode them; the application expects a base64 value that decodes to exactly 32 bytes | Server only |
| `GOOGLE_CALENDAR_STATE_SECRET` | Yes when OAuth state cookies are used | Generate a separate high-entropy random secret | Server only |

In Google Cloud, enable Google Calendar API, configure the OAuth consent screen, add only required scopes, register exact local and deployed callback URLs, and complete any verification requirements applicable to the consent-screen audience.

### F. M-Pesa / Safaricom Daraja — deferred, do not configure yet

The following names are retained in `.env.example` for the later payment milestone. Leave them blank and keep payment initiation disabled until the payment design, sandbox testing and explicit activation are complete.

| Variable | Source |
|---|---|
| `MPESA_ENVIRONMENT` | `sandbox` for testing; production only after approval |
| `MPESA_CONSUMER_KEY` | Safaricom Daraja developer portal app |
| `MPESA_CONSUMER_SECRET` | Same Daraja app |
| `MPESA_SHORTCODE` | Approved PayBill/Till/short code configuration |
| `MPESA_PASSKEY` | Daraja Lipa Na M-Pesa Online credentials |
| `MPESA_TRANSACTION_TYPE` | Must match the approved shortcode/payment rail |
| `MPESA_CALLBACK_TOKEN` | Generate a separate high-entropy callback verification secret |
| `MPESA_DEPOSIT_PERCENT` | Business policy; current placeholder is 30 and must be confirmed before live charging |

Official portal: https://developer.safaricom.co.ke/

Never test live payments with real customers during development. A local callback URL is not publicly reachable; use an approved HTTPS preview or controlled tunnel only for sandbox callbacks. Do not enable live processing merely because credentials have been entered.

### G. Reserved future infrastructure — do not create credentials until the feature is approved

These are architecture reservations, not currently required application settings. They must not be treated as active integrations until corresponding code, access controls and tests are implemented.

| Reserved variable names | Intended use | Activation gate |
|---|---|---|
| `CRON_SECRET` | Authenticate scheduled maintenance, reminder, reconciliation and subscription-renewal jobs | Implement signed/authorized job routes and idempotent jobs first |
| `SENTRY_DSN` | Runtime error monitoring | Add and test Sentry SDK/instrumentation |
| `SENTRY_AUTH_TOKEN` | Upload source maps during trusted CI builds | Add Sentry build integration; CI-only secret |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | Distributed rate limits/cache if database-backed controls become insufficient | Add Upstash integration and failure-mode tests |
| Payment gateway-specific keys | Subscription checkout, recurring charges, refunds and marketplace settlement | Select a Kenya-compatible gateway and approve fees/currency/merchant terms |
| Object-storage CDN credentials | Dedicated media delivery if Supabase Storage is insufficient | Capacity/security review and migration plan |

Do not create a variable for an unselected payment provider. Do not put real secret values in this document or `.env.example`.

## 4. Local setup

PowerShell:

```powershell
Copy-Item .env.example .env.local
npm ci
npm run typecheck
npm run lint
npm test
npm run build
npm run dev
```

Then:
- Add Supabase URL and publishable key.
- Add `SUPABASE_SECRET_KEY` for server-side portfolio signing/admin routes; use `SUPABASE_SERVICE_ROLE_KEY` only as a legacy fallback.
- Add `NEXT_PUBLIC_SITE_URL=http://localhost:3000`.
- Add `GOOGLE_MAPS_API_KEY` after you finish Google setup.
- Add Resend/Twilio/Google Calendar credentials only when testing those specific integrations.
- Leave Daraja values blank.

Do not send keys to ChatGPT. Enter them directly in your local `.env.local` or the relevant provider/Vercel secret manager.

## 5. Scheduled notification dispatch

The booking notification outbox is written by database triggers. Delivery is performed by `POST /api/v1/notifications/dispatch`, protected by `NOTIFICATION_DISPATCH_SECRET`. The endpoint must be called periodically; merely adding Resend/Twilio keys does not start the queue worker.

The existing Supabase project has `pg_cron`, `supabase_vault` and now `pg_net` installed. Once the stable production HTTPS URL is approved and the dispatch secret is configured, use Supabase Cron (rather than relying on a Vercel Hobby cron schedule) to invoke the endpoint:

1. `pg_net` is already installed in this Supabase project; verify it remains enabled after future project changes.
2. Store the stable dispatch URL and a separate `NOTIFICATION_DISPATCH_SECRET` in Supabase Vault. Do not put either value in SQL source control.
3. Schedule a five-minute job with `cron.schedule` and `net.http_post`, sending `Authorization: Bearer <secret>` and a JSON body. Use the following SQL only after replacing the stable production URL and secret placeholders; store the values in Vault rather than literals in the schedule:

```sql
select vault.create_secret('https://YOUR-PRODUCTION-HOST/api/v1/notifications/dispatch', 'lilland_dispatch_url');
select vault.create_secret('YOUR_NOTIF_DISPATCH_SECRET', 'lilland_dispatch_secret');

select cron.schedule(
  'lilland-independent-notification-dispatch',
  '*/5 * * * *',
  $
    select net.http_post(
      url := (select decrypted_secret from vault.decrypted_secrets where name='lilland_dispatch_url'),
      headers := jsonb_build_object(
        'Content-Type','application/json',
        'Authorization','Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name='lilland_dispatch_secret')
      ),
      body := '{}'::jsonb,
      timeout_milliseconds := 10000
    );
  $
);
```

4. Monitor `cron.job_run_details` and the notification outbox statuses. Disable the job with `cron.unschedule(jobid)` if necessary. Keep the secret out of job names, logs and query text. Supabase notes that pg_net temporarily queues request headers; restrict database login access and use only the dedicated dispatch secret here.

The independent booking reminder generator is a separate database-only job. It appends idempotent 24-hour and 2-hour reminder events for confirmed bookings; the notification trigger applies each recipient's channel preferences and verified-phone consent. It suppresses queued reminders when the appointment is cancelled. Activate it only when the marketplace begins accepting real bookings:

```sql
select cron.schedule(
  'lilland-independent-booking-reminders',
  '*/15 * * * *',
  'select private.enqueue_independent_booking_reminders();'
);
```

The reminder job does not send messages itself. It only enqueues outbox jobs; the protected HTTP dispatcher still requires its own production URL, Vault secret and separate schedule. Disable the reminder job with `cron.unschedule(jobid)` if needed.

Do not create this schedule against a temporary Vercel preview URL. It is intentionally pending until the production hostname is approved and the secret has been set in the Vercel environment. Supabase documents Cron, `pg_net` and Vault as the supported pattern for scheduled HTTP calls: https://supabase.com/docs/guides/functions/schedule-functions and https://supabase.com/docs/guides/cron.

## 6. Infrastructure topology and trust boundaries

```text
Browser / mobile web
  ├─ Public pages and marketplace discovery
  ├─ Supabase Auth session (publishable key)
  └─ Next.js server routes (same-origin HTTPS)
       ├─ Supabase Postgres/PostGIS RPCs + RLS
       ├─ Supabase Storage (private portfolio and verification buckets)
       ├─ Google Geocoding API v4 (server key only)
       ├─ Resend email API + signed webhooks
       ├─ Twilio SMS/WhatsApp API + status callbacks
       ├─ Google Calendar OAuth/API (optional)
       └─ Payment adapter (disabled until gateway approval)
 
Vercel
  ├─ Preview environment per feature branch
  ├─ Production environment (not changed by this work)
  └─ CI: install → dependency audit → typecheck → lint → tests → build
```

Security invariants:
- Browser uses the Supabase publishable key; never service-role.
- All exposed public tables retain RLS. Public marketplace data comes from privacy-safe projections/RPCs.
- Private mobile-base coordinates and exact private addresses are never included in public discovery payloads.
- Verification documents and private portfolio objects are not publicly readable. Signed portfolio URLs are issued only after server-side authorization.
- Provider/customer booking writes go through narrow, authorized RPCs; no direct client writes to booking lifecycle tables.
- External webhooks must verify provider signatures/tokens, reject replay/invalid payloads and be idempotent.
- All money amounts use integer minor units and currency snapshots. Never trust a price sent by the browser.
- Logs must not include access tokens, API keys, full addresses, verification documents or payment credentials.

## 7. Delivery milestones and exit criteria

### Current milestone status (19 December 2026)

| Milestone | Implemented and verified | Still required before exit |
|---|---|---|
| A — Provider onboarding and approval | Provider account/profile/service setup, private portfolio and verification upload, location/availability settings, admin moderation UI and DB transitions. Authenticated RLS ownership tests and the full rollback-only provider→approval→booking setup test pass. | Real independent provider onboarding, admin review and approval using non-synthetic accounts; confirm media upload and signed-document review in browser. |
| B — Discovery, booking and provider operations | Public search/profile, private-safe location projections, slot holds, customer booking/cancellation, provider accept/decline/start/complete, verified reviews and reputation. Ranking, review, booking and RLS SQL acceptance tests pass. | Real customer-to-approved-provider browser E2E, actual mobile destination geocoding after Google key is configured, and operational edge-case testing with genuine users. |
| C — Payments and reconciliation | Independent payment intent/capture/refund/settlement/webhook ledger, idempotency and append-only audit. Rollback-only ledger acceptance test passes. | Select and approve a Kenya-compatible gateway; implement its checkout/adapter and verified webhook integration; test sandbox receipts, deposits/balances, refunds and reconciliation. M-Pesa remains deferred. |
| D — SaaS subscriptions and monetization | Monthly/annual subscription schema, versioned plan catalogue, typed entitlements, admin plan controls and provider billing workspace. Admin catalogue acceptance test passes. | Approve plan prices/features, grace-period and cancellation policy, gateway, checkout/renewal execution, entitlement enforcement at feature gates and commercial commission rules. No plan/prices/commission are seeded. |
| E — Notifications and operations | Private booking outbox, retrying dispatcher, signed Resend/Twilio callbacks, user channel preferences, verified-phone/consent gate, phone OTP UI, idempotent 24-hour/2-hour reminder event generation with cancellation suppression, read-only admin delivery dashboard, pg_cron/pg_net/Vault infrastructure. Preference, booking-reminder and notification outbox acceptance tests pass. | Configure Supabase Auth phone provider, Resend/Twilio senders and secrets, approved WhatsApp templates, run live delivery tests, and activate Cron only after production URL approval. Broader monitoring, backup restore, rate limits and load tests remain. |

The SQL acceptance scripts use rollback-only transactions. They validate database contracts and authorization but do not substitute for browser testing with real provider/customer accounts. At the latest database check there are no independent provider accounts or persistent marketplace test records.


### Milestone A — Provider onboarding and platform approval
Complete independent provider account creation, profile/service setup, private portfolio and verification uploads, location/delivery configuration, availability, admin review and publish/reject workflow.
Exit criteria: owner can register; submit a complete provider profile; admin can review and approve; approved profile and services become discoverable; private verification data remains inaccessible to customers and unrelated providers.

### Milestone B — Discovery, booking and provider operations
Complete marketplace search, public profile, service/location choice, timezone-correct availability, five-minute slot holds, confirmation, customer booking list/cancellation, provider accept/decline/start/complete and event history.
Exit criteria: a real approved provider can publish a service; a real customer can find and book it; provider can process it; customer can cancel only before service begins; conflicts and duplicate requests are safely handled.

### Milestone C — Payment, receipts and reconciliation
Implement the payment adapter boundary and customer checkout; connect payment intents to provider attempts, deposit/balance policy snapshots, captured transaction records, refund/reconciliation and provider settlement. The database ledger is deployed already: `independent_appointment_payment_intents`, `independent_appointment_payments`, `independent_appointment_refunds`, `independent_provider_settlements`, `independent_payment_webhook_inbox` and append-only `independent_appointment_payment_events`. Direct anon/authenticated table access is revoked; server-side writes only. Payment status transitions are guarded, provider transaction references are unique, refund totals cannot exceed captured amounts, webhook event IDs are unique, and only signature-verified redacted webhook payloads may be stored. Commission defaults to zero until a commercial rule is approved. M-Pesa remains disabled until credentials are configured and sandbox/live activation is explicitly approved.
Exit criteria: every charge is idempotent, tied to a booking and currency/amount snapshot, callback verified, failures recoverable, refunds auditable and no appointment is marked paid from a browser assertion.

### Milestone D — SaaS subscriptions and marketplace monetization
Plan administration is implemented for platform admins, and provider billing visibility is implemented for provider owners/admins. Remaining work: monthly/annual checkout, entitlement enforcement at feature boundaries, invoice lifecycle, renewals, failed-payment grace period, cancellation, optional marketplace commission and provider statements. Do not create/publish prices or activate commission until business terms are approved.
Exit criteria: test subscription lifecycle works end-to-end in a sandbox; entitlement changes are enforced server-side; invoices and payment events reconcile; optional commission is separately recorded and reportable.

### Milestone E — Notifications, platform operations and production readiness
Finish live phone-verification acceptance, approved SMS/WhatsApp templates and live channel tests, activate the internal reminder schedule and external dispatcher schedule at release, broader admin audit/monitoring, backups/restore checks, rate limiting, accessibility, security review and load tests. The independent outbox, verified-phone/consent-gated channel enqueueing, signed provider delivery callbacks and read-only admin notification operations dashboard are implemented; actual delivery remains credential- and scheduler-dependent.
Exit criteria: delivery failures are visible/retryable; support/admin can investigate without exposing secrets; backup restoration is tested; CI is green; release checklist signed off.

## 8. Known blockers and honest readiness status

- Google Geocoding: route implemented; key not configured and live provider request not tested.
- Supabase schema: foundations and rollback-only SQL acceptance tests deployed/verified; no independent professional listings currently exist, so real booking/review lifecycle cannot be completed without onboarding a genuine provider and customer.
- Notifications: independent booking outbox, email/SMS/WhatsApp preference storage, explicit channel-consent timestamps, verified-phone gating and signed Resend/Twilio callback handlers are implemented. Resend/Twilio credentials, verified sender, webhook secrets/URLs, user-facing preference/phone-verification UI, approved WhatsApp templates, live channel tests and the production Cron schedule remain outstanding.
- Google Calendar: optional OAuth credentials and redirect URI remain to be configured.
- Payment gateway: no independent-marketplace checkout adapter is active. The independent payment ledger is ready for integration; Daraja/M-Pesa remains explicitly deferred. No payment has been charged or marked paid.
- Subscription plans/prices/commission: admin configuration UI and database controls exist, but no plans, prices or entitlements have been seeded. Commercial policy remains unapproved; no subscription checkout or recurring charge is active.
- Full browser E2E: still requires real test identities and an approved listing. Never seed persistent synthetic production records.
- Supabase advisor review (19 December 2026): direct `EXECUTE` grants were removed from `PUBLIC`, `anon` and `authenticated` on nine trigger-only functions. Live verification confirms all nine remain attached to one database trigger each, while `anon` and `authenticated` cannot invoke them directly. The application-level review enumerated 14 authenticated-callable SECURITY DEFINER functions in `public` (six subscription-admin RPCs, branch/membership authorization helpers, independent provider-account creation, and self-only notification-preference RPCs). All 14 have fixed function search paths; none is executable by `anon`. The six subscription-admin functions check `private.is_platform_admin()`; provider and branch helpers scope results to the caller's active memberships; provider-account creation derives ownership from `auth.uid()` and requires an active profile; notification preference RPCs are self-only and enforce verified-phone consent for SMS/WhatsApp. A read-only regression test was added at `supabase/tests/authenticated_security_definer_access_acceptance.sql` and executed successfully. A separate live rollback-only adversarial test used a non-admin authenticated identity and confirmed all six subscription-admin RPCs reject it with `platform_admin_required`; unrelated provider membership, billing and branch checks returned no access. The three additional authenticated-executable SECURITY DEFINER entries are PostGIS `st_estimatedextent` extension overloads in `extensions`, not Lilland application RPCs. No blanket revocations were applied to legitimate authenticated functions. Owner action remains required for leaked-password protection in Supabase Auth settings and the critical RLS-disabled private mobile-destination table documented below. The `btree_gist` extension was safely relocated to the existing `extensions` schema in migration `20261218234506`; live verification confirms version 1.7 and the new schema. The read-only regression assertions in `supabase/tests/security_advisor_hardening_acceptance.sql` pass against the live project and confirm all nine trigger grants, attachments, extension schema and policy optimization without creating test records. The remaining security warnings include leaked-password protection disabled (enable in Supabase Auth settings) and 86 INFO findings for RLS-enabled tables with no direct policies. A live privilege inventory confirmed all 86 also have no direct table privileges for either `anon` or `authenticated`, so they are not directly exposed through the Data API; preserve this deny-by-default posture and review any future direct-access requirement explicitly rather than adding blanket policies. Performance review: the existing salon `appointments` RLS policy was optimized in migration `20261218234437` by wrapping `auth.uid()` calls in scalar subqueries while preserving the authenticated-only policy and its membership predicates. A fresh advisor run no longer reports the RLS initplan warning. A targeted review of independent marketplace booking, private destination, review, settlement and notification tables found nine missing FK indexes; migration `20261218235000` added those indexes, and a live catalog check now confirms zero unindexed foreign keys across those five critical tables. The project-wide advisor still reports 222 unindexed foreign keys in the broader existing schema and 100 unused indexes. These are workload-dependent diagnostics: review high-volume legacy tables against query plans before adding more indexes, and do not bulk-delete unused indexes. The unused-index count rose after the new indexes were created because the new tables currently have no production workload; retain them for the intended FK lookup and parent-row maintenance paths.
- **Critical outstanding Supabase advisor finding (19 December 2026):** `private.independent_booking_destinations` currently has RLS disabled. A direct privilege check confirms `anon` and `authenticated` have no SELECT or INSERT privilege on this table, although both roles have `USAGE` on the `private` schema; the application currently reads it only through authorization-checking SECURITY DEFINER RPCs. The Supabase advisor nevertheless reports this as a critical RLS-disabled table. Do not dismiss the finding or assume schema privacy is a sufficient long-term control. Do not blindly apply the advisor's suggested `ALTER TABLE private.independent_booking_destinations ENABLE ROW LEVEL SECURITY` without first verifying the SECURITY DEFINER function owner/bypass behavior and re-running customer/provider destination RPC tests; enabling RLS without a carefully designed policy can break intended access. This requires explicit security review and owner approval. The advisor's broad schema scan also reports RLS-disabled Supabase-managed/internal tables (e.g. Vault/Auth/Realtime/extension internals); do not modify managed schemas as part of application hardening.
- Production deployment: not authorized by this work.

## 9. Final release checklist

- [ ] Local environment populated without committing secrets.
- [ ] Preview environment configured independently from production.
- [ ] Supabase project ref verified; no replacement project created.
- [ ] Google address lookup succeeds and invalid/unavailable API responses degrade safely.
- [ ] Provider onboarding and moderation accepted by real user roles.
- [ ] Customer booking, provider operations and cancellation accepted end-to-end.
- [ ] RLS and private storage tests pass under authenticated and anonymous roles.
- [ ] Independent booking email verified using test recipients and signed Resend webhook callbacks.
- [ ] SMS/WhatsApp preferences, verified-phone consent, templates and live channel tests completed before enabling those channels.
- [ ] Payment and subscription sandboxes pass before any live credentials are enabled.
- [ ] Backup restore, monitoring, rate limiting and operational runbooks tested.
- [ ] CI passes; production release and main-branch merge separately authorized.
