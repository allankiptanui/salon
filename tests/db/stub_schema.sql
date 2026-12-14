-- Minimal stand-ins for the EXISTING tables/roles that the inventory migration references.
-- Used only by tests/db/run.sh against a disposable local Postgres. Never run against Supabase.
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin; end if;
end $$;
grant usage on schema public to anon, authenticated, service_role;

create table public.salons (id uuid primary key default gen_random_uuid(), slug text unique not null, active boolean not null default true);
create table public.profiles (id uuid primary key default gen_random_uuid(), suspended_at timestamptz, deleted_at timestamptz);
create table public.salon_branches (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id),
  name text not null, active boolean not null default true, is_primary boolean not null default false,
  unique (salon_id, id));
create table public.salon_memberships (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id),
  user_id uuid not null references public.profiles(id),
  role text not null, active boolean not null default true,
  unique (salon_id, user_id));
create table public.salon_branch_assignments (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null, branch_id uuid not null, user_id uuid not null,
  active boolean not null default true,
  unique (salon_id, branch_id, user_id));
create table public.audit_logs (
  id bigint generated always as identity primary key,
  actor_id uuid, salon_id uuid not null, action text not null, entity text not null,
  entity_id text, meta jsonb not null default '{}', created_at timestamptz not null default now());
