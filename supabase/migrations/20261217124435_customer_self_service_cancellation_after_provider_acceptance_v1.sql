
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

  -- Customers may cancel pending or provider-confirmed bookings until service
  -- begins. Once in_service, cancellation is no longer a customer self-service action.
  if v_appointment.status not in ('pending','confirmed') then
    raise exception 'booking_not_cancellable';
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
revoke all on function private.cancel_independent_booking(uuid,text) from public,anon;
grant execute on function private.cancel_independent_booking(uuid,text) to authenticated;
