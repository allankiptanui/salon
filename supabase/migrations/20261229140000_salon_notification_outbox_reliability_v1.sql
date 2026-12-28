-- Durable Salon notification enqueue, claim, lease recovery and delivery completion.
-- Provider submission is at-least-once where a provider does not support idempotency keys.
begin;

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table if not exists public.notification_channel_preferences (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  channel text not null check (channel in ('email','sms','whatsapp')),
  transactional_opt_in boolean not null default false,
  marketing_opt_in boolean not null default false,
  verified_at timestamptz,
  opted_out_at timestamptz,
  updated_at timestamptz not null default now(),
  unique(salon_id,user_id,channel)
);

alter table public.notifications
  add column if not exists event_class text not null default 'transactional'
    check (event_class in ('transactional','marketing'));

create table if not exists public.salon_notification_delivery_events (
  id uuid primary key default gen_random_uuid(),
  provider text not null check (provider in ('resend','twilio')),
  provider_event_key text not null,
  provider_reference text not null,
  event_type text not null,
  notification_delivery_job_id uuid references public.notification_delivery_jobs(id) on delete set null,
  payload_sha256 text not null,
  received_at timestamptz not null default now(),
  processed_at timestamptz,
  processing_error text,
  unique(provider, provider_event_key)
);
create index if not exists salon_notification_delivery_events_job_idx
  on public.salon_notification_delivery_events(notification_delivery_job_id, received_at desc);
alter table public.salon_notification_delivery_events enable row level security;
revoke all on public.salon_notification_delivery_events from public, anon, authenticated;
grant all on public.salon_notification_delivery_events to service_role;

alter table public.notification_delivery_jobs
  add column if not exists attempts integer not null default 0,
  add column if not exists event_class text not null default 'transactional'
    check (event_class in ('transactional','marketing')),
  add column if not exists idempotency_key text,
  add column if not exists max_attempts integer not null default 5
    check (max_attempts between 1 and 10),
  add column if not exists locked_at timestamptz,
  add column if not exists next_attempt_at timestamptz not null default now(),
  add column if not exists provider_reference text,
  add column if not exists last_error text,
  add column if not exists delivered_at timestamptz,
  add column if not exists sent_at timestamptz,
  add column if not exists updated_at timestamptz not null default now();

create unique index if not exists notification_delivery_idempotency_uq
  on public.notification_delivery_jobs(notification_id, channel)
  where notification_id is not null;
create index if not exists notification_delivery_queue_idx
  on public.notification_delivery_jobs(status, next_attempt_at, created_at)
  where status in ('queued','failed');

alter table public.notification_channel_preferences enable row level security;
alter table public.notification_delivery_jobs enable row level security;
revoke all on public.notification_channel_preferences, public.notification_delivery_jobs
  from public, anon, authenticated;
grant all on public.notification_channel_preferences, public.notification_delivery_jobs
  to service_role;

create or replace function private.enqueue_notification_delivery_jobs_for_notification(
  p_notification_id uuid
) returns integer
language plpgsql
security definer
set search_path = ''
as $enqueue$
declare
  n public.notifications%rowtype;
  v_count integer;
begin
  select * into n
  from public.notifications
  where id = p_notification_id;

  if not found then
    raise exception 'notification_not_found';
  end if;

  insert into public.notification_delivery_jobs(
    salon_id, notification_id, user_id, channel, status, attempts,
    next_attempt_at, event_class, idempotency_key
  )
  select
    n.salon_id, n.id, n.user_id, p.channel, 'queued', 0,
    pg_catalog.now(), n.event_class, n.id::text || ':' || p.channel
  from public.notification_channel_preferences p
  where p.salon_id = n.salon_id
    and p.user_id = n.user_id
    and p.opted_out_at is null
    and case when n.event_class = 'marketing'
      then p.marketing_opt_in else p.transactional_opt_in end
  on conflict (notification_id, channel)
    where notification_id is not null
  do nothing;

  get diagnostics v_count = row_count;
  return v_count;
end;
$enqueue$;

create or replace function public.enqueue_notification_delivery_jobs()
returns trigger
language plpgsql
security definer
set search_path = ''
as $trigger$
begin
  perform private.enqueue_notification_delivery_jobs_for_notification(new.id);
  return new;
end;
$trigger$;

drop trigger if exists notifications_enqueue_external_delivery on public.notifications;
create trigger notifications_enqueue_external_delivery
after insert on public.notifications
for each row execute function public.enqueue_notification_delivery_jobs();

