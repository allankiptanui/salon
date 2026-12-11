-- 0036: securely store customer Google Calendar connections and idempotent event mappings.
begin;
create table if not exists public.google_calendar_connections (
 id uuid primary key default gen_random_uuid(),
 salon_id uuid not null references public.salons(id),
 user_id uuid not null references public.profiles(id),
 encrypted_refresh_token text not null,
 calendar_id text not null default 'primary',
 granted_scopes text[] not null default '{}',
 sync_enabled boolean not null default true,
 connected_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(salon_id,user_id)
);
create table if not exists public.google_calendar_event_links (
 id uuid primary key default gen_random_uuid(),
 salon_id uuid not null references public.salons(id),
 user_id uuid not null references public.profiles(id),
 appointment_id uuid not null references public.appointments(id),
 google_event_id text not null,
 sync_status text not null default 'synced' check (sync_status in ('synced','pending','failed','deleted')),
 last_synced_at timestamptz,
 last_error text,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(salon_id,user_id,appointment_id),
 unique(user_id,google_event_id)
);
alter table public.google_calendar_connections enable row level security;
alter table public.google_calendar_event_links enable row level security;
revoke all on public.google_calendar_connections,public.google_calendar_event_links from anon,authenticated;
commit;