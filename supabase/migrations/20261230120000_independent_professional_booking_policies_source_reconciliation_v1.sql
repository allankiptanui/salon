-- Reconcile the provider booking policy table already present in production.
-- The live schema contains this table, but its original CREATE TABLE source is absent
-- from the tracked migration history. IF NOT EXISTS makes this safe on existing DBs.
begin;

create table if not exists public.professional_booking_policies (
  id uuid primary key default gen_random_uuid(),
  professional_profile_id uuid not null unique
    references public.professional_profiles(id) on delete cascade,
  advance_booking_days smallint not null default 60
    check (advance_booking_days between 0 and 365),
  minimum_notice_hours smallint not null default 2
    check (minimum_notice_hours between 0 and 720),
  cancellation_notice_hours smallint not null default 24
    check (cancellation_notice_hours between 0 and 720),
  reschedule_notice_hours smallint not null default 24
    check (reschedule_notice_hours between 0 and 720),
  deposit_required boolean not null default false,
  deposit_percentage smallint not null default 0
    check (deposit_percentage between 0 and 100),
  customer_policy_note text
    check (customer_policy_note is null or length(customer_policy_note) <= 1200),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint professional_booking_policies_check
    check (
      (deposit_required and deposit_percentage between 1 and 100)
      or (not deposit_required and deposit_percentage=0)
    )
);

alter table public.professional_booking_policies enable row level security;
revoke all on table public.professional_booking_policies from public,anon,authenticated;
grant all on table public.professional_booking_policies to service_role;

commit;
