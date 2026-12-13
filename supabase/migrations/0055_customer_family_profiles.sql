-- 0055: customer family profiles used by the customer booking journey.
begin;

create table if not exists public.customer_family_members (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  guardian_user_id uuid not null references public.profiles(id) on delete cascade,
  display_name text not null check (char_length(trim(display_name)) between 2 and 80),
  date_of_birth date,
  relationship text not null check (relationship in ('child','dependent','other')),
  active boolean not null default true,
  guardian_consent_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists customer_family_members_guardian_active_idx
  on public.customer_family_members(salon_id, guardian_user_id, active, created_at);

alter table public.customer_family_members enable row level security;
revoke all on public.customer_family_members from anon, authenticated;

commit;
