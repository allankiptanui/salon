# Isolated Mailpit email tests

These tests capture email locally. They do not use Resend credentials, deliver to the public internet, connect to Supabase, or modify the production database.

## Requirements

- Docker Desktop / Docker Engine with the Compose plugin
- Node.js 22 and npm dependencies installed

## Start Mailpit

```bash
docker compose -f docker-compose.mailpit.yml up -d
```

Open the local inbox at http://127.0.0.1:8025. SMTP is exposed only on 127.0.0.1:1025.

## Run the acceptance test

PowerShell:

```powershell
$env:MAILPIT_SMTP_HOST = "127.0.0.1"
$env:MAILPIT_SMTP_PORT = "1025"
$env:MAILPIT_API_URL = "http://127.0.0.1:8025"
$env:RESEND_API_KEY = "mailpit-test-only"
$env:RESEND_FROM_EMAIL = "Lilland Test <test@lilland.test>"
npm run test:mailpit
```

Bash:

```bash
MAILPIT_SMTP_HOST=127.0.0.1 MAILPIT_SMTP_PORT=1025 \
MAILPIT_API_URL=http://127.0.0.1:8025 RESEND_API_KEY=mailpit-test-only \
RESEND_FROM_EMAIL='Lilland Test <test@lilland.test>' npm run test:mailpit
```

The sentinel API key selects the test-only SMTP adapter. That adapter is disabled when `NODE_ENV=production`, and it rejects non-loopback hosts or any SMTP port other than 1025. The regular Resend HTTP integration remains the production path.

The acceptance test clears the disposable Mailpit inbox, sends a message through the application's notification transport, and verifies the captured recipient, subject and body using Mailpit's local HTTP API.

## Stop and remove test data

```bash
docker compose -f docker-compose.mailpit.yml down -v
```

## CI

The CI workflow runs the same acceptance test against an ephemeral Mailpit service container. The Mailpit inbox and database are not persisted between CI jobs.

## Boundaries

- Do not set `RESEND_API_KEY=mailpit-test-only` in production or any public deployment.
- Do not expose Mailpit's SMTP or web ports to a public network.
- This verifies transport capture, not production Resend deliverability, DNS authentication, bounce/complaint webhooks, or Supabase queue processing.
- No production migration or database operation is part of this test.
