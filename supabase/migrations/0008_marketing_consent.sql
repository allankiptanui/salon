-- 0008: explicit marketing consent, double opt-in, unsubscribe and global email suppression.
-- Run after 0007_media.sql. All tables are service-role only.

create table public.marketing_subscribers (
  id uuid primary key default gen_random_uuid(),
  email text not null unique check (email = lower(trim(email))),
  status text not null default 'pending' check (status in ('pending','subscribed','unsubscribed')),
  consent_at timestamptz,
  consent_source text,
  confirmation_token_hash text,
  confirmation_expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((status = 'subscribed') = (consent_at is not null))
);
create index marketing_subscribers_status on public.marketing_subscribers(status, created_at);

create table public.marketing_consent_events (
  id bigint generated always as identity primary key,
  subscriber_id uuid references public.marketing_subscribers(id) on delete set null,
  email text not null,
  action text not null check (action in ('requested','confirmed','unsubscribed','resubscribed','suppressed')),
  source text,
  created_at timestamptz not null default now()
);
create index marketing_consent_email on public.marketing_consent_events(email, created_at desc);

-- Hard bounces and complaints apply to every email type, not just marketing.
create table public.email_suppressions (
  email text primary key check (email = lower(trim(email))),
  reason text not null check (reason in ('hard_bounce','complaint','soft_bounce_limit','manual')),
  source_event_id text,
  details jsonb not null default '{}',
  created_at timestamptz not null default now()
);

create table public.resend_webhook_events (
  event_id text primary key,
  event_type text not null,
  email text,
  created_at timestamptz not null default now()
);
create index resend_webhook_email on public.resend_webhook_events(email, created_at desc);

alter table public.marketing_subscribers enable row level security;
alter table public.marketing_consent_events enable row level security;
alter table public.email_suppressions enable row level security;
alter table public.resend_webhook_events enable row level security;
-- No client policies: all reads/writes go through trusted server routes.
grant all on public.marketing_subscribers, public.marketing_consent_events,
  public.email_suppressions, public.resend_webhook_events to service_role;
grant usage, select on sequence public.marketing_consent_events_id_seq to service_role;
