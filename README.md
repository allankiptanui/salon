# Lilland Salon — standalone booking system

Own project, own database. Stack: Next.js 15 (App Router) · TypeScript · Tailwind · Supabase (Auth + Postgres).

## Setup (clean machine)
1. `npm install`
2. Create a Supabase project. SQL Editor: run `supabase/migrations/0001_profiles.sql`, then `0002_salon_core.sql`, then `supabase/seed.sql`.
3. `copy .env.example .env.local` (Windows) and fill the 3 Supabase keys. Auth → Providers → Email: turn off "Confirm email" for local dev.
4. `npm run dev` → http://localhost:3000 → create an account (you are a *customer*).
5. Make yourself admin, and create a stylist (SQL Editor; replace emails; the stylist must sign up first):
```sql
update public.profiles set role='admin' where email='YOU@EXAMPLE.COM';

update public.profiles set role='staff' where email='STYLIST@EXAMPLE.COM';
insert into public.staff_profiles (user_id) select id from public.profiles where email='STYLIST@EXAMPLE.COM';
insert into public.staff_services select sp.user_id, s.id from public.staff_profiles sp, public.salon_services s;
insert into public.staff_hours select sp.user_id, d, '09:00', '18:00' from public.staff_profiles sp, generate_series(1,6) d;
```
6. `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`.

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

## Roadmap (next modules)
5 admin (users, roles, audit, export) · 6 M-Pesa payments · 7 email/SMS · 8 e2e + load tests · 9 deployment docs.

## Security notes
Browser never writes to the database; every write goes through an API route using the server-only service key. Never put `SUPABASE_SERVICE_ROLE_KEY` in a `NEXT_PUBLIC_` variable.
