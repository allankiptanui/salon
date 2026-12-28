
create or replace function private.get_independent_professional_booking_options(
  p_professional_profile_id uuid
) returns jsonb
language sql
stable
security definer
set search_path = ''
as $function$
  with eligible as (
    select pp.id, pp.provider_account_id, pp.timezone
    from public.professional_profiles pp
    join public.provider_accounts pa on pa.id=pp.provider_account_id
    where pp.id=p_professional_profile_id
      and pp.discoverable=true and pp.publication_status='published'
      and pa.provider_type='independent' and pa.status='active'
      and exists (
        select 1 from public.independent_services s
        where s.professional_profile_id=pp.id
          and s.provider_account_id=pp.provider_account_id
          and s.active and s.publication_status='published'
      )
  )
  select jsonb_build_object(
    'professional_id',e.id,
    'timezone',e.timezone,
    'services',coalesce((
      select jsonb_agg(jsonb_build_object(
        'service_id',s.id,'name',s.name,'duration_minutes',s.duration_minutes,
        'price_minor',s.price_minor,'promotional_price_minor',s.promotional_price_minor,
        'currency_code',s.currency_code::text,'delivery_modes',s.delivery_modes
      ) order by s.name,s.id)
      from public.independent_services s
      where s.professional_profile_id=e.id and s.provider_account_id=e.provider_account_id
        and s.active and s.publication_status='published'
    ),'[]'::jsonb),
    'studio_locations',coalesce((
      select jsonb_agg(jsonb_build_object(
        'location_id',pl.id,'location_type',pl.location_type,
        'label',pl.label,'region',gr.name,'public_address',
        case when pl.exact_address_visibility='public' and pl.is_public
          and pl.location_type<>'mobile_base' then pl.public_address else null end
      ) order by pl.created_at,pl.id)
      from public.provider_locations pl
      left join public.geo_regions gr on gr.id=pl.region_id
      where pl.provider_account_id=e.provider_account_id and pl.active and pl.is_public
        and pl.location_type in ('independent_studio','meeting_point')
    ),'[]'::jsonb),
    'mobile_service_areas',coalesce((
      select jsonb_agg(jsonb_build_object(
        'region_id',psa.region_id,'area_type',psa.area_type,
        'region',gr.name,'radius_km',case when psa.area_type='radius'
          then round(psa.radius_meters::numeric/1000,1) else null end,
        'travel_fee_minor',psa.travel_fee_minor,'currency_code',psa.currency_code::text
      ) order by psa.created_at,psa.id)
      from public.provider_service_areas psa
      left join public.geo_regions gr on gr.id=psa.region_id
      where psa.provider_account_id=e.provider_account_id and psa.active
    ),'[]'::jsonb)
  )
  from eligible e;
$function$;

create or replace function public.get_independent_professional_booking_options(
  p_professional_profile_id uuid
) returns jsonb
language sql
stable
security invoker
set search_path = ''
as $function$
  select private.get_independent_professional_booking_options(p_professional_profile_id);
$function$;

revoke all on function private.get_independent_professional_booking_options(uuid) from public,anon,authenticated;
grant execute on function private.get_independent_professional_booking_options(uuid) to anon,authenticated;
revoke all on function public.get_independent_professional_booking_options(uuid) from public;
grant execute on function public.get_independent_professional_booking_options(uuid) to anon,authenticated;