create or replace function public.claim_notification_delivery_jobs(p_limit integer default 25)
returns table(
  job_id uuid,
  notification_id uuid,
  user_id uuid,
  channel text,
  event_class text,
  title text,
  body text,
  email text,
  phone text
)
language plpgsql
security definer
set search_path = ''
as $claim$
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'service_role_required';
  end if;

  -- Recover jobs abandoned by a crashed worker. Exhausted jobs become terminal.
  update public.notification_delivery_jobs j
  set status = case when j.attempts >= j.max_attempts then 'failed' else 'queued' end,
      locked_at = null,
      next_attempt_at = pg_catalog.now(),
      last_error = 'dispatch_lease_expired',
      updated_at = pg_catalog.now()
  where j.status = 'processing'
    and j.locked_at is not null
    and j.locked_at < pg_catalog.now() - interval '10 minutes';

  return query
  with due as (
    select j.id
    from public.notification_delivery_jobs j
    where j.status in ('queued','failed')
      and j.attempts < j.max_attempts
      and j.next_attempt_at <= pg_catalog.now()
      and (j.locked_at is null or j.locked_at < pg_catalog.now() - interval '10 minutes')
    order by j.next_attempt_at, j.created_at
    limit greatest(1, least(coalesce(p_limit, 25), 100))
    for update of j skip locked
  ), claimed as (
    update public.notification_delivery_jobs j
    set status = 'processing',
        attempts = j.attempts + 1,
        locked_at = pg_catalog.now(),
        updated_at = pg_catalog.now()
    from due
    where j.id = due.id
    returning j.*
  )
  select c.id, c.notification_id, c.user_id, c.channel, c.event_class,
         n.title, n.body, p.email, p.phone
  from claimed c
  join public.notifications n on n.id = c.notification_id
  join public.profiles p on p.id = c.user_id;
end;
$claim$;

create or replace function public.complete_notification_delivery_job(
  p_job_id uuid,
  p_provider_reference text
) returns text
language plpgsql
security definer
set search_path = ''
as $complete$
declare
  j public.notification_delivery_jobs%rowtype;
  v_reference text;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'service_role_required';
  end if;

  v_reference := pg_catalog.btrim(coalesce(p_provider_reference, ''));
  if p_job_id is null or pg_catalog.length(v_reference) not between 1 and 200 then
    raise exception 'invalid_delivery_completion';
  end if;

  select * into j
  from public.notification_delivery_jobs
  where id = p_job_id
  for update;

  if not found then
    raise exception 'not_found';
  end if;

  if j.status in ('sent','delivered') then
    if j.provider_reference is distinct from v_reference then
      raise exception 'delivery_completion_conflict';
    end if;
    return j.status;
  end if;

  if j.status <> 'processing' then
    raise exception 'invalid_delivery_transition';
  end if;

  update public.notification_delivery_jobs
  set status = 'sent',
      provider_reference = v_reference,
      sent_at = pg_catalog.now(),
      locked_at = null,
      last_error = null,
      updated_at = pg_catalog.now()
  where id = p_job_id;

  return 'sent';
end;
$complete$;

create or replace function public.mark_notification_delivery_delivered(
  p_job_id uuid,
  p_provider_reference text
) returns text
language plpgsql
security definer
set search_path = ''
as $delivered$
declare
  j public.notification_delivery_jobs%rowtype;
  v_reference text;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'service_role_required';
  end if;

  v_reference := pg_catalog.btrim(coalesce(p_provider_reference, ''));
  if p_job_id is null or pg_catalog.length(v_reference) not between 1 and 200 then
    raise exception 'invalid_delivery_completion';
  end if;

  select * into j
  from public.notification_delivery_jobs
  where id = p_job_id
  for update;

  if not found then
    raise exception 'not_found';
  end if;

  if j.status = 'delivered' then
    if j.provider_reference is distinct from v_reference then
      raise exception 'delivery_completion_conflict';
    end if;
    return 'delivered';
  end if;

  if j.status = 'processing' and j.provider_reference is null then
    -- A provider callback can race the dispatch response persistence.
    update public.notification_delivery_jobs
    set status = 'delivered',
        provider_reference = v_reference,
        sent_at = coalesce(sent_at, pg_catalog.now()),
        delivered_at = pg_catalog.now(),
        locked_at = null,
        last_error = null,
        updated_at = pg_catalog.now()
    where id = p_job_id;
    return 'delivered';
  end if;

  if j.status <> 'sent' or j.provider_reference is distinct from v_reference then
    raise exception 'invalid_delivery_transition';
  end if;

  update public.notification_delivery_jobs
  set status = 'delivered',
      delivered_at = pg_catalog.now(),
      updated_at = pg_catalog.now()
  where id = p_job_id;

  return 'delivered';
end;
$delivered$;

revoke all on function private.enqueue_notification_delivery_jobs_for_notification(uuid)
  from public, anon, authenticated;
revoke all on function public.enqueue_notification_delivery_jobs()
  from public, anon, authenticated;
revoke all on function public.claim_notification_delivery_jobs(integer)
  from public, anon, authenticated;
revoke all on function public.complete_notification_delivery_job(uuid, text)
  from public, anon, authenticated;
revoke all on function public.mark_notification_delivery_delivered(uuid, text)
  from public, anon, authenticated;

grant execute on function public.claim_notification_delivery_jobs(integer) to service_role;
grant execute on function public.complete_notification_delivery_job(uuid, text) to service_role;
grant execute on function public.mark_notification_delivery_delivered(uuid, text) to service_role;

commit;
