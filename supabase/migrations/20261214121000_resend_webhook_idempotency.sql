-- Resend webhook deduplication ledger. Event processing remains idempotent,
-- and this record is written only after the associated delivery updates succeed.
begin;

create table if not exists public.resend_webhook_events (
  event_id text primary key check (length(event_id) between 1 and 200),
  event_type text not null check (length(event_type) between 1 and 100),
  email_id text,
  received_at timestamptz not null default now()
);

alter table public.resend_webhook_events enable row level security;
revoke all on public.resend_webhook_events from public, anon, authenticated;
grant all on public.resend_webhook_events to service_role;

commit;
