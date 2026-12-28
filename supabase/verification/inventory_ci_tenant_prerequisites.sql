-- Disposable PostgreSQL harness prerequisites for inventory-only CI.
-- These tables mirror the live tenant columns and constraints required by the
-- inventory migration preflight. They are not production migrations and are
-- never applied to the linked Supabase project.

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

do $roles$
begin
  if not exists (select 1 from pg_roles where rolname='anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname='service_role') then create role service_role nologin bypassrls; end if;
end
$roles$;

create schema if not exists auth;
create schema if not exists private;
grant usage on schema auth, public, private to anon, authenticated, service_role;
grant usage, create on schema public to postgres;

create table auth.users (
  id uuid primary key
);

create or replace function auth.uid()
returns uuid
language sql stable
as $fn$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
$fn$;
grant execute on function auth.uid() to anon, authenticated, service_role;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  full_name text,
  phone text,
  role text not null default 'customer'
    check (role in ('customer','staff','receptionist','manager','admin')),
  suspended_at timestamptz,
  deleted_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.salons (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 120),
  slug text not null unique,
  currency char(3) not null default 'KES',
  timezone text not null default 'Africa/Nairobi',
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.salon_branches (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete restrict,
  name text not null check (length(btrim(name)) between 1 and 120),
  code text not null,
  address text,
  phone text,
  timezone text not null default 'Africa/Nairobi',
  active boolean not null default true,
  is_primary boolean not null default false,
  created_at timestamptz not null default now(),
  constraint salon_branches_salon_id_id_key unique (salon_id,id),
  constraint salon_branches_salon_id_code_key unique (salon_id,code)
);

create table public.salon_memberships (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null check (role in ('owner','admin','manager','receptionist','staff')),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  constraint salon_memberships_salon_id_user_id_key unique (salon_id,user_id)
);

create table public.salon_customers (
  salon_id uuid not null references public.salons(id) on delete cascade,
  customer_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  active boolean not null default true,
  primary key (salon_id,customer_id)
);

create table public.salon_branch_assignments (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  branch_id uuid not null,
  user_id uuid not null,
  assigned_by uuid not null references public.profiles(id),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  constraint salon_branch_assignments_branch_fk
    foreign key (salon_id,branch_id) references public.salon_branches(salon_id,id) on delete cascade,
  constraint salon_branch_assignments_member_fk
    foreign key (salon_id,user_id) references public.salon_memberships(salon_id,user_id) on delete cascade,
  constraint salon_branch_assignments_salon_id_branch_id_user_id_key
    unique (salon_id,branch_id,user_id)
);

insert into public.salons(id,name,slug) values
 ('10000000-0000-4000-8000-000000000001','Lilland Salon CI','lilland-salon');
insert into public.salon_branches(id,salon_id,name,code,is_primary) values
 ('10000000-0000-4000-8000-000000000002',
  '10000000-0000-4000-8000-000000000001','Primary CI Branch','MAIN',true);
