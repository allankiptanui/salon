-- 0038: verified post-service reviews for credible stylist quality metrics.
begin;
create table if not exists public.appointment_reviews (
 id uuid primary key default gen_random_uuid(),
 salon_id uuid not null references public.salons(id),
 appointment_id uuid not null references public.appointments(id),
 customer_id uuid not null references public.profiles(id),
 staff_id uuid not null references public.staff_profiles(user_id),
 service_id uuid not null references public.salon_services(id),
 rating smallint not null check (rating between 1 and 5),
 comment text check (comment is null or length(comment)<=1200),
 status text not null default 'pending' check (status in ('pending','published','hidden')),
 verified_completed boolean not null default true,
 moderated_by uuid references public.profiles(id),
 moderated_at timestamptz,
 created_at timestamptz not null default now(),
 unique(salon_id,appointment_id,customer_id)
);
create index if not exists appointment_reviews_staff_idx on public.appointment_reviews(salon_id,staff_id,status,created_at desc);
create index if not exists appointment_reviews_service_idx on public.appointment_reviews(salon_id,service_id,status,created_at desc);
alter table public.appointment_reviews enable row level security;
revoke all on public.appointment_reviews from anon,authenticated;
commit;