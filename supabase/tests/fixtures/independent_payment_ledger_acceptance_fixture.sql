-- Minimal deterministic base schema for the production payment-ledger migrations.
-- This fixture is only for disposable PostgreSQL acceptance runs. It contains no
-- application secrets, live users, gateway credentials, or production data.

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
returns uuid
language sql stable
as $$
  select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
$$;

grant usage on schema auth,private,public to anon,authenticated,service_role;
grant execute on function auth.uid() to anon,authenticated,service_role;

create table public.profiles (
  id uuid primary key,
  role text not null default 'customer',
  suspended_at timestamptz,
  deleted_at timestamptz
);

create table public.provider_accounts (
  id uuid primary key,
  provider_type text not null check (provider_type in ('salon','independent'))
);

create table public.independent_appointments (
  id uuid primary key,
  provider_account_id uuid not null references public.provider_accounts(id),
  customer_id uuid not null references public.profiles(id),
  currency_code char(3) not null,
  status text not null check (status in ('pending','confirmed','cancelled','completed'))
);

grant select on public.profiles,public.provider_accounts,public.independent_appointments
  to anon,authenticated,service_role;
grant all on public.profiles,public.provider_accounts,public.independent_appointments
  to service_role;
