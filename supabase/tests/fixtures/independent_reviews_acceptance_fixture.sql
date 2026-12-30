-- Deterministic base schema for the production independent-review migration.
do $roles$
begin
  if not exists (select 1 from pg_roles where rolname='anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname='service_role') then create role service_role nologin bypassrls; end if;
end
$roles$;
create schema if not exists auth;
create schema if not exists private;
create or replace function auth.uid()
returns uuid language sql stable
as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
create or replace function private.is_platform_admin()
returns boolean language sql stable
as $$ select false $$;
grant usage on schema auth,private,public to anon,authenticated,service_role;
grant execute on function auth.uid() to anon,authenticated,service_role;
grant execute on function private.is_platform_admin() to anon,authenticated,service_role;

create table public.profiles(
  id uuid primary key,
  role text not null default 'customer',
  suspended_at timestamptz,
  deleted_at timestamptz
);
create table public.provider_accounts(id uuid primary key);
create table public.professional_profiles(
  id uuid primary key,
  user_id uuid not null references public.profiles(id),
  display_name text not null,
  publication_status text not null,
  discoverable boolean not null default false
);
create table public.provider_account_memberships(
  provider_account_id uuid not null references public.provider_accounts(id),
  user_id uuid not null references public.profiles(id),
  active boolean not null default true,
  role text not null,
  primary key(provider_account_id,user_id)
);
create table public.independent_appointments(
  id uuid primary key,
  customer_id uuid not null references public.profiles(id),
  provider_account_id uuid not null references public.provider_accounts(id),
  professional_profile_id uuid not null references public.professional_profiles(id),
  status text not null,
  service_name_snapshot text not null,
  service_ended_at timestamptz
);
grant select,insert,update,delete on all tables in schema public to service_role;
