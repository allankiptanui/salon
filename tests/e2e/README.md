# Guest account browser and real integration tests

## Deterministic browser tests

`npm run test:e2e` runs the Chromium tests that stub the booking and Supabase HTTP boundaries. They cover the compulsory signup gate and the existing-customer sign-in/claim path without creating live appointments or sending email.

Install the browser runner locally with `npm install --no-save --package-lock=false @playwright/test@1.58.2`, install Chromium with `npx playwright install chromium`, then run `npm run test:e2e`.

## Real Supabase Auth + Mailpit test

The **Guest account real E2E** GitHub Actions workflow is manually dispatched. It requires both a workflow confirmation and a repository secret acknowledgement before it touches the configured database. The project must be dedicated to disposable test data and must not contain production or customer records.

The real flow creates a unique stylist, service, schedule, and temporary booking/cancellation policy versions; creates a guest appointment through the real Next.js API; creates a customer using the real signup API; routes the generated Supabase Auth invitation message to the local Mailpit service; opens the actual verification link in Chromium; sets a password through Supabase Auth; claims the saved appointment through the real claim endpoint; and checks the appointment, auth user, and single-use claim records through the database API.

The E2E email transport is enabled only when `E2E_TEST_MODE=1` and the configured email endpoint uses a loopback host. The workflow uses Mailpit and a fake Resend key; it must not send customer mail through Resend.

### Required GitHub Actions secrets

Configure these repository secrets before dispatching the workflow:

- `E2E_SUPABASE_URL`: URL of a dedicated disposable Supabase project.
- `E2E_SUPABASE_PROJECT_REF`: exact project reference for that URL.
- `E2E_SUPABASE_SERVICE_ROLE_KEY`: service-role key for that disposable project only.
- `E2E_SUPABASE_PUBLISHABLE_KEY`: publishable key for the same project.
- `E2E_DISPOSABLE_PROJECT_ACK`: exactly `I_CONFIRM_THIS_IS_A_DISPOSABLE_SUPABASE_PROJECT`.

The Supabase project must already have the feature branch's schema and guest-booking migrations applied, an active `lilland-salon` salon with an active primary branch, active adult/child age categories (the seeder creates only missing categories), and the necessary settings. In Supabase Auth URL configuration, allow `http://127.0.0.1:3000/auth/complete` as a redirect URL.

The seeder records unique fixture identifiers before database writes. It creates a dedicated stylist and service, then temporarily replaces currently published booking and cancellation policy versions because the policy table permits only one published version per policy key. Cleanup removes test appointments, users, service and temporary policies and restores the previously published policy versions. Run this only against a disposable project; never point it at the Lilland production database.

The workflow is not triggered by pushes. GitHub requires a `workflow_dispatch` workflow file to exist on the repository's default branch before it can be manually dispatched. This file is intentionally committed only to the feature branch, so it will become dispatchable after it is included in the default branch through an approved pull request/merge; the run can then target this feature branch. Do not merge it merely to enable a test without reviewing the branch first. Once available, run it through **Actions → Guest account real E2E → Run workflow**, with the confirmation checkbox selected and the secrets configured. A green mocked browser test is not evidence that the real Supabase email verification and appointment claim test passed.
