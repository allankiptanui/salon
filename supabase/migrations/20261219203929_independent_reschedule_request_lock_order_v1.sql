-- Keep a consistent appointment -> slot-hold -> reschedule-request lock order.
create or replace function private.respond_independent_booking_reschedule(
  p_request_id uuid,p_decision text,p_reason text default null
) returns text
language plpgsql security definer
set search_path = pg_catalog, public, auth, private
as $function$
declare
  v_actor uuid := (select auth.uid());
  v_request public.independent_booking_reschedule_requests%rowtype;
  v_appointment public.independent_appointments%rowtype;
  v_hold public.independent_appointment_slot_holds%rowtype;
  v_timezone text;
begin
  if v_actor is null or not exists(select 1 from public.profiles p
    where p.id=v_actor and p.suspended_at is null and p.deleted_at is null) then
    raise exception 'active_account_required';
  end if;
  if p_decision not in ('accept','decline') then raise exception 'invalid_decision'; end if;
  if p_decision='decline' and length(btrim(coalesce(p_reason,'')))<5 then
    raise exception 'reschedule_decline_reason_required';
  end if;
  if p_reason is not null and length(p_reason)>500 then raise exception 'reason_too_long'; end if;

  select * into v_request from public.independent_booking_reschedule_requests where id=p_request_id;
  if not found then raise exception 'reschedule_request_not_found'; end if;
  if not exists(select 1 from public.provider_accounts a
    where a.id=v_request.provider_account_id and a.provider_type='independent' and a.status='active')
    or not private.provider_account_can_manage_professionals(v_request.provider_account_id) then
    raise exception 'forbidden';
  end if;

  select * into v_appointment from public.independent_appointments
  where id=v_request.independent_appointment_id for update;
  if not found then raise exception 'appointment_not_found'; end if;

  -- Match the cancellation trigger's lock order: appointment, hold, request.
  select * into v_hold from public.independent_appointment_slot_holds
  where id=v_request.slot_hold_id for update;
  select * into v_request from public.independent_booking_reschedule_requests
  where id=p_request_id for update;
  if v_request.status in ('accepted','declined','cancelled','expired') then return v_request.status; end if;
  if v_request.status<>'pending' then return v_request.status; end if;

  if v_appointment.status<>'confirmed'
     or v_appointment.starts_at<>v_request.old_starts_at
     or v_appointment.ends_at<>v_request.old_ends_at then
    update public.independent_booking_reschedule_requests set status='expired',updated_at=now() where id=v_request.id;
    update public.independent_appointment_slot_holds set status='cancelled',updated_at=now() where id=v_request.slot_hold_id and status='held';
    return 'expired';
  end if;
  if v_request.expires_at<=now() or v_hold.status<>'held' or v_hold.expires_at<=now() then
    update public.independent_booking_reschedule_requests set status='expired',updated_at=now() where id=v_request.id;
    update public.independent_appointment_slot_holds set status='expired',updated_at=now() where id=v_request.slot_hold_id and status='held';
    return 'expired';
  end if;

  if p_decision='decline' then
    update public.independent_booking_reschedule_requests set status='declined',updated_at=now() where id=v_request.id;
    update public.independent_appointment_slot_holds set status='cancelled',updated_at=now() where id=v_request.slot_hold_id and status='held';
    insert into public.independent_appointment_events(
      independent_appointment_id,provider_account_id,professional_profile_id,
      actor_id,event_type,from_status,to_status,reason,metadata
    ) values (
      v_appointment.id,v_appointment.provider_account_id,v_appointment.professional_profile_id,
      v_actor,'booking.reschedule_declined',v_appointment.status,v_appointment.status,
      nullif(btrim(p_reason),''),
      jsonb_build_object('request_id',v_request.id,'proposed_starts_at',v_request.proposed_starts_at)
    );
    return 'declined';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_appointment.professional_profile_id::text,0));
  update public.independent_appointment_slot_holds
  set status='claimed',updated_at=now() where id=v_request.slot_hold_id and status='held';
  select pp.timezone into v_timezone from public.professional_profiles pp where pp.id=v_appointment.professional_profile_id;
  if not exists(
    select 1 from private.compute_independent_booking_slots_core(
      v_appointment.professional_profile_id,v_appointment.independent_service_id,
      (v_request.proposed_starts_at at time zone v_timezone)::date,true
    ) s where s.slot=v_request.proposed_starts_at
  ) then
    update public.independent_appointment_slot_holds set status='cancelled',updated_at=now() where id=v_request.slot_hold_id;
    update public.independent_booking_reschedule_requests set status='expired',updated_at=now() where id=v_request.id;
    return 'unavailable';
  end if;

  update public.independent_appointments
  set starts_at=v_request.proposed_starts_at,ends_at=v_request.proposed_ends_at,
      busy_starts_at=v_request.proposed_busy_starts_at,busy_ends_at=v_request.proposed_busy_ends_at,
      updated_at=now()
  where id=v_appointment.id;
  update public.independent_booking_reschedule_requests set status='accepted',updated_at=now() where id=v_request.id;
  insert into public.independent_appointment_events(
    independent_appointment_id,provider_account_id,professional_profile_id,
    actor_id,event_type,from_status,to_status,reason,metadata
  ) values (
    v_appointment.id,v_appointment.provider_account_id,v_appointment.professional_profile_id,
    v_actor,'booking.reschedule_accepted',v_appointment.status,v_appointment.status,
    'Provider accepted the customer''s proposed appointment time.',
    jsonb_build_object('request_id',v_request.id,
      'old_starts_at',v_appointment.starts_at,'old_ends_at',v_appointment.ends_at,
      'new_starts_at',v_request.proposed_starts_at,'new_ends_at',v_request.proposed_ends_at)
  );
  return 'accepted';
exception when exclusion_violation then raise exception 'reschedule_slot_unavailable';
end;
$function$;
revoke all on function private.respond_independent_booking_reschedule(uuid,text,text) from public,anon;
grant execute on function private.respond_independent_booking_reschedule(uuid,text,text) to authenticated;