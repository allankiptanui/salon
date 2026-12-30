-- Test-only bootstrap for the qualification table already present in the live
-- provider schema but whose original DDL is not tracked in this migration chain.
-- This file is used only by disposable PostgreSQL acceptance databases.
create table if not exists public.professional_qualifications (
  id uuid primary key default gen_random_uuid(),
  professional_profile_id uuid not null
    references public.professional_profiles(id) on delete cascade,
  qualification_type text not null,
  title text not null,
  institution text,
  issued_on date,
  expires_on date,
  verification_status text not null default 'pending',
  is_public boolean not null default false,
  created_at timestamptz not null default now()
);

alter table public.professional_qualifications enable row level security;
