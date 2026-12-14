-- Email-first delivery: claim only email jobs; SMS/WhatsApp remain queued.
begin;

create or replace function public.claim_email_notification_delivery_jobs(p_limit integer default 25)
returns table(job_id uuid,notification_id uuid,user_id uuid,channel text,event_class text,title text,body text,email text,phone text)
language plpgsql security definer set search_path=public
as $function$
begin
  return query
  with candidates as (
    select j.id
    from public.notification_delivery_jobs j
    join public.notifications n on n.id=j.notification_id
    join public.notification_channel_preferences p
      on p.salon_id=j.salon_id and p.user_id=j.user_id and p.channel=j.channel
    where j.channel='email'
      and j.status in ('queued','failed')
      and j.attempts<j.max_attempts
      and j.next_attempt_at<=now()
      and (j.locked_at is null or j.locked_at<now()-interval '10 minutes')
      and p.opted_out_at is null
      and case when j.event_class='marketing' then p.marketing_opt_in else p.transactional_opt_in end
    order by j.next_attempt_at,j.created_at
    for update of j skip locked
    limit greatest(1,least(coalesce(p_limit,25),100))
  ), claimed as (
    update public.notification_delivery_jobs j
      set status='processing',attempts=j.attempts+1,locked_at=now(),updated_at=now()
    from candidates c where j.id=c.id
    returning j.*
  )
  select c.id,c.notification_id,c.user_id,c.channel,c.event_class,n.title,n.body,p.email,p.phone
  from claimed c
  join public.notifications n on n.id=c.notification_id
  join public.profiles p on p.id=c.user_id;
end;
$function$;
revoke all on function public.claim_email_notification_delivery_jobs(integer) from public,anon,authenticated;
grant execute on function public.claim_email_notification_delivery_jobs(integer) to service_role;

create or replace function public.claim_guest_email_notification_jobs(p_limit integer default 25)
returns table(job_id uuid,channel text,payload_ciphertext text,payload_iv text,payload_tag text,attempts integer,max_attempts integer)
language plpgsql security definer set search_path=public
as $function$
begin
  update public.guest_notification_delivery_jobs j
  set status=case when j.attempts>=j.max_attempts then 'failed' else 'queued' end,
      locked_at=null,next_attempt_at=now(),last_error='dispatch_lease_expired',updated_at=now()
  where j.status='processing' and j.locked_at<now()-interval '10 minutes' and j.channel='email';

  update public.guest_notification_delivery_jobs j
  set status='suppressed',locked_at=null,last_error='invitation_expired',updated_at=now()
  from public.walk_in_booking_invites i
  join public.appointment_slot_holds h on h.id=i.slot_hold_id
  where j.invitation_id=i.id and j.channel='email' and j.status='queued'
    and (i.expires_at<=now() or i.consumed_at is not null or h.status<>'held' or h.expires_at<=now());

  return query
  with picked as (
    select j.id from public.guest_notification_delivery_jobs j
    join public.walk_in_booking_invites i on i.id=j.invitation_id
    join public.appointment_slot_holds h on h.id=i.slot_hold_id
    where j.channel='email' and j.status='queued' and j.next_attempt_at<=now()
      and j.attempts<j.max_attempts and i.expires_at>now() and i.consumed_at is null
      and h.status='held' and h.expires_at>now()
    order by j.next_attempt_at,j.created_at
    for update of j skip locked limit greatest(1,least(coalesce(p_limit,25),100))
  )
  update public.guest_notification_delivery_jobs j
  set status='processing',locked_at=now(),attempts=j.attempts+1,updated_at=now()
  from picked where j.id=picked.id
  returning j.id,j.channel,j.payload_ciphertext,j.payload_iv,j.payload_tag,j.attempts,j.max_attempts;
end;
$function$;
revoke all on function public.claim_guest_email_notification_jobs(integer) from public,anon,authenticated;
grant execute on function public.claim_guest_email_notification_jobs(integer) to service_role;

commit;
