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


## Live Supabase audit — read-only, 2026-12-11

Connected projects discovered:
- `lilland-salon` (`tqcrorcnawcdlvscztfr`): active, PostgreSQL 17, 108 recorded migration entries, no Supabase development branches.
- `lilland` (`btbifhstsaqcyvwpdozg`): active but has no recorded migrations and contains unrelated starter tables/data. It is not an established Lilland Salon staging environment and must not be assumed safe for bulk seeding.

The current `lilland-salon` database read-only snapshot:
- 9 Auth users and 9 profiles.
- 4 customer profiles, 2 active stylist profiles, 1 receptionist, 1 manager, 1 admin.
- Memberships: 1 owner, 1 manager, 1 receptionist, 2 staff.
- 2 active branches: Main Branch (primary) and Rongai.
- 6 active services.
- 1 salon customer association row (investigate before any seed or tenant count assumptions).

The repository contains 122 migration files. The live migration ledger contains 108 entries. The 14 legacy files `0002`–`0014` are not in the current ledger, consistent with the repository's historic SQL-editor migration workflow. Their tables and payment structures already exist in the live database. **Do not replay those legacy migrations**; reconcile their effects against the actual schema and preserve the existing `salon_payments` ledger.

Supabase security/performance advisors returned four warnings:
- Leaked-password protection is disabled in Auth.
- The appointments RLS policy has an auth-function init-plan performance warning.
- `public.can_read_salon_branch(uuid,uuid)` is a SECURITY DEFINER function executable by authenticated users. Its current definition uses `auth.uid()` and only returns whether the caller has an active manager/receptionist assignment to the requested branch; this appears intentional for the appointments RLS policy, but its exposure should be explicitly documented and retained only if required.
- `btree_gist` is installed in `public`.

No critical advisor findings were returned in this warning-level query. These warnings remain release-gate items, not permission to change live settings during this audit.

## Further UI audit findings

- Receptionist production home already links to the walk-in route, but the shared sidebar omitted it. The integration branch now adds `/walk-ins` and a regression assertion.
- The customer home already renders favourites, stylist discovery, verified-review recommendations, loyalty summary and up to five active branch-targeted feed items. This is a useful foundation, but it is not yet a dedicated For You experience with a clear ranking model, service cards, saved interests, content provenance and recommendation explanations.
- Account personalisation already lives under Profile & preferences and is correctly distinct from Business settings. Current persisted display preferences cover theme, text size, contrast, reduced motion and link underlining. The wider app-personalisation scope should add density, navigation/sidebar behaviour, locale, date/time/number formats and role-aware dashboard layout without leaking into salon-wide settings.
- The Business settings page is admin-only and links to branches, policies, deposit waiver, loyalty/referrals, commissions, workforce, reviews, reports and engagement. It should be reorganised into explicit business domains rather than one mixed configuration screen.

## Data provisioning decision gate

Do not create 1,133 synthetic Auth accounts or 100 services in either connected project yet. The first project is the existing salon database; the second project is not a clean staging environment. A dedicated Supabase development branch or separate staging project must be selected and any additional compute cost approved before seed execution. Seed tooling can be prepared in Git without touching live data.
