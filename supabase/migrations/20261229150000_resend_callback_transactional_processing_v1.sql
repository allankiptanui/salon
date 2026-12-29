-- Transactional, idempotent Resend callback processing across the three delivery queues.
-- Source-only migration: do not apply to the live database without separate approval.
begin;

alter table public.resend_webhook_events
  add column if not exists provider_reference text,
  add column if not exists payload_sha256 text,
  add column if not exists processed_at timestamptz,
  add column if not exists processing_error text,
  add column if not exists queue_scope text,
  add column if not exists delivery_job_id uuid;

do $constraints$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid='public.resend_webhook_events'::regclass
      and conname='resend_webhook_events_payload_sha256_check'
  ) then
    alter table public.resend_webhook_events
      add constraint resend_webhook_events_payload_sha256_check
      check (payload_sha256 is null or payload_sha256 ~ '^[0-9a-f]{64}$');
  end if;
end;
$constraints$;

create index if not exists resend_webhook_pending_reference_idx
  on public.resend_webhook_events(provider_reference,created_at,event_id)
  where processed_at is null and provider_reference is not null;

alter table public.resend_webhook_events enable row level security;
revoke all on public.resend_webhook_events from public,anon,authenticated;
grant all on public.resend_webhook_events to service_role;

create or replace function private.apply_resend_webhook_event_v1(p_event_id text)
returns text
language plpgsql
security definer
set search_path=''
as $apply$
declare
  e public.resend_webhook_events%rowtype;
  v_match_count integer;
  v_job_id uuid;
  v_scope text;
  v_now timestamptz := pg_catalog.now();
  v_existing_hash text;
