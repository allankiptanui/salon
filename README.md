# Lilland Salon — standalone booking system

Own project, own database. Stack: Next.js 15 (App Router) · TypeScript · Tailwind · Supabase (Auth + Postgres).

## Independent marketplace infrastructure

- [Infrastructure, environment variables and milestone runbook](docs/INDEPENDENT_MARKETPLACE_INFRASTRUCTURE_AND_MILESTONES.md) — environment variable names, credential setup instructions, security boundaries, current readiness and milestone acceptance criteria.

## Local development (existing salon database)

Use the existing Supabase project already connected to the `phase-2-payment-completion` branch. Do **not** create another Supabase project and do not replay the migrations against the existing database.

1. Check out the current independent-marketplace working branch: `git fetch origin`, then `git checkout feature/independent-marketplace-booking` and `git pull origin feature/independent-marketplace-booking`.
2. Install the locked dependencies with `npm ci` (Node.js 22 recommended; CI runs Node.js 22).
3. Copy `.env.example` to `.env.local` (`Copy-Item .env.example .env.local` in PowerShell).
4. In `.env.local`, use the existing project's values for `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. For privileged server routes, set the preferred server-only `SUPABASE_SECRET_KEY`; `SUPABASE_SERVICE_ROLE_KEY` is supported only as a legacy fallback. Set `NEXT_PUBLIC_SITE_URL=http://localhost:3000`. Keep `.env.local` private and never commit it.
5. Do not add live Daraja credentials or attempt real STK Push callbacks from localhost. M-Pesa integration is being handled as the final implementation stage; localhost cannot receive Safaricom callbacks without a separately configured secure HTTPS callback endpoint.
6. Start the app with `npm run dev` and open `http://localhost:3000`. Use the existing test accounts and current database records. Do not run seed scripts or destructive SQL against the shared database.
7. Optional checks: `npm run typecheck`, `npm run lint`, `npm test`, and `npm run build`.

For a fresh, isolated installation only, create a separate Supabase project and follow the migration instructions in the dedicated deployment documentation. That is not the workflow for this branch.
5. Make yourself admin, and create a stylist (SQL Editor; replace emails; the stylist must sign up first):
```sql
update public.profiles set role='admin' where email='YOU@EXAMPLE.COM';

update public.profiles set role='staff' where email='STYLIST@EXAMPLE.COM';
insert into public.staff_profiles (user_id) select id from public.profiles where email='STYLIST@EXAMPLE.COM';
insert into public.staff_services select sp.user_id, s.id from public.staff_profiles sp, public.salon_services s;
insert into public.staff_hours select sp.user_id, d, '09:00', '18:00' from public.staff_profiles sp, generate_series(1,6) d;
```
6. `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`.


## Independent professional marketplace — infrastructure and delivery

The independent-professional marketplace uses the existing Lilland Salon Supabase project and remains separate from salon appointment and payment aggregates. It includes provider onboarding, private verification/portfolio storage, public discovery, independent booking lifecycle, customer cancellation, provider operations and verified reviews.

- Environment variable inventory, key acquisition instructions, secret boundaries, infrastructure topology, milestone plan and release checklist: [docs/INDEPENDENT_MARKETPLACE_INFRASTRUCTURE_AND_MILESTONES.md](docs/INDEPENDENT_MARKETPLACE_INFRASTRUCTURE_AND_MILESTONES.md).
- Copy `.env.example` to `.env.local`; never commit local secrets.
- Google Geocoding API v4 requires the server-only `GOOGLE_MAPS_API_KEY`. Address lookup is unavailable until you configure it.
- Resend, Twilio and Google Calendar credentials are optional until their corresponding integrations are tested and enabled.
- M-Pesa/Daraja credentials remain blank and payments remain disabled until the later payment milestone and explicit activation.
- No subscription plans, prices or marketplace commission values are preconfigured. Commercial settings require approval.
- This branch is not a production release. Do not merge it into `main` or deploy production without separate approval.


## What exists (Module 1: foundation)
- Roles: customer / staff / manager / admin, one permission map (`lib/permissions.ts`), enforced server-side.
- Auth: sign up, sign in, sign out, email-confirm callback, suspended accounts blocked.
- Booking engine in Postgres: slots by stylist hours, 30-min grid, 1h lead time, **database-level double-booking guard**, idempotent booking, status rules + audit log + notifications.
- API v1: `GET /api/v1/salon/services`, `GET /api/v1/salon/slots?service&staff&date`, `POST /api/v1/salon/appointments` (header `Idempotency-Key`), `GET /api/v1/salon/appointments?page&pageSize`, `PATCH /api/v1/salon/appointments/:id` `{status}`.
- Home page per role listing real appointments.

## Module 2: customer portal (done)
Booking wizard (service → stylist → date → time → confirm), my appointments (upcoming/past, paginated, cancel with confirmation), notifications (unread badge, mark all read), profile (name/phone), change password, forgot/reset password. API: `PATCH /api/v1/me`, `GET /api/v1/notifications`, `POST /api/v1/notifications/read`.

## Module 3: staff portal (done)
Run `supabase/migrations/0003_staff_rules.sql`. Stylist home (today, awaiting confirmation, month totals, next up), day schedule with customer name/phone/notes and Confirm / Decline / Complete / No-show / Cancel (confirmation dialog on destructive actions), history + recent activity, read-only working hours, notifications, profile. Rule: complete/no-show only after the start time.

## Setup note: grants (0004)
Run `0004_grants.sql` after 0002/0003: some Supabase projects don't give the server role access to new tables, which shows up as "permission denied for table profiles".

## Module 4: manager dashboard (done)
Run `supabase/migrations/0005_manager.sql`. Dashboard computed inside Postgres (revenue vs last month, completed, bookings, no-show rate, avg ticket, customers new/active/retention, 14-day charts, team table). Bookings (filters + status actions + pagination), Services (add / edit / hide / soft-delete), Team (services + weekly hours + active, saved atomically), Customers (search, visits, spend, last visit), Reports (CSV export with formula-injection protection). Admins can use all manager pages too.

## Module 5: admin centre (done)
Run `supabase/migrations/0006_admin.sql`. Admin-only pages: Users (search, filter, change role, suspend / restore with confirmation dialogs, CSV export), Audit log (filter, paginate, CSV export by date range), Settings (salon details, minimum booking notice, customer cancellation window, notify a group of people, security overview). Rules enforced in the database: only admins act, never on yourself, a stylist with upcoming bookings cannot be demoted or suspended, suspending a customer frees their upcoming slots, every change is audited. Suspending also bans the login in Supabase Auth.

## Roadmap (next modules)
Frontend redesign R1 to R5 done · 6 M-Pesa payments (STK Push) · 7 email/SMS notifications · 8 end-to-end + load tests · 9 deployment docs.

## Security notes
Browser code uses only the Supabase publishable key. Authenticated browser operations are limited by RLS and narrow RPC permissions; sensitive privileged operations run through server routes using the server-only secret key. Never put `SUPABASE_SECRET_KEY` or the legacy `SUPABASE_SERVICE_ROLE_KEY` in a `NEXT_PUBLIC_` variable.


## Redesign R1: design system and app shell

- **Tokens** (`app/globals.css`, `tailwind.config.ts`): ivory / champagne / charcoal with restrained gold, light and dark. Gold is decorative only; text and controls use the darker `brand` and `ink` colours (all pairs checked against WCAG AA). Existing class names (`btn`, `field`, `card`, `label`, `bg-brand` ...) are kept, so every page picks up the new look.
- **Fonts**: Cormorant Garamond (headings) + Inter (UI) through `next/font`, self-hosted at build time.
- **Components** (`components/ui/`): Dialog and ConfirmDialog (native `<dialog>`: focus trap, Esc, backdrop), Toast (`useToast()`), StatusBadge, StatCard, PageHeader, EmptyState, Skeleton, Pagination, Logo. Utility classes: `btn`, `btn-gold`, `btn-ghost`, `btn-danger`, `btn-sm`, `field`, `card`, `badge`, `skeleton`, `table-clean`, `eyebrow`.
- **Shell** (`components/shell/`, `lib/nav.ts`): collapsible sidebar on desktop, drawer on mobile, header with breadcrumbs, unread bell and profile menu, skip-to-content link. `/app/*` is `noindex`.
- All five hand-made confirmation dialogs now use `ConfirmDialog`.
- Removed the temporary `api/v1/debug-session` route and the unused `components/sign-out.tsx`.

## Redesign R2: public website and photos

1. Run `supabase/migrations/0007_media.sql` in the Supabase SQL Editor (creates the `salon-media` Storage bucket, photo columns, `gallery_images`, and the "opening hours" setting). Safe to run twice.
2. Add `NEXT_PUBLIC_SITE_URL` to `.env.local` (your real address in production).
3. Sign in as manager or admin: **Gallery** (menu) to upload photos, **Services** for a photo per service, **Team** for a photo and short introduction per stylist, **Settings** (admin) for phone, address and opening hours.

Public pages: `/` (hero, services, team, gallery preview, why book with us, visit us), `/services`, `/gallery` (lightbox), plus `sitemap.xml` and `robots.txt`. Sections hide themselves when they have no data, and nothing is invented: no testimonials exist in the system, so there is no testimonials section. Pages refresh every 5 minutes.

Uploads: only managers/admins, JPG/PNG/WebP up to 5 MB, file type checked from the file's bytes, random file names, old photo deleted on replace, every change audited. Visitors can only read public image URLs; the browser never writes to the database or storage.

## Redesign R3 to R5

- **Booking:** four steps (service, stylist, date and time, review), calendar picker, time slots grouped into morning/afternoon/evening, confirmation screen with an "Add to calendar" file. Same API as before.
- **Dashboards:** new greeting, stat cards and empty states for every role. **Calendar** (day/week/month; managers see all stylists, stylists see their own). **Customers** list and a customer profile page with history and totals. **Reports** shows the month at a glance plus the CSV download.
- **Sign-in and sign-up:** split-screen layout, show/hide password, inline validation, strength hint. After login you return to the page you wanted (`?next=`, same-site paths only).
- Full summary, file list and remaining issues: `docs/REDESIGN.md`.


## Environment credentials

See [Environment variables and credential setup](docs/ENVIRONMENT_VARIABLES_AND_CREDENTIAL_SETUP.md) for every required/optional variable, where to obtain provider credentials, key restrictions and deferred integrations.
