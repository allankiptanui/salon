# Lilland Salon — standalone booking system

Own project, own database. Stack: Next.js 15 (App Router) · TypeScript · Tailwind · Supabase (Auth + Postgres).

## Setup (clean machine)
1. `npm install`
2. Create a Supabase project. SQL Editor: run migrations `0001` through `0008` in order, then `supabase/seed.sql`.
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
- The public footer and signup form offer optional marketing opt-in. Subscriptions are pending until the recipient confirms a 24-hour double-opt-in link.
- Admin marketing campaigns send only to currently subscribed addresses, include a per-recipient unsubscribe link and RFC 8058 one-click headers, and require the salon postal address to be configured.
- Unsubscribing removes marketing eligibility but does not stop essential transactional booking/account email. Hard bounces and spam complaints are globally suppressed; repeated soft bounces are suppressed after three events in 30 days.
- Resend webhook endpoint: `/api/webhooks/resend`. Configure it in Resend and set `RESEND_WEBHOOK_SECRET`. Webhook signatures are verified and event IDs are idempotent.
- Apply `supabase/migrations/0008_marketing_consent.sql` after migration 0007 before using newsletter signup or campaigns. Set `MARKETING_TOKEN_SECRET` to a random secret of at least 32 characters.
- For local development, Resend's `onboarding@resend.dev` sender is restricted to the email address associated with your Resend account. For real customer delivery, verify a domain and use an address on that domain.

## What exists (Module 1: foundation)
- Roles: customer / staff / manager / admin, one permission map (`lib/permissions.ts`), enforced server-side.
- Auth: sign up, sign in, sign out, email-confirm callback, suspended accounts blocked.
- Booking engine in Postgres: slots by stylist hours, 30-min grid, 1h lead time, database-level double-booking guard, idempotent booking, status rules + audit log + notifications.
- API v1: salon services, slots, appointments, profile, notifications, payments, reports and admin operations.

## Security notes
Browser never writes to the database; every write goes through an API route using the server-only service key. Never put `SUPABASE_SERVICE_ROLE_KEY` or `RESEND_API_KEY` in a `NEXT_PUBLIC_` variable. Never commit `.env.local`.
