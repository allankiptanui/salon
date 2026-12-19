-- Return studio address details only to the customer who owns the appointment,
-- and only when the provider's exact-address visibility setting permits it.
-- Mobile customer destinations remain in the separate private destination RPC.

create or replace function private.get_my_independent_booking_detail(p_appointment_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := (select auth.uid());
  v_result jsonb;
begin
  if v_actor is null or not exists (
    select 1 from public.profiles p
    where p.id=v_actor and p.role='customer'
      and p.suspended_at is null and p.deleted_at is null
  ) then
    raise exception 'active_customer_account_required';
  end if;

  select jsonb_build_object(
    'booking',jsonb_build_object(
      'id',a.id,'professional_name',pp.display_name,'professional_headline',pp.headline,
      'service_name',a.service_name_snapshot,'starts_at',a.starts_at,'ends_at',a.ends_at,
      'status',a.status,'duration_minutes',a.duration_minutes_snapshot,
      'price_minor',a.price_minor,'currency_code',a.currency_code,
      'delivery_mode',a.delivery_mode,'location_label',a.location_label_snapshot,
      'travel_fee_minor',a.travel_fee_minor_snapshot,'cancellation_reason',a.cancellation_reason,
      'service_started_at',a.service_started_at,'service_ended_at',a.service_ended_at,
      'created_at',a.created_at,'updated_at',a.updated_at,
      'studio_location',case when a.delivery_mode='studio' and pl.id is not null then
        jsonb_build_object(
          'label',coalesce(pl.label,a.location_label_snapshot),
          'region_name',gr.name,
          'address_visibility',pl.exact_address_visibility,
          'address',case
            when pl.exact_address_visibility='public' then pl.public_address
            when pl.exact_address_visibility='confirmed_booking_only'
              and a.status in ('confirmed','in_service') then pl.public_address
            else null
          end,
          'latitude',case
            when pl.exact_address_visibility='public' then pl.latitude
            when pl.exact_address_visibility='confirmed_booking_only'
              and a.status in ('confirmed','in_service') then pl.latitude
            else null
          end,
          'longitude',case
            when pl.exact_address_visibility='public' then pl.longitude
            when pl.exact_address_visibility='confirmed_booking_only'
              and a.status in ('confirmed','in_service') then pl.longitude
            else null
          end
        )
      else null end
    ),
    'events',coalesce((
      select jsonb_agg(jsonb_build_object(
        'event_type',e.event_type,'from_status',e.from_status,'to_status',e.to_status,
        'reason',e.reason,'created_at',e.created_at
      ) order by e.created_at,e.id)
      from public.independent_appointment_events e
      where e.independent_appointment_id=a.id
    ),'[]'::jsonb)
  ) into v_result
  from public.independent_appointments a
  join public.professional_profiles pp
    on pp.id=a.professional_profile_id and pp.provider_account_id=a.provider_account_id
  left join public.provider_locations pl
    on pl.id=a.provider_location_id
    and pl.provider_account_id=a.provider_account_id
    and pl.location_type in ('independent_studio','meeting_point')
  left join public.geo_regions gr on gr.id=pl.region_id
  where a.id=p_appointment_id and a.customer_id=v_actor;

  if v_result is null then raise exception 'appointment_not_found'; end if;
  return v_result;
end;
$function$;

revoke all on function private.get_my_independent_booking_detail(uuid) from public,anon,authenticated;
grant execute on function private.get_my_independent_booking_detail(uuid) to authenticated;
comment on function private.get_my_independent_booking_detail(uuid) is
'Customer-owned independent booking detail; studio exact address follows provider location visibility (public or confirmed/in-service only). Mobile customer destinations use the separate private destination RPC.';
