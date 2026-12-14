-- Process Resend delivery events atomically with their deduplication record.
-- The event row and all related state changes commit or roll back together.
begin;

create or replace function public.process_resend_webhook_event(
  p_event_id text,
  p_event_type text,
  p_email_id text,
  p_email text default null,
  p_bounce_type text default null
) returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_now timestamptz := now();
  v_inserted text;
  v_permanent boolean := false;
begin
  if p_event_id is null or length(p_event_id) not between 1 and 200
     or p_event_type is null or length(p_event_type) not between 1 and 100
     or p_email_id is null or length(p_email_id) not between 1 and 200 then
    raise exception 'invalid_resend_event';
  end if;

  insert into public.resend_webhook_events(event_id,event_type,email_id,received_at)
  values(p_event_id,p_event_type,p_email_id,v_now)
  on conflict(event_id) do nothing
  returning event_id into v_inserted;

  if v_inserted is null then
    return false;
  end if;

  if p_event_type = 'email.delivery_delayed' then
    update public.notification_delivery_jobs
      set last_error='provider_delivery_delayed',updated_at=v_now
      where provider_reference=p_email_id and channel='email' and status='sent';
    update public.guest_notification_delivery_jobs
      set last_error='provider_delivery_delayed',updated_at=v_now
      where provider_reference=p_email_id and channel='email' and status='sent';

  elsif p_event_type = 'email.delivered' then
    update public.notification_delivery_jobs
      set status='delivered',delivered_at=v_now,last_error=null,locked_at=null,updated_at=v_now
      where provider_reference=p_email_id and channel='email' and status in ('sent','failed');
    update public.guest_notification_delivery_jobs
      set status='delivered',delivered_at=v_now,last_error=null,locked_at=null,updated_at=v_now
      where provider_reference=p_email_id and channel='email' and status in ('sent','failed');

  elsif p_event_type in ('email.bounced','email.complained','email.failed') then
    update public.notification_delivery_jobs
      set status='failed',last_error=p_event_type,locked_at=null,updated_at=v_now
      where provider_reference=p_email_id and channel='email'
        and status in ('sent','queued','processing');
    update public.guest_notification_delivery_jobs
      set status='failed',last_error=p_event_type,locked_at=null,updated_at=v_now
      where provider_reference=p_email_id and channel='email'
        and status in ('sent','queued','processing');

    v_permanent := p_event_type='email.complained'
      or (p_event_type='email.bounced' and lower(coalesce(p_bounce_type,'')) in ('permanent','hard'));

    if p_event_type='email.bounced' and lower(coalesce(p_bounce_type,'')) in ('temporary','soft') and p_email is not null then
      insert into public.email_soft_bounces(email,bounce_count,last_event_id,updated_at)
      values(lower(trim(p_email)),1,p_event_id,v_now)
      on conflict(email) do update set
        bounce_count=public.email_soft_bounces.bounce_count+1,
        last_event_id=excluded.last_event_id,
        updated_at=excluded.updated_at;

      if (select bounce_count from public.email_soft_bounces where email=lower(trim(p_email))) >= 3 then
        insert into public.email_suppressions(email,reason,source_event_id,details)
        values(lower(trim(p_email)),'soft_bounce_limit',p_event_id,
          jsonb_build_object('event_type',p_event_type,'bounce_type',p_bounce_type,'email_id',p_email_id,'soft_bounce_count',3))
        on conflict(email) do update set
          reason=excluded.reason,source_event_id=excluded.source_event_id,details=excluded.details;
      end if;
    end if;

    if v_permanent and p_email is not null then
      insert into public.email_suppressions(email,reason,source_event_id,details)
      values (
        lower(trim(p_email)),
        case when p_event_type='email.complained' then 'complaint' else 'hard_bounce' end,
        p_event_id,
        jsonb_build_object('event_type',p_event_type,'bounce_type',p_bounce_type,'email_id',p_email_id)
      )
      on conflict(email) do update set
        reason=excluded.reason,
        source_event_id=excluded.source_event_id,
        details=excluded.details;

      update public.notification_channel_preferences ncp
        set transactional_opt_in=false,marketing_opt_in=false,
            opted_out_at=v_now,updated_at=v_now
      from public.profiles p
      where p.id=ncp.user_id and ncp.channel='email'
        and lower(trim(p.email))=lower(trim(p_email));
    end if;
  end if;

  return true;
end;
$$;

revoke all on function public.process_resend_webhook_event(text,text,text,text,text)
  from public,anon,authenticated;
grant execute on function public.process_resend_webhook_event(text,text,text,text,text)
  to service_role;

commit;
