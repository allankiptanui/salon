# Guest booking browser tests

These Playwright tests run the Next.js app in a browser with the booking, email-verification and Supabase HTTP boundaries stubbed. They never create real appointments, send email, or connect to a salon database.

Install the test runner locally with `npm install --no-save --package-lock=false @playwright/test@1.58.2`, install Chromium with `npx playwright install chromium`, then run `npm run test:e2e`.

The first scenario drives the public booking UI through the compulsory signup gate and asserts that password creation is deferred until email verification. The second drives the existing-customer sign-in path and asserts that the pending guest appointment is claimed before the customer is redirected into appointments.

These are deterministic browser-flow tests, not a substitute for a separate disposable-Supabase/Mailpit integration test of actual email delivery and database RPC behavior.