begin
  if coalesce(auth.role(),'') <> 'service_role' then
    raise exception 'service_role_required';
  end if;

  select * into e
  from public.resend_webhook_events
  where event_id=p_event_id
  for update;

  if not found then raise exception 'provider_event_not_found'; end if;
  if e.processed_at is not null then return 'duplicate'; end if;
  if e.provider_reference is null or e.payload_sha256 is null then
    raise exception 'provider_event_incomplete';
  end if;

  select count(*) into v_match_count
  from (
    select id from public.notification_delivery_jobs
      where provider_reference=e.provider_reference and channel='email'
    union all
    select id from public.guest_notification_delivery_jobs
      where provider_reference=e.provider_reference and channel='email'
    union all
    select id from public.independent_notification_delivery_jobs
      where provider_reference=e.provider_reference and channel='email'
  ) matches;

  if v_match_count=0 then return 'pending'; end if;
  if v_match_count>1 then raise exception 'provider_reference_not_unique'; end if;

  select id into v_job_id from public.notification_delivery_jobs
    where provider_reference=e.provider_reference and channel='email';
  if found then
    v_scope := 'salon';
    insert into public.salon_notification_delivery_events(
      provider,provider_event_key,provider_reference,event_type,
      notification_delivery_job_id,payload_sha256
    ) values (
      'resend',e.event_id,e.provider_reference,e.event_type,v_job_id,e.payload_sha256
    ) on conflict(provider,provider_event_key) do nothing;

    select payload_sha256 into v_existing_hash
    from public.salon_notification_delivery_events
    where provider='resend' and provider_event_key=e.event_id;
    if v_existing_hash is distinct from e.payload_sha256 then
      raise exception 'provider_event_key_conflict';
    end if;

    if e.event_type='email.delivery_delayed' then
      update public.notification_delivery_jobs
      set last_error='provider_delivery_delayed',updated_at=v_now
      where id=v_job_id and status='sent';
    elsif e.event_type='email.delivered' then
      update public.notification_delivery_jobs
      set status='delivered',provider_reference=e.provider_reference,
          sent_at=coalesce(sent_at,v_now),delivered_at=v_now,locked_at=null,
          last_error=null,updated_at=v_now
      where id=v_job_id and status in ('processing','sent');
    else
      update public.notification_delivery_jobs
      set status='failed',last_error=e.event_type,locked_at=null,updated_at=v_now
      where id=v_job_id and status in ('processing','sent','queued','failed');
      if e.event_type in ('email.bounced','email.complained') then
        update public.notification_channel_preferences
        set transactional_opt_in=false,marketing_opt_in=false,
            opted_out_at=coalesce(opted_out_at,v_now),updated_at=v_now
        where salon_id=(select salon_id from public.notification_delivery_jobs where id=v_job_id)
          and user_id=(select user_id from public.notification_delivery_jobs where id=v_job_id)
          and channel='email';
      end if;
    end if;
    update public.salon_notification_delivery_events
    set processed_at=v_now,processing_error=null
    where provider='resend' and provider_event_key=e.event_id;

  else
    select id into v_job_id from public.independent_notification_delivery_jobs
      where provider_reference=e.provider_reference and channel='email';
    if found then
      v_scope := 'independent';
      insert into public.independent_notification_delivery_events(
        provider,provider_event_key,provider_reference,event_type,
        delivery_job_id,payload_sha256
      ) values (
        'resend',e.event_id,e.provider_reference,e.event_type,v_job_id,e.payload_sha256
      ) on conflict(provider,provider_event_key) do nothing;

      select payload_sha256 into v_existing_hash
      from public.independent_notification_delivery_events
      where provider='resend' and provider_event_key=e.event_id;
      if v_existing_hash is distinct from e.payload_sha256 then
        raise exception 'provider_event_key_conflict';
      end if;

      if e.event_type='email.delivery_delayed' then
        update public.independent_notification_delivery_jobs
        set last_error='provider_delivery_delayed',updated_at=v_now
        where id=v_job_id and status='sent';
      elsif e.event_type='email.delivered' then
        update public.independent_notification_delivery_jobs
        set status='delivered',delivered_at=v_now,locked_at=null,
            last_error=null,updated_at=v_now
        where id=v_job_id and status in ('processing','sent');
      else
        update public.independent_notification_delivery_jobs
        set status='failed',last_error=e.event_type,locked_at=null,updated_at=v_now
        where id=v_job_id and status in ('processing','sent','queued','retry');
        if e.event_type in ('email.bounced','email.complained') then
          insert into public.independent_notification_preferences(user_id,email_enabled,updated_at)
          select recipient_user_id,false,v_now
          from public.independent_notification_delivery_jobs where id=v_job_id
          on conflict(user_id) do update
            set email_enabled=false,updated_at=excluded.updated_at;
          update public.independent_notification_delivery_jobs
          set status='suppressed',last_error='email_recipient_suppressed',
              locked_at=null,updated_at=v_now
          where recipient_user_id=(select recipient_user_id from public.independent_notification_delivery_jobs where id=v_job_id)
            and channel='email' and status in ('queued','retry');
        end if;
      end if;
      update public.independent_notification_delivery_events
      set processed_at=v_now,processing_error=null
      where provider='resend' and provider_event_key=e.event_id;
    else
      select id into v_job_id from public.guest_notification_delivery_jobs
        where provider_reference=e.provider_reference and channel='email';
      v_scope := 'guest';
      if e.event_type='email.delivery_delayed' then
        update public.guest_notification_delivery_jobs
        set last_error='provider_delivery_delayed',updated_at=v_now
        where id=v_job_id and status='sent';
      elsif e.event_type='email.delivered' then
        update public.guest_notification_delivery_jobs
        set status='delivered',delivered_at=v_now,locked_at=null,
            last_error=null,updated_at=v_now
        where id=v_job_id and status in ('processing','sent');
      else
        update public.guest_notification_delivery_jobs
        set status='failed',last_error=e.event_type,locked_at=null,updated_at=v_now
        where id=v_job_id and status in ('processing','sent','queued');
      end if;
    end if;
  end if;

  if e.event_type in ('email.bounced','email.complained') then
    if e.email is null or pg_catalog.position('@' in e.email)=0 then
      raise exception 'suppression_email_required';
    end if;
    insert into public.email_suppressions(email,reason,source_event_id,details)
    values (
      pg_catalog.lower(pg_catalog.btrim(e.email)),
      case when e.event_type='email.complained' then 'complaint' else 'hard_bounce' end,
      e.event_id,
      pg_catalog.jsonb_build_object('provider','resend','event_type',e.event_type)
    )
    on conflict(email) do update
      set reason=case
        when public.email_suppressions.reason='manual' then 'manual'
        when public.email_suppressions.reason='complaint' then 'complaint'
        when excluded.reason='complaint' then 'complaint'
        else 'hard_bounce' end,
        source_event_id=case
          when public.email_suppressions.reason='manual' then public.email_suppressions.source_event_id
          else excluded.source_event_id end;
  end if;

  update public.resend_webhook_events
  set processed_at=v_now,processing_error=null,queue_scope=v_scope,delivery_job_id=v_job_id
  where event_id=e.event_id;

  if e.event_type='email.delivery_delayed' then return 'delayed'; end if;
  if e.event_type='email.delivered' then return 'delivered'; end if;
  return 'failed';
end;
$apply$;

create or replace function public.record_resend_webhook_event_v1(
  p_event_id text,
  p_event_type text,
  p_email text,
  p_provider_reference text,
  p_payload_sha256 text
) returns text
language plpgsql
security definer
set search_path=''
as $record$
declare
  e public.resend_webhook_events%rowtype;
begin
  if coalesce(auth.role(),'') <> 'service_role' then
    raise exception 'service_role_required';
  end if;
  if pg_catalog.length(pg_catalog.btrim(coalesce(p_event_id,''))) not between 1 and 200
    or pg_catalog.length(pg_catalog.btrim(coalesce(p_provider_reference,''))) not between 1 and 200
    or p_event_type is null
    or p_event_type not in ('email.delivery_delayed','email.delivered','email.bounced','email.complained','email.failed')
    or p_payload_sha256 is null
    or p_payload_sha256 !~ '^[0-9a-f]{64}
    raise exception 'invalid_provider_event';
  end if;

  insert into public.resend_webhook_events(
    event_id,event_type,email,provider_reference,payload_sha256
  ) values (
    p_event_id,p_event_type,
    case when p_email is null then null else pg_catalog.lower(pg_catalog.btrim(p_email)) end,
    p_provider_reference,p_payload_sha256
  ) on conflict(event_id) do nothing;

  select * into e from public.resend_webhook_events
  where event_id=p_event_id for update;

  if e.event_type is distinct from p_event_type
    or e.email is distinct from case when p_email is null then null else pg_catalog.lower(pg_catalog.btrim(p_email)) end
    or e.provider_reference is distinct from p_provider_reference
    or e.payload_sha256 is distinct from p_payload_sha256 then
    raise exception 'provider_event_key_conflict';
  end if;

  return private.apply_resend_webhook_event_v1(p_event_id);
end;
$record$;

create or replace function public.replay_resend_webhook_events_v1(
  p_provider_reference text
) returns integer
language plpgsql
security definer
set search_path=''
as $replay$
declare
  e record;
  v_count integer := 0;
begin
  if coalesce(auth.role(),'') <> 'service_role' then
    raise exception 'service_role_required';
  end if;
  if pg_catalog.length(pg_catalog.btrim(coalesce(p_provider_reference,''))) not between 1 and 200 then
    raise exception 'invalid_provider_reference';
  end if;

  for e in
    select event_id from public.resend_webhook_events
    where provider_reference=p_provider_reference and processed_at is null
    order by created_at,event_id
    for update
  loop
    perform private.apply_resend_webhook_event_v1(e.event_id);
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$replay$;

revoke all on function private.apply_resend_webhook_event_v1(text) from public,anon,authenticated;
revoke all on function public.record_resend_webhook_event_v1(text,text,text,text,text) from public,anon,authenticated;
revoke all on function public.replay_resend_webhook_events_v1(text) from public,anon,authenticated;
grant execute on function public.record_resend_webhook_event_v1(text,text,text,text,text) to service_role;
grant execute on function public.replay_resend_webhook_events_v1(text) to service_role;

commit;
 then
    raise exception 'invalid_provider_event';
  end if;

  insert into public.resend_webhook_events(
    event_id,event_type,email,provider_reference,payload_sha256
  ) values (
    p_event_id,p_event_type,
    case when p_email is null then null else pg_catalog.lower(pg_catalog.btrim(p_email)) end,
    p_provider_reference,p_payload_sha256
  ) on conflict(event_id) do nothing;

  select * into e from public.resend_webhook_events
  where event_id=p_event_id for update;

  if e.event_type is distinct from p_event_type
    or e.email is distinct from case when p_email is null then null else pg_catalog.lower(pg_catalog.btrim(p_email)) end
    or e.provider_reference is distinct from p_provider_reference
    or e.payload_sha256 is distinct from p_payload_sha256 then
    raise exception 'provider_event_key_conflict';
  end if;

  return private.apply_resend_webhook_event_v1(p_event_id);
end;
$record$;

create or replace function public.replay_resend_webhook_events_v1(
  p_provider_reference text
) returns integer
language plpgsql
security definer
set search_path=''
as $replay$
declare
  e record;
  v_count integer := 0;
begin
  if coalesce(auth.role(),'') <> 'service_role' then
    raise exception 'service_role_required';
  end if;
  if pg_catalog.length(pg_catalog.btrim(coalesce(p_provider_reference,''))) not between 1 and 200 then
    raise exception 'invalid_provider_reference';
  end if;

  for e in
    select event_id from public.resend_webhook_events
    where provider_reference=p_provider_reference and processed_at is null
    order by created_at,event_id
    for update
  loop
    perform private.apply_resend_webhook_event_v1(e.event_id);
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$replay$;

revoke all on function private.apply_resend_webhook_event_v1(text) from public,anon,authenticated;
revoke all on function public.record_resend_webhook_event_v1(text,text,text,text,text) from public,anon,authenticated;
revoke all on function public.replay_resend_webhook_events_v1(text) from public,anon,authenticated;
grant execute on function public.record_resend_webhook_event_v1(text,text,text,text,text) to service_role;
grant execute on function public.replay_resend_webhook_events_v1(text) to service_role;

commit;
