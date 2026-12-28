
create or replace function private.respond_independent_booking(
  p_appointment_id uuid, p_decision text, p_reason text default null
) returns void
language plpgsql
security definer
set search_path = pg_catalog, public, auth, private
as $function$
declare
  v_actor uuid := (select auth.uid());
  v_appointment public.independent_appointments%rowtype;
  v_next_status text;
  v_event_type text;
begin
  if v_actor is null or not exists (
    select 1 from public.profiles p
    where p.id=v_actor and p.suspended_at is null and p.deleted_at is null
  ) then raise exception 'active_account_required'; end if;

  if p_decision not in ('accept','decline') then raise exception 'invalid_decision'; end if;
  if p_reason is not null and length(p_reason)>500 then raise exception 'reason_too_long'; end if;
  if p_decision='decline' and length(btrim(coalesce(p_reason,'')))<5 then
    raise exception 'decline_reason_required';
  end if;

  select * into v_appointment
  from public.independent_appointments
  where id=p_appointment_id for update;
  if not found then raise exception 'appointment_not_found'; end if;

  if not exists (
    select 1 from public.provider_accounts pa
    where pa.id=v_appointment.provider_account_id
      and pa.provider_type='independent' and pa.status='active'
  ) or not private.provider_account_can_manage_professionals(v_appointment.provider_account_id) then
    raise exception 'forbidden';
  end if;

  v_next_status := case when p_decision='accept' then 'confirmed' else 'cancelled' end;
  v_event_type := case when p_decision='accept' then 'booking.accepted' else 'booking.declined' end;

  -- A retry of the same successful action by the same actor is a no-op.
  if v_appointment.status=v_next_status and exists (
    select 1 from public.independent_appointment_events e
    where e.independent_appointment_id=v_appointment.id
      and e.actor_id=v_actor and e.event_type=v_event_type
      and e.to_status=v_next_status
  ) then return; end if;

  if v_appointment.status<>'pending' then raise exception 'appointment_not_pending'; end if;

  update public.independent_appointments
  set status=v_next_status,
      cancellation_reason=case when p_decision='decline' then btrim(p_reason) else null end,
      updated_at=now()
  where id=v_appointment.id;

  insert into public.independent_appointment_events(
    independent_appointment_id,provider_account_id,professional_profile_id,
    actor_id,event_type,from_status,to_status,reason
  ) values (
    v_appointment.id,v_appointment.provider_account_id,v_appointment.professional_profile_id,
    v_actor,v_event_type,v_appointment.status,v_next_status,nullif(btrim(p_reason),'')
  );
end;
$function$;

create or replace function private.cancel_independent_booking(
  p_appointment_id uuid, p_reason text default null
) returns void
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $function$
declare
  v_actor uuid := (select auth.uid());
  v_appointment public.independent_appointments%rowtype;
begin
  if v_actor is null or not exists (
    select 1 from public.profiles p
    where p.id=v_actor and p.role='customer'
      and p.suspended_at is null and p.deleted_at is null
  ) then raise exception 'active_customer_account_required'; end if;
  if p_reason is not null and length(p_reason)>500 then raise exception 'reason_too_long'; end if;

  select * into v_appointment
  from public.independent_appointments
  where id=p_appointment_id for update;
  if not found or v_appointment.customer_id<>v_actor then
    raise exception 'appointment_not_found';
  end if;

  if v_appointment.status='cancelled' and exists (
    select 1 from public.independent_appointment_events e
    where e.independent_appointment_id=v_appointment.id
      and e.actor_id=v_actor and e.event_type='booking.customer_cancelled'
      and e.to_status='cancelled'
  ) then return; end if;

  -- Customer cancellation after provider acceptance remains blocked until a
  -- provider cancellation policy is explicitly configured and approved.
  if v_appointment.status<>'pending' then
    raise exception 'customer_cancellation_after_provider_acceptance_requires_provider_policy';
  end if;

  update public.independent_appointments
  set status='cancelled', cancellation_reason=nullif(btrim(p_reason),''),
      updated_at=now()
  where id=v_appointment.id;

  insert into public.independent_appointment_events(
    independent_appointment_id,provider_account_id,professional_profile_id,
    actor_id,event_type,from_status,to_status,reason
  ) values (
    v_appointment.id,v_appointment.provider_account_id,v_appointment.professional_profile_id,
    v_actor,'booking.customer_cancelled',v_appointment.status,'cancelled',nullif(btrim(p_reason),'')
  );
end;
$function$;

create or replace function private.advance_independent_booking(
  p_appointment_id uuid, p_next_status text, p_reason text default null
) returns void
language plpgsql
security definer
set search_path = pg_catalog, public, auth, private
as $function$
declare
  v_actor uuid := (select auth.uid());
  v_appointment public.independent_appointments%rowtype;
