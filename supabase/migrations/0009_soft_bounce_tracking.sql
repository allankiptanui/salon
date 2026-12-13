-- 0009: track repeat transient bounces before suppressing an address.
create table public.email_soft_bounces (
  email text primary key check (email = lower(trim(email))),
  bounce_count integer not null default 0 check (bounce_count >= 0),
  last_event_id text,
  updated_at timestamptz not null default now()
);
alter table public.email_soft_bounces enable row level security;
grant all on public.email_soft_bounces to service_role;
