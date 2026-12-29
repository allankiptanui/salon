-- Minimal disposable PostgreSQL schema for Resend callback acceptance.
do $roles$
begin
  if not exists(select 1 from pg_roles where rolname='anon') then create role anon; end if;
  if not exists(select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if;
  if not exists(select 1 from pg_roles where rolname='service_role') then create role service_role; end if;
end;
$roles$;

create schema if not exists auth;
create schema if not exists private;
create or replace function auth.role() returns text
language sql stable
as $$ select current_setting('request.jwt.claim.role',true) $$;

create table public.resend_webhook_events(
  event_id text primary key,
  event_type text not null,
  email text,
  created_at timestamptz not null default now()
);

create table public.notification_delivery_jobs(
  id uuid primary key,
  salon_id uuid not null,
  user_id uuid not null,
  channel text not null,
  status text not null,
  provider_reference text,
  sent_at timestamptz,
  delivered_at timestamptz,
  last_error text,
  locked_at timestamptz,
  updated_at timestamptz not null default now()
);
create table public.guest_notification_delivery_jobs(
  id uuid primary key,
  channel text not null,
  status text not null,
  provider_reference text,
  sent_at timestamptz,
  delivered_at timestamptz,
  last_error text,
  locked_at timestamptz,
  updated_at timestamptz not null default now()
);
create table public.independent_notification_delivery_jobs(
  id uuid primary key,
  recipient_user_id uuid not null,
  channel text not null,
  status text not null,
  provider_reference text,
  delivered_at timestamptz,
  last_error text,
  locked_at timestamptz,
  updated_at timestamptz not null default now()
);

create table public.salon_notification_delivery_events(
  id uuid primary key default gen_random_uuid(),
  provider text not null,
  provider_event_key text not null,
  provider_reference text not null,
  event_type text not null,
  notification_delivery_job_id uuid,
  payload_sha256 text not null,
  received_at timestamptz not null default now(),
  processed_at timestamptz,
  processing_error text,
  unique(provider,provider_event_key)
);
create table public.independent_notification_delivery_events(
  id uuid primary key default gen_random_uuid(),
  provider text not null,
  provider_event_key text not null,
  provider_reference text not null,
  event_type text not null,
  delivery_job_id uuid,
  payload_sha256 text not null,
  received_at timestamptz not null default now(),
  processed_at timestamptz,
  processing_error text,
  unique(provider,provider_event_key)
);

create table public.notification_channel_preferences(
  salon_id uuid not null,
  user_id uuid not null,
  channel text not null,
  transactional_opt_in boolean not null default true,
  marketing_opt_in boolean not null default true,
  opted_out_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key(salon_id,user_id,channel)
);
create table public.independent_notification_preferences(
  user_id uuid primary key,
  email_enabled boolean not null default true,
  updated_at timestamptz not null default now()
);
create table public.email_suppressions(
  email text primary key,
  reason text not null check(reason in ('hard_bounce','complaint','soft_bounce_limit','manual')),
  source_event_id text,
  details jsonb not null default '{}',
  created_at timestamptz not null default now()
);

grant usage on schema auth to public;
