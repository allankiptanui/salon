-- Reliable recovery for independent marketplace notification dispatch.
-- A stale processing lease has an ambiguous provider outcome: do not auto-send it again.
create table public.independent_notification_delivery_events (
  id uuid primary key default gen_random_uuid(),
  provider text not null check (provider in ('resend','twilio')),
  provider_event_key text not null,
  provider_reference text not null,
  event_type text not null,
  delivery_job_id uuid references public.independent_notification_delivery_jobs(id) on delete set null,
  payload_sha256 text not null check (payload_sha256 ~ '^[0-9a-f]{64}$'),
  received_at timestamptz not null default now(),
  processed_at timestamptz,
  processing_error text,
  unique(provider,provider_event_key)
);
create index independent_notification_delivery_events_pending_idx
  on public.independent_notification_delivery_events(provider,provider_reference,received_at)
  where processed_at is null;
alter table public.independent_notification_delivery_events enable row level security;
revoke all on public.independent_notification_delivery_events from public,anon,authenticated;
grant all on public.independent_notification_delivery_events to service_role;
comment on table public.independent_notification_delivery_events is
  'Private, deduplicated provider callback ledger for independent notification delivery; stores payload digests, not raw callback payloads.';

create or replace function public.claim_independent_notification_delivery_jobs(p_limit integer default 25)
returns table(job_id uuid,channel text,email text,phone text,title text,body text,attempts smallint)
language plpgsql security definer set search_path=pg_catalog,public,auth
as $$
begin
 if coalesce(auth.role(),'')<>'service_role' then raise exception 'service_role_required'; end if;

 -- A worker may have crashed before or after the provider accepted the request.
 -- The provider outcome cannot be inferred, so park it for administrator review
 -- rather than automatically resending and potentially duplicating a message.
 update public.independent_notification_delivery_jobs j
 set status='failed',last_error='dispatch_lease_expired_outcome_unknown',
     locked_at=null,updated_at=now()
 where j.status='processing'
   and j.locked_at is not null
   and j.locked_at<now()-interval '10 minutes';

 return query
 with due as (
  select j.id from public.independent_notification_delivery_jobs j
  where j.status in ('queued','retry') and j.next_attempt_at<=now()
   and (j.locked_at is null or j.locked_at<now()-interval '10 minutes')
  order by j.next_attempt_at,j.created_at
  limit greatest(1,least(coalesce(p_limit,25),50)) for update skip locked
 ), claimed as (
  update public.independent_notification_delivery_jobs j
  set status='processing',attempts=j.attempts+1,locked_at=now(),updated_at=now()
  from due where j.id=due.id
  returning j.id,j.recipient_user_id,j.channel,j.title,j.body,j.attempts
 )
 select c.id,c.channel,p.email,
   case when u.phone_confirmed_at is not null then u.phone else null end,
   c.title,c.body,c.attempts
 from claimed c join public.profiles p on p.id=c.recipient_user_id
 left join auth.users u on u.id=c.recipient_user_id;
end;
$$;
revoke all on function public.claim_independent_notification_delivery_jobs(integer) from public,anon,authenticated;
grant execute on function public.claim_independent_notification_delivery_jobs(integer) to service_role;
