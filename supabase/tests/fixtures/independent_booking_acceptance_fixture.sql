-- Deterministic Supabase core for isolated independent-booking acceptance.
-- Runs only inside disposable PostgreSQL 16 service containers.
-- The production migrations create all provider, booking, moderation and notification tables.

do $roles$
begin
  if not exists (select 1 from pg_roles where rolname='anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname='service_role') then create role service_role nologin bypassrls; end if;
end
$roles$;

create schema if not exists auth;
create schema if not exists private;
create schema if not exists storage;
create schema if not exists extensions;

-- The PostGIS service image preloads extensions in public. PostGIS is not
-- relocatable, so remove the image's preload before the production migration
-- creates it directly in Supabase's extensions schema.
drop extension if exists postgis_topology cascade;
drop extension if exists postgis cascade;
create extension if not exists btree_gist;

create or replace function auth.uid()
returns uuid
language sql stable
as $$
  select coalesce(
    nullif(current_setting('request.jwt.claim.sub',true),''),
    nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'sub'
  )::uuid
$$;

create or replace function auth.jwt()
returns jsonb
language sql stable
as $$
  select coalesce(nullif(current_setting('request.jwt.claims',true),'')::jsonb,'{}'::jsonb)
$$;

create or replace function auth.role()
returns text
language sql stable
as $$
  select coalesce(
    nullif(current_setting('request.jwt.claim.role',true),''),
    auth.jwt()->>'role'
  )
$$;

grant usage on schema auth,public,private,storage,extensions to anon,authenticated,service_role;
grant execute on function auth.uid(),auth.jwt(),auth.role() to anon,authenticated,service_role;

create table auth.users(
  id uuid primary key,
  email text unique,
  phone text,
  phone_confirmed_at timestamptz
);

create table public.profiles(
  id uuid primary key references auth.users(id) on delete cascade,
  role text not null default 'customer',
  email text,
  phone text,
  full_name text,
  suspended_at timestamptz,
  deleted_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.salons(
  id uuid primary key default gen_random_uuid()
);

create table public.salon_memberships(
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null default 'staff',
  active boolean not null default true,
  unique(salon_id,user_id)
);

create table public.staff_profiles(
  user_id uuid primary key references public.profiles(id) on delete cascade
);

create table public.salon_branches(
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  unique(salon_id,id)
);

create table storage.buckets(
  id text primary key,
  name text not null,
  public boolean not null default false,
  file_size_limit bigint,
  allowed_mime_types text[]
);

create table storage.objects(
  id uuid primary key default gen_random_uuid(),
  bucket_id text not null references storage.buckets(id) on delete cascade,
  name text not null,
  owner uuid,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(bucket_id,name)
);

create or replace function storage.foldername(p_name text)
returns text[]
language sql immutable strict
as $$ select string_to_array(p_name,'/') $$;

alter table storage.objects enable row level security;
grant select,insert,update,delete on storage.objects to authenticated,service_role;
grant select,insert,update,delete on storage.buckets to authenticated,service_role;

-- Three customer actors and one admin who is also the platform owner.
-- All records are synthetic and exist only in the disposable CI database.
insert into auth.users(id,email,phone,phone_confirmed_at) values
 ('00000000-0000-0000-0000-000000000101','provider-owner@example.invalid','+254700000101',now()),
 ('00000000-0000-0000-0000-000000000102','booking-customer@example.invalid','+254700000102',now()),
 ('00000000-0000-0000-0000-000000000103','unrelated-customer@example.invalid','+254700000103',now()),
 ('00000000-0000-0000-0000-000000000199','platform-owner@example.invalid','+254700000199',now());

insert into public.profiles(id,role,email,phone,full_name,created_at) values
 ('00000000-0000-0000-0000-000000000101','customer','provider-owner@example.invalid','+254700000101','Fixture Provider Owner','2026-01-01T00:00:01Z'),
 ('00000000-0000-0000-0000-000000000102','customer','booking-customer@example.invalid','+254700000102','Fixture Booking Customer','2026-01-01T00:00:02Z'),
 ('00000000-0000-0000-0000-000000000103','customer','unrelated-customer@example.invalid','+254700000103','Fixture Unrelated Customer','2026-01-01T00:00:03Z'),
 ('00000000-0000-0000-0000-000000000199','admin','platform-owner@example.invalid','+254700000199','Fixture Platform Owner','2026-01-01T00:00:04Z');

grant select,insert,update,delete on public.profiles,public.salons,public.salon_memberships,public.staff_profiles,public.salon_branches to service_role;
