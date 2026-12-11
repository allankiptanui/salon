# Lilland Salon — Integration Tracker

## Integration branch

- Branch: `integration/lilland-real-world-platform`
- Starting point: `feature/salon-operations-workforce-redesign`
- Production branch: `main` (do not modify or deploy from this integration branch until acceptance)
- Working rule: preserve the existing implementation and reconcile divergent changes by reviewing file-level diffs, migrations, tests, and database state. Do not merge by branch name alone.

## Repository audit — 2026-12-11

The repository contains a substantial Next.js 15 / TypeScript / Supabase application, 122 Supabase migrations, role-specific application routes, customer engagement feed, versioned policy centre, workspace preferences, service management, media uploads, and an extensive Vitest suite.

The operations/workforce branch is the broadest integration base. GitHub reports it diverges from `main`: it is 1,662 commits ahead and 15 behind. Comparing `feature/salon-operations-workforce-redesign` with `main` shows a small set of unique main-side changes, notably the M-Pesa STK Push, callback and status routes, Daraja helper, booking wizard changes, environment example changes, and a welcome-page route rename. These changes require targeted reconciliation; the `FETCH_HEAD` artifact must not be carried into the product.

The following branches are older ancestors or substantially behind the integration base and must not be blindly merged:
- `phase-1-foundation-hardening`
- `phase-2-payment-completion`
- `phase-2-payments-notifications`
- `fix/vercel-homepage-route`

Existing pull requests #1, #2, #5 and #6 remain open. Review their unique changes and checks before closing or superseding anything. The CI run inspected for the operations/workforce head commit completed successfully; this is not a substitute for running checks on the integration branch after changes.

## Demo audit — Receptionist

The uploaded receptionist HTML is a browser-only simulation, not production code. Positive coverage includes branch switching, online bookings plus walk-ins in one list, customer lookup, deposit and balance recording, receipt printing, cash drawer, refund requests, and notifications.

Issues to correct before treating it as an implementation specification:
1. The demo's branch and identity selectors are client-side controls; they cannot establish authorisation.
2. Walk-in registration records a requested time without querying shared live availability or checking conflicts.
3. Guest/customer data is interpolated into `innerHTML` templates without a systematic HTML-escaping boundary. Treat customer-entered values as untrusted.
4. The receptionist status editor exposes broad status choices; production transitions must be enforced server-side and role-scoped.
5. A demo cash-drawer close stores the counted amount as a zero-value movement note, not as a first-class immutable close/reconciliation record.
6. The UI offers Card, Bank transfer and M-Pesa labels, but the simulation does not execute or verify those payment rails.
7. CSV/reporting output is demo data and must not be represented as authoritative financial reporting.

Production acceptance must prove branch scoping, shared booking/queue concurrency, idempotent payments, server-side status transitions, immutable cash events, manager-approved refunds/waivers, receipt traceability, audit logs, and privacy-safe customer search.

## Demo audit — Manager

The uploaded manager HTML is also an in-memory simulation. It covers bookings, payments, staff clocking, breaks, refunds, cash, leave, overtime, referrals, complaints, incidents, targets, reports, and an audit display.

Issues to correct before using it as an implementation specification:
1. Manager/Admin/Owner switching is a demo convenience, not an authentication or permission boundary.
2. Several actions update local arrays and browser state only; no persistence, concurrent-write protection, or server audit exists.
3. Branch-filtered views and aggregate reports need tests proving every query is scoped to the actor's authorised branches.
4. Refund limits, deposit overrides, staff access, global promotions and owner controls must be enforced in database/API policies, not hidden buttons.
5. Cash close and target summaries are not the fortnightly manager reconciliation with admin verification against branch targets.
6. Break, overtime, attendance and exception flows must use authoritative server timestamps, approved workflow transitions, and immutable audit records.
7. CSV values must be escaped against spreadsheet formula injection; customer/staff fields must be safely rendered.

## Approved build sequence

1. Complete branch and code reconciliation; preserve production `main`.
2. Fix and test Receptionist and Manager demo workflow gaps; then map accepted demo interactions to existing production pages and APIs.
3. Build the unified role UI using the demos as workflow references, not as a replacement for the existing RBAC architecture.
4. Separate **Business settings** (salon identity, branches, hours, services, deposits, payments, policies, notifications and operational rules) from **App / personalisation settings** (appearance, theme, density, accessibility, navigation preferences, locale, date/time/number formats and personal notification preferences).
5. Add the genuine customer discovery/feed experience with moderation, scheduling, branch targeting, expiry, media, and real content. Do not fabricate reviews or testimonials.
6. Expand the service catalogue to 100 well-described services with category, duration, KES price, staff eligibility, branch availability, active state and image metadata.
7. Build deterministic, repeatable demo-data tooling for 1,000 customers, 100 stylists, 20 receptionists, 10 managers, 2 admins, 1 owner, and 100 services. Use synthetic identities and isolated staging only; never create fake Auth identities or seed these records into the live salon database.
8. Run migration verification, RLS/RBAC tests, unit/integration/E2E tests, accessibility checks, performance checks, and local end-to-end acceptance.
9. Deploy only after explicit acceptance, using the approved Vercel project/environment and production migration procedure. Do not expose secrets in commits or browser bundles.

## Seed-data invariants

- Seed command must require an explicit staging/demo environment acknowledgement and fail closed against production.
- Use deterministic IDs/seed keys and upserts so reruns do not duplicate records.
- Keep synthetic users clearly marked as demo data; use reserved non-deliverable email domains and non-routable/test phone values.
- Respect actual schema relationships, salon tenancy, branch assignments, role constraints and Auth foreign keys.
- Do not store plaintext passwords or reuse real customer/staff contact information.
- Report expected vs inserted vs skipped counts and support a dry-run mode.
- Prefer a separate staging Supabase project. Do not truncate or overwrite existing salon data.

## Current status

- [x] Integration branch created from the operations/workforce branch.
- [x] Initial repository, branch divergence, open PR and CI audit recorded.
- [x] Receptionist and Manager demo limitations identified.
- [ ] Reconcile main-side M-Pesa and booking changes.
- [ ] Complete code/migration/security audit and establish local baseline.
- [ ] Fix demo workflow defects and implement role UI changes.
- [ ] Build safe synthetic seed tooling and 100-service catalogue.
- [ ] Run acceptance suite.
- [ ] Deploy after explicit approval.
