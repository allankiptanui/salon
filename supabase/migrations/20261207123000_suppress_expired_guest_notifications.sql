-- Prevent stale guest booking invitations from being delivered after their hold expires.
begin;

create or replace function public.claim_guest_notification_jobs(p_limit integer default 25)
returns table(job_id uuid,channel text,payload_ciphertext text,payload_iv text,payload_tag text,attempts integer,max_attempts integer)
language plpgsql
security definer
set search_path=public
as $function$
begin
  update public.guest_notification_delivery_jobs
  set status=case when attempts>=max_attempts then 'failed' else 'queued' end,
      locked_at=null,next_attempt_at=now(),last_error='dispatch_lease_expired',updated_at=now()
  where status='processing' and locked_at<now()-interval '10 minutes';

  update public.guest_notification_delivery_jobs j
  set status='suppressed',locked_at=null,last_error='invitation_expired',updated_at=now()
  from public.walk_in_booking_invites i
  join public.appointment_slot_holds h on h.id=i.slot_hold_id
  where j.invitation_id=i.id
    and j.status='queued'
    and (i.expires_at<=now() or i.consumed_at is not null or h.status<>'held' or h.expires_at<=now());

  return query
  with picked as (
    select j.id from public.guest_notification_delivery_jobs j
    join public.walk_in_booking_invites i on i.id=j.invitation_id
    join public.appointment_slot_holds h on h.id=i.slot_hold_id
    where j.status='queued' and j.next_attempt_at<=now() and j.attempts<j.max_attempts
      and i.expires_at>now() and i.consumed_at is null
      and h.status='held' and h.expires_at>now()
    order by j.next_attempt_at,j.created_at
    for update of j skip locked limit greatest(1,least(coalesce(p_limit,25),100))
  )
  update public.guest_notification_delivery_jobs j
  set status='processing',locked_at=now(),attempts=j.attempts+1,updated_at=now()
  from picked
  where j.id=picked.id
  returning j.id,j.channel,j.payload_ciphertext,j.payload_iv,j.payload_tag,j.attempts,j.max_attempts;
end;
$function$;
revoke all on function public.claim_guest_notification_jobs(integer) from public,anon,authenticated;
grant execute on function public.claim_guest_notification_jobs(integer) to service_role;

commit;
