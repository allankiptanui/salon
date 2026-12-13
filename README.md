# Lilland Salon — standalone booking system

Own project, own database. Stack: Next.js 15 (App Router) · TypeScript · Tailwind · Supabase (Auth + Postgres).

## Setup (clean machine)
1. `npm install`
2. Create a Supabase project. SQL Editor: run `supabase/migrations/0001_profiles.sql`, then `0002_salon_core.sql`, then `supabase/seed.sql`.
3. `copy .env.example .env.local` (Windows) and fill the Supabase keys. Auth → Providers → Email: turn off "Confirm email" for local dev.
4. For Resend, set `RESEND_API_KEY` and `EMAIL_FROM` in `.env.local`. `EMAIL_FROM` must use a domain verified in Resend. Optionally set `SALON_NOTIFICATION_EMAIL` to receive new-booking alerts.
5. `npm run dev` → http://localhost:3000 → create an account (you are a *customer*).
6. Make yourself admin, and create a stylist (SQL Editor; replace emails; the stylist must sign up first):
```sql
update public.profiles set role='admin' where email='YOU@EXAMPLE.COM';

update public.profiles set role='staff' where email='STYLIST@EXAMPLE.COM';
insert into public.staff_profiles (user_id) select id from public.profiles where email='STYLIST@EXAMPLE.COM';
insert into public.staff_services select sp.user_id, s.id from public.staff_profiles sp, public.salon_services s;
insert into public.staff_hours select sp.user_id, d, '09:00', '18:00' from public.staff_profiles sp, generate_series(1,6) d;
```
7. `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`.

## Email notifications (Resend)
- New bookings send a confirmation to the customer, an alert to the assigned stylist, and (optionally) a copy to `SALON_NOTIFICATION_EMAIL`.
- Appointment status changes email the customer; cancellations also notify the assigned stylist.
- Email delivery is best-effort and never rolls back a successful booking or status update.
- The existing admin broadcast remains an in-app notification. Marketing email campaigns are intentionally not sent through that endpoint: add explicit marketing consent, unsubscribe links, and suppression handling before enabling bulk email.
- For local development, Resend's `onboarding@resend.dev` sender is restricted to the email address associated with your Resend account. For real customer delivery, verify a domain and use an address on that domain.

## What exists (Module 1: foundation)
- Roles: customer / staff / manager / admin, one permission map (`lib/permissions.ts`), enforced server-side.
- Auth: sign up, sign in, sign out, email-confirm callback, suspended accounts blocked.
- Booking engine in Postgres: slots by stylist hours, 30-min grid, 1h lead time, database-level double-booking guard, idempotent booking, status rules + audit log + notifications.
- API v1: salon services, slots, appointments, profile, notifications, payments, reports and admin operations.

## Security notes
Browser never writes to the database; every write goes through an API route using the server-only service key. Never put `SUPABASE_SERVICE_ROLE_KEY` or `RESEND_API_KEY` in a `NEXT_PUBLIC_` variable. Never commit `.env.local`.
