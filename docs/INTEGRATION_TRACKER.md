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
7. Build deterministic, repeatable demo-data tooling for 1,000 customers, 100 stylists, 20 receptionists, 10 managers, 2 admins, 1 owner, and 100 services. Use synthetic identities in a separate `lilland-demo` tenant in the existing Supabase project (the user approved this because a dedicated Supabase branch is unaffordable); never associate demo users or records with the real `lilland-salon` tenant. Do not create Auth users until the trigger-isolation migration is applied and verified.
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


## Service catalogue draft

- Drafted `supabase/seed/service-catalogue.json`: exactly 100 fixed-price services across 12 categories, in KES.
- Each row has a unique slug, customer-facing description, 15-minute-grid duration, integer price, image alt text and a service-specific image-generation brief.
- Existing service names and their current prices/durations are represented in the catalogue (Signature Haircut, Beard Trim & Shape, Braiding, Deep Conditioning, Glow Facial and Beard trimming) to avoid accidental duplicate offerings during reconciliation.
- Draft price range: KES 500–12,000. These are proposed launch prices, not approved business prices. Public Kenyan salon menus vary substantially by location, product inclusion, length and stylist level; validate the Lilland price book before activating all 100 services.
- The current service table has `image_path` but no category/slug/featured/sort-order columns. Additive schema work is required before category-aware catalogue management can be fully implemented.
- `tests/service-catalogue.test.ts` validates 100 records, 12 categories, unique slugs/names, valid durations, positive integer KES prices and complete image briefs.

## For You experience — target behaviour

Build a dedicated customer route rather than stretching the dashboard into an endless feed. Use first-party salon content and operational data only:
- Editorial cards: approved care tips, aftercare, seasonal guidance, salon announcements and real offers with start/end dates.
- Service cards: the 100-service catalogue, actual KES price/duration, real service image, branch availability and direct booking CTA.
- Stylist cards: active stylists at the customer's selected branch, real bio/photo, favourite control and verified-review summaries only when sufficient published reviews exist.
- Personal relevance: recent completed service history, saved stylists, selected branch, explicitly chosen interests and service availability.
- Discovery sections: popular services from real completed bookings, new services, recently viewed/saved services and relevant aftercare.
- Ranking should be explainable and deterministic (relevance, branch availability, recency and verified engagement), with no fake ratings, fabricated testimonials, invented scarcity or paid placement disguised as organic recommendations.
- Add first-party impression/click/save/book events only after a privacy and retention review. Enforce content expiry, branch audience, customer consent and frequency caps.

## Settings information architecture

**Business settings** are salon-owned configuration and require business authority:
1. Salon identity and public profile.
2. Branches, contacts, location, operating hours and holidays.
3. Service catalogue, categories, durations, prices, add-ons and staff eligibility.
4. Deposits, booking holds, M-Pesa, balance settlement, refunds and manager limits.
5. Workforce rules: attendance, breaks, overtime, leave, staff schedules and transfers.
6. Customer experience: waitlist, walk-ins, referrals, loyalty, offers and reviews.
7. Policies: booking, cancellation, deposit, refund, privacy, accessibility, staff conduct and incident escalation; versioning, effective dates and acknowledgement.
8. Notifications and integrations: email, SMS, WhatsApp, Google Calendar and analytics.
9. Roles, branch assignments, approval thresholds, audit and data retention.

**App / personalisation settings** are account-owned and available according to role:
1. Appearance: system/light/dark theme, accent palette, density and compact/comfortable layout.
2. Accessibility: text scale, contrast, reduced motion, keyboard focus and link emphasis.
3. Workspace: dashboard widgets, sidebar collapse, preferred landing page, saved filters and calendar defaults.
4. Locale: English/Kiswahili, Africa/Nairobi timezone, date/time/number formats and KES display.
5. Communication: transactional channel preferences and separate marketing consent.
6. Account: profile, password, active sessions and privacy controls.

Business settings must never overwrite a user's personal preferences. A salon-wide theme may set the default, but each user can retain an allowed personal override. Existing `user_workspace_preferences` JSONB is the persistence foundation; extend its validated schema deliberately rather than storing arbitrary client JSON.

## Population targets

The target dataset is 1,133 synthetic identities: 1,000 customers, 100 stylists, 20 receptionists, 10 managers, 2 admins and 1 owner, plus 100 active services. The initial branch distribution proposal is 50 stylists, 10 receptionists and 5 managers per branch; admins and owner have salon-wide authority. Final provisioning must reconcile the existing owner and account records in the isolated staging environment rather than duplicate them.


## Divergent branch reconciliation disposition

- `main` is 15 commits ahead of the operations/workforce base but the base is 1,662 commits ahead of `main`. The main-only file set is `.env.example`, `FETCH_HEAD`, three legacy M-Pesa routes, `app/welcome/page.tsx`, `components/booking-wizard.tsx` and `lib/mpesa/daraja.ts`.
- The `FETCH_HEAD` file is a local Git artifact and must not be committed.
- The operations/workforce base already has the more complete tenant-scoped payment ledger, payment creation and balance-settlement routes, callback inbox/replay, provider query handling and migrations `0012`–`0014`. Do not import the parallel main-side Daraja implementation without a focused compatibility review; it would duplicate the current payment surface.
- The feature branch already contains the welcome route and a more developed booking wizard. Preserve those versions. Reconcile any missing environment variable names individually, not by replacing the full file.
- The Vercel Analytics branch is 3 commits ahead of the feature base but 1,662 commits behind it. Its package manifest would downgrade Next.js from 15.5.29 to 15.5.10 and Zod from 4.6.7 to 3.23.8. Do not merge its stale lockfile. Reimplement only the analytics component/dependency later and regenerate the lockfile against the current dependency graph.
- The older Phase 1 and Phase 2 branches are behind the operations/workforce base; their changes are already represented in the broader branch history. Existing PRs #1, #2, #5 and #6 are review artifacts and will not be merged or closed automatically.

## Integration CI

The CI workflow now includes `integration/lilland-real-world-platform` for push and pull-request checks. The run on the navigation and workflow change completed successfully, including dependency audit, typecheck, lint, unit tests and production build. Catalogue commits also completed the same checks successfully. Subsequent documentation-only audit changes are still being checked.


## Demo-seed safety re-audit — 2026-12-11

The live database trigger was inspected directly. `public.handle_new_user()` creates a `profiles` row and automatically inserts every new Auth user into `salon_customers` for the tenant whose slug is `lilland-salon`. This includes users created through the Auth Admin API unless the trigger is changed first. Creating demo Auth users in the shared Supabase project without a trigger safeguard would contaminate the real salon's customer list.

**Hard gate before any demo seed:** add and verify a migration that explicitly identifies demo users (using trusted Auth metadata and/or a dedicated profile flag) and skips the automatic association with `lilland-salon`. The demo seed must then associate users only with the `lilland-demo` tenant. The profile trigger currently defaults every new profile to global role `customer`; the seeder must assign the intended global role through a trusted service-side operation after profile creation, and use salon memberships for tenant roles. The `profiles.role` check does not include `owner`; ownership is represented by the salon membership role, while the global profile role remains an allowed value such as `admin`.

No demo users, demo salon, branches, services, or migrations have been written to the live database. No Vercel deployment has been made. Existing production Auth users, customer associations, appointments, payments, and services remain out of scope for the seed.

The demo catalogue's `beard-trimming` image alt text was corrected from an unrelated scalp-fade description to beard trimming.
