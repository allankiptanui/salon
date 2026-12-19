# Professional application lifecycle test fixtures

These fixtures are deliberately synthetic and must only be used against a dedicated,
isolated Supabase test project. The current branch has no Supabase development branch, and
the live Lilland project must not be used as a substitute.

## Browser-mocked fixture

The Playwright route `/__e2e/professional-application` is available only when
`E2E_MOCKS_ENABLED=true` and `NODE_ENV` is not production. It renders the actual moderation
and provider setup client components with synthetic records. The Playwright web server sets
the flag locally and points Supabase at an unreachable loopback URL. API requests are
intercepted by Playwright; no Supabase account or database is needed.

## Isolated database fixture requirements

When a separately authorized test project is available, provision two dedicated Auth users:

| Fixture | Required state |
|---|---|
| Professional | Email confirmed; active independent provider account; owner membership; application and profile linked |
| Platform reviewer | Email confirmed; active admin profile; not suspended or deleted |

Create one application lifecycle per test run. Use unique email addresses and fresh UUIDs.
Do not reuse customer, salon employee, production administrator or production professional
accounts.

The professional fixture should include:
- A draft independent professional profile owned by the professional user.
- One active independent service with a delivery mode.
- An active independent studio/meeting point for studio mode, or mobile base and service
  area for mobile mode.
- One active availability rule.
- One professional verification row in `submitted`, `under_review` or `verified`.
- The application linked to the exact provider account and professional profile, with
  matching delivery modes.

The reviewer fixture must have the platform-admin role in trusted database state. A browser
claim or user-editable metadata is not an acceptable substitute.

## Required isolated lifecycle assertions

1. Submit as the professional: application becomes `submitted`; profile becomes
   `pending_review`; one submission event is appended.
2. Review as the administrator with `approve`: application becomes `approved`; profile
   becomes `published` and discoverable; reviewer and timestamp are recorded.
3. In a separate fresh fixture, review with `request_changes`: application becomes
   `changes_requested`; profile becomes `rejected` and not discoverable; reviewer note is
   visible to the owner; the owner can edit and resubmit.
4. In a separate fresh fixture, review with `reject`: application becomes `rejected`;
   normal resubmission is denied.
5. Confirm a non-admin, suspended admin, deleted admin, anonymous caller and professional
   attempting to review another user's application are denied by the database function.
6. Confirm repeated or stale decisions fail without changing either lifecycle record or
   appending a second decision event.
7. Confirm event rows cannot be updated/deleted directly, and the intended account deletion
   cascade remains possible.
8. Confirm no profile becomes discoverable before approval.

## Current execution boundary

The mocked Playwright browser tests can run in normal CI without credentials. Database-backed
lifecycle tests remain pending until an isolated Supabase test project is explicitly supplied
or authorized. This document is a fixture specification, not a database seeding script; it
does not create users, write rows, or run migrations.
