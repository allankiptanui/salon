CREATE OR REPLACE FUNCTION public.retry_independent_notification_delivery_job(p_actor uuid, p_job_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_provider_account_id uuid;
  v_status text;
  v_channel text;
  v_appointment_id uuid;
  v_retried_id uuid;
begin
  if p_actor is null or p_job_id is null then
    raise exception 'unauthorized' using errcode = '42501';
  end if;

  select j.provider_account_id, j.status, j.channel, j.appointment_id
    into v_provider_account_id, v_status, v_channel, v_appointment_id
  from public.independent_notification_delivery_jobs j
  where j.id = p_job_id
  for update;

  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;

  perform 1
  from public.profiles p
  where p.id = p_actor
    and p.suspended_at is null
    and p.deleted_at is null
  for share;

  if not found then
    raise exception 'unauthorized' using errcode = '42501';
  end if;

  perform 1
  from public.provider_account_memberships m
  where m.provider_account_id = v_provider_account_id
    and m.user_id = p_actor
    and m.active
    and m.role in ('owner', 'admin')
  for share;

  if not found then
    raise exception 'provider_access_required' using errcode = '42501';
  end if;

  if v_status not in ('failed', 'suppressed') then
    raise exception 'invalid_transition' using errcode = '23514';
  end if;

  update public.independent_notification_delivery_jobs
  set status = 'queued',
      attempts = 0,
      next_attempt_at = now(),
      locked_at = null,
      last_error = null,
      updated_at = now()
  where id = p_job_id
    and provider_account_id = v_provider_account_id
    and status in ('failed', 'suppressed')
  returning id into v_retried_id;

  if v_retried_id is null then
    raise exception 'concurrent_update' using errcode = '40001';
  end if;

  insert into public.provider_account_events (
    actor_user_id,
    provider_account_id,
    event_type,
    event_data
  ) values (
    p_actor,
    v_provider_account_id,
    'notification.independent_delivery.retry_requested',
    jsonb_build_object(
      'job_id', v_retried_id,
      'channel', v_channel,
      'appointment_id', v_appointment_id
    )
  );

  return v_retried_id;
end;
$function$
;

revoke all on function public.retry_independent_notification_delivery_job(uuid, uuid) from public, anon, authenticated;
grant execute on function public.retry_independent_notification_delivery_job(uuid, uuid) to service_role;
