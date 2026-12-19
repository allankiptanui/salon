-- Immutable-by-default record of the legal documents accepted during independent
-- professional account creation. This migration is forward-only; review and apply
-- on the isolated project before any production rollout.

create table if not exists public.professional_signup_consents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  terms_version text not null check (length(btrim(terms_version)) between 1 and 40),
  privacy_version text not null check (length(btrim(privacy_version)) between 1 and 40),
  accepted_at timestamptz not null,
  acceptance_method text not null default 'professional_signup'
    check (acceptance_method = 'professional_signup'),
  ip_hash text check (ip_hash is null or ip_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now(),
  unique (user_id, terms_version, privacy_version)
);

create index if not exists professional_signup_consents_user_accepted_idx
  on public.professional_signup_consents (user_id, accepted_at desc);

alter table public.professional_signup_consents enable row level security;

revoke all on table public.professional_signup_consents from public, anon, authenticated;
grant all on table public.professional_signup_consents to service_role;

comment on table public.professional_signup_consents is
  'Server-written legal acceptance evidence for independent professional signup. No client role has direct table access.';
