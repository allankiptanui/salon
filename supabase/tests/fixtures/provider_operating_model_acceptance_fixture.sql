-- Minimal deterministic base schema for the production provider-account migration.
-- This fixture is only used by the disposable PostgreSQL acceptance workflow.

do $roles$
begin
  if not exists (select 1 from pg_roles where rolname='anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname='service_role') then create role service_role nologin bypassrls; end if;
end
$roles$;

create schema if not exists auth;
create or replace function auth.uid()
returns uuid language sql stable
as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
grant usage on schema auth,public to anon,authenticated,service_role;
grant execute on function auth.uid() to anon,authenticated,service_role;

create table public.profiles(
  id uuid primary key,
  role text not null default 'customer',
  suspended_at timestamptz,
  deleted_at timestamptz
);
create table public.salons(id uuid primary key);
create table public.salon_memberships(
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id),
  user_id uuid not null references public.profiles(id),
  active boolean not null default true
);
create table public.staff_profiles(
  user_id uuid primary key references public.profiles(id)
);
grant select,insert,update,delete on public.profiles,public.salons,
  public.salon_memberships,public.staff_profiles to service_role;
