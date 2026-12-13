-- Reconstructed source for Supabase migration 20261213140844 (0009_soft_bounce_tracking).
-- The original migration file was not present in the repository branch. This definition
-- mirrors the live schema inspected on 2026-12-13; review against the original deploy log
-- before using this file to bootstrap a fresh environment.
begin;

create table if not exists public.email_soft_bounces (
 email text primary key,
 bounce_count integer not null default 0 check(bounce_count>=0),
 last_event_id text,
 updated_at timestamptz not null default now(),
 constraint email_soft_bounces_email_check check(email=lower(trim(email)))
);

create table if not exists public.email_suppressions (
 email text primary key,
 reason text not null check(reason in ('hard_bounce','complaint','soft_bounce_limit','manual')),
 source_event_id text,
 details jsonb not null default '{}'::jsonb,
 created_at timestamptz not null default now(),
 constraint email_suppressions_email_check check(email=lower(trim(email)))
);

alter table public.email_soft_bounces enable row level security;
alter table public.email_suppressions enable row level security;
revoke all on public.email_soft_bounces,public.email_suppressions from public,anon,authenticated;
grant all on public.email_soft_bounces,public.email_suppressions to service_role;
commit;
