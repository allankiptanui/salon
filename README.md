# Lilland platform

Lilland is being reconciled into two independently deployable products that share one identity, provider and data foundation:

- **Salon** — salon operations, customer booking, workforce, inventory, finance and provider administration.
- **Marketplace** — public discovery and booking for salons and independent professionals.

## Current implementation status

The repository is currently **one Next.js App Router application**, not yet two separately deployable applications. Its route groups currently host:

| Surface | Routes |
|---|---|
| Salon public website | `/`, `/services`, `/gallery` |
| Salon role workspaces | `/app/[role]` |
| Independent provider workspace | `/provider` |
| Public Marketplace | `/marketplace` |
| Platform-owner control centre | `/platform-owner` |

The shared foundations include Supabase Auth, provider accounts, salon memberships, branch scope, platform capabilities, subscriptions, notifications and database authorization. Splitting the two applications into separate deployment roots remains an outstanding architecture task.

## Stack

- Next.js 15 App Router, React 19 and TypeScript
- Tailwind CSS
- Supabase Auth, PostgreSQL and Storage
- Vitest
- GitHub Actions for application and PostgreSQL acceptance

Use Node.js 22 and the committed lockfile.

## Local development

1. Install locked dependencies: `npm ci`.
2. Copy `.env.example` to `.env.local`.
3. Configure the existing Lilland Supabase project values. Do not create a replacement project or database.
4. Set `NEXT_PUBLIC_SITE_URL` to the correct local or preview origin.
5. Start the app with `npm run dev`.

Useful checks:

```bash
npm run verify:migrations
npm run typecheck
npm run lint
npm test
npm run build
```

Never place the Supabase secret/service-role key in a `NEXT_PUBLIC_*` variable or expose it to browser code.

## Database and migration discipline

The existing Supabase project is `lilland-salon` (`tqcrorcnawcdlvscztfr`). It is the shared database for the current implementation and the planned two-app architecture.

The active `supabase/migrations` directory contains **266 canonical migration files**. Their SQL contents have been verified byte-for-byte against the statements recorded in the existing database migration ledger. The manifest is:

- `docs/reconciliation/supabase-migration-ledger.csv`
- `docs/reconciliation/migration-reconciliation.md`

Legacy bootstrap scripts and non-ledger aliases are preserved outside the active migration directory under `supabase/migrations-archive/`. Do not apply those archived files.

Six later migrations remain staged in the active directory but are not recorded as applied in the live database. They require their own dependency review, security review and acceptance tests before any separate approval to apply them.

**Do not run `supabase db push`, replay historical migrations, reset the database or apply migrations to the live project without explicit approval.** Reconcile the local files with the manifest first and apply only reviewed forward migrations.

## Authorization and service-role use

- Request identity is derived from verified Supabase Auth claims.
- Salon role and branch scope are resolved from active database memberships; browser-supplied roles are not authoritative.
- Platform-owner routes require the server-side owner gate and an AAL2 session.
- The service-role client is server-only. Each call site must perform explicit authorization and tenant/record scoping.
- Database RLS, grants and controlled RPCs remain the final authorization boundary.

## Subscriptions and payments

- Subscription plans and prices are controlled by the platform owner; no plan catalogue is seeded by default.
- Subscription entitlement resolution remains in compatibility mode. Feature enforcement is disabled pending separate acceptance and rollout approval.
- The agreed seven-day trial and Free fallback must not charge a provider without explicit authorization and successful settlement.
- M-Pesa/Daraja remains disabled until payment acceptance is complete and separately approved. Do not add production credentials or enable charge flows as part of routine reconciliation.

## Quality gates

The Application CI workflow runs dependency security audit, typecheck, lint, unit tests and a production build. The Inventory PostgreSQL acceptance workflow runs against a disposable PostgreSQL 17 service; it does not require a separate paid Supabase project.

A green build alone is not release acceptance. Critical authenticated browser journeys, tenant isolation, database authorization and migration-ledger consistency must also pass.

## Release safeguards

- Work on `integration/full-reconciliation`.
- Keep `main` untouched until reconciliation and acceptance are complete.
- Use preview deployments for validation.
- Production deployment and live database writes require separate explicit approval.
- Do not seed production demo data.
- Do not request or place passwords, API secrets or payment credentials in chat or source control.

## Reconciliation records

See `docs/reconciliation/migration-reconciliation.md` for the live migration source recovery record and outstanding forward-migration list. Additional architecture, security and browser acceptance findings will be recorded there as the repository reconciliation proceeds.
