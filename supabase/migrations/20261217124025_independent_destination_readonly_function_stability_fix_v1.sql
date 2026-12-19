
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

  -- Read-only lookup: no row lock is needed to disclose a destination.
  select * into v_appointment
  from public.independent_appointments a
  where a.id=p_appointment_id;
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
