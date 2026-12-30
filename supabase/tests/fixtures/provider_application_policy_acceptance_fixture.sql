create extension if not exists pgcrypto;

do $roles$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if;
end;
$roles$;

create schema if not exists auth;
create schema if not exists private;

create or replace function auth.uid()
returns uuid language sql stable
as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;

create table public.profiles (
  id uuid primary key,
  role text not null default 'customer',
  suspended_at timestamptz,
  deleted_at timestamptz
);

create table public.provider_accounts (
  id uuid primary key,
  provider_type text not null,
  status text not null
);

create table public.provider_account_memberships (
  provider_account_id uuid not null,
  user_id uuid not null,
  role text not null,
  active boolean not null default true,
  primary key (provider_account_id, user_id)
);

create table public.professional_applications (
  id uuid primary key,
  professional_profile_id uuid,
  provider_account_id uuid,
  user_id uuid not null,
  application_status text not null default 'draft',
  current_section text,
  delivery_modes text[],
  updated_at timestamptz not null default now()
);

create table public.professional_profiles (
  id uuid primary key,
  user_id uuid not null,
  provider_account_id uuid not null,
  display_name text not null
);

grant usage on schema public, auth to anon, authenticated, service_role;
grant usage on schema private to authenticated, service_role;
grant execute on function auth.uid() to public;
