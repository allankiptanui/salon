-- Deterministic base schema for the production notification outbox and consent migrations.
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
create or replace function auth.role()
returns text language sql stable
as $$ select coalesce(nullif(current_setting('request.jwt.claim.role',true),''),current_user) $$;
grant usage on schema auth,private,public to anon,authenticated,service_role;
grant execute on function auth.uid() to anon,authenticated,service_role;
grant execute on function auth.role() to anon,authenticated,service_role;

create table public.profiles(
  id uuid primary key,
  full_name text,
  email text,
  suspended_at timestamptz,
  deleted_at timestamptz
);
create table auth.users(
  id uuid primary key,
  phone text,
  phone_confirmed_at timestamptz
);
create table public.provider_accounts(id uuid primary key);
create table public.professional_profiles(
  id uuid primary key,
  provider_account_id uuid not null references public.provider_accounts(id),
  display_name text not null,
  timezone text not null default 'Africa/Nairobi'
);
create table public.provider_account_memberships(
  provider_account_id uuid not null references public.provider_accounts(id),
  user_id uuid not null references public.profiles(id),
  role text not null,
  active boolean not null default true,
  primary key(provider_account_id,user_id)
);
create table public.independent_appointments(
  id uuid primary key,
  provider_account_id uuid not null references public.provider_accounts(id),
  professional_profile_id uuid not null references public.professional_profiles(id),
  customer_id uuid not null references public.profiles(id),
  starts_at timestamptz not null,
  service_name_snapshot text not null
);
create table public.independent_appointment_events(
  id bigint generated always as identity primary key,
  independent_appointment_id uuid not null references public.independent_appointments(id),
  provider_account_id uuid not null references public.provider_accounts(id),
  professional_profile_id uuid not null references public.professional_profiles(id),
  actor_id uuid references public.profiles(id),
  event_type text not null,
  to_status text
);
grant select,insert,update,delete on all tables in schema public to service_role;
grant select,insert,update,delete on auth.users to service_role;