begin
  if v_actor is null or not exists (
    select 1 from public.profiles p
    where p.id=v_actor and p.suspended_at is null and p.deleted_at is null
  ) then raise exception 'active_account_required'; end if;
  if p_next_status not in ('in_service','completed','cancelled','no_show') then
    raise exception 'invalid_next_status';
  end if;
  if p_reason is not null and length(p_reason)>500 then raise exception 'reason_too_long'; end if;

  select * into v_appointment
  from public.independent_appointments
  where id=p_appointment_id for update;
  if not found then raise exception 'appointment_not_found'; end if;

  if not exists (
    select 1 from public.provider_accounts pa
    where pa.id=v_appointment.provider_account_id
      and pa.provider_type='independent' and pa.status='active'
  ) or not private.provider_account_can_manage_professionals(v_appointment.provider_account_id) then
    raise exception 'forbidden';
  end if;

  if v_appointment.status=p_next_status and exists (
    select 1 from public.independent_appointment_events e
    where e.independent_appointment_id=v_appointment.id
      and e.actor_id=v_actor and e.to_status=p_next_status
  ) then return; end if;

  if v_appointment.status='confirmed' and p_next_status='in_service' then
    if now()<v_appointment.starts_at then raise exception 'appointment_not_started'; end if;
  elsif v_appointment.status='in_service' and p_next_status='completed' then
    if v_appointment.service_started_at is null then raise exception 'service_start_missing'; end if;
  elsif v_appointment.status='confirmed' and p_next_status='no_show' then
    if now()<v_appointment.ends_at then raise exception 'appointment_window_not_finished'; end if;
  elsif v_appointment.status in ('pending','confirmed') and p_next_status='cancelled' then
    if length(btrim(coalesce(p_reason,'')))<5 then raise exception 'cancellation_reason_required'; end if;
  else
    raise exception 'invalid_appointment_transition';
  end if;

  update public.independent_appointments
  set status=p_next_status,
      service_started_at=case when p_next_status='in_service' then coalesce(service_started_at,now()) else service_started_at end,
      service_ended_at=case when p_next_status='completed' then now() else service_ended_at end,
      cancellation_reason=case when p_next_status='cancelled' then btrim(p_reason) else cancellation_reason end,
      updated_at=now()
  where id=v_appointment.id;

  insert into public.independent_appointment_events(
    independent_appointment_id,provider_account_id,professional_profile_id,
    actor_id,event_type,from_status,to_status,reason
  ) values (
    v_appointment.id,v_appointment.provider_account_id,v_appointment.professional_profile_id,
    v_actor,'booking.status_changed',v_appointment.status,p_next_status,nullif(btrim(p_reason),'')
  );
end;
$function$;

create or replace function private.get_independent_booking_destination(p_appointment_id uuid)
returns table(address_text text, region_name text, latitude numeric, longitude numeric, access_instructions text)
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_uid uuid := (select auth.uid());
  v_appointment public.independent_appointments%rowtype;
  v_profile_active boolean;
  v_is_customer boolean;
  v_is_provider boolean;
begin
  if v_uid is null then raise exception 'authentication_required'; end if;

  select exists (
    select 1 from public.profiles p
    where p.id=v_uid and p.suspended_at is null and p.deleted_at is null
  ), exists (
    select 1 from public.profiles p
    where p.id=v_uid and p.role='customer'
      and p.suspended_at is null and p.deleted_at is null
  )
  into v_profile_active, v_is_customer;

  if not v_profile_active then raise exception 'active_account_required'; end if;

  select * into v_appointment
  from public.independent_appointments a
  where a.id=p_appointment_id
  for share;
  if not found then raise exception 'appointment_not_found'; end if;

  if v_appointment.customer_id=v_uid then
    if not v_is_customer then raise exception 'not_authorized'; end if;
  else
    select exists (
      select 1
      from public.provider_accounts pa
      where pa.id=v_appointment.provider_account_id
        and pa.provider_type='independent' and pa.status='active'
    ) and public.provider_account_has_access(v_appointment.provider_account_id)
    into v_is_provider;
    if not coalesce(v_is_provider,false) then raise exception 'not_authorized'; end if;
  end if;

  if v_appointment.delivery_mode<>'mobile'
     or v_appointment.status not in ('pending','confirmed','in_service') then
    raise exception 'destination_not_available';
  end if;

  return query
  select d.address_text,r.name,d.latitude,d.longitude,d.access_instructions
  from private.independent_booking_destinations d
  join public.geo_regions r on r.id=d.region_id
  where d.id=v_appointment.customer_destination_id
    and d.independent_appointment_id=p_appointment_id
    and d.customer_id=v_appointment.customer_id
    and d.provider_account_id=v_appointment.provider_account_id;
end;
$function$;

revoke all on function private.respond_independent_booking(uuid,text,text) from public, anon;
revoke all on function private.cancel_independent_booking(uuid,text) from public, anon;
revoke all on function private.advance_independent_booking(uuid,text,text) from public, anon;
revoke all on function private.get_independent_booking_destination(uuid) from public, anon;
grant execute on function private.respond_independent_booking(uuid,text,text) to authenticated;
grant execute on function private.cancel_independent_booking(uuid,text) to authenticated;
grant execute on function private.advance_independent_booking(uuid,text,text) to authenticated;
grant execute on function private.get_independent_booking_destination(uuid) to authenticated;
