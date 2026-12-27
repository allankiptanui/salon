-- Phase 2A: expose only approved public profile data and customer-facing policies.
-- Profile media remains in the private professional-portfolio bucket and is served
-- through a short-lived, eligibility-checked route. Verification documents are never exposed.

create or replace function public.get_independent_professional_public_profile(
  p_professional_profile_id uuid
) returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_profile jsonb;
  v_qualifications jsonb;
begin
  v_profile := private.get_independent_professional_public_profile(p_professional_profile_id);
  if v_profile is null then
    return null;
  end if;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'qualification_id', q.id,
      'qualification_type', q.qualification_type,
      'title', q.title,
      'institution', q.institution,
      'issued_on', q.issued_on,
      'expires_on', q.expires_on,
      'verification_status', q.verification_status,
      'is_expired', q.expires_on is not null and q.expires_on < current_date
    ) order by q.created_at desc, q.id
  ), '[]'::jsonb)
  into v_qualifications
  from public.professional_qualifications q
  where q.professional_profile_id = p_professional_profile_id
    and q.is_public = true;

  return v_profile || jsonb_build_object(
    'avatar_url', case when exists (
      select 1 from public.professional_profiles pp
      where pp.id=p_professional_profile_id and pp.avatar_path is not null
    ) then '/api/marketplace/professionals/' || p_professional_profile_id::text || '/media/avatar' else null end,
    'cover_url', case when exists (
      select 1 from public.professional_profiles pp
      where pp.id=p_professional_profile_id and pp.cover_path is not null
    ) then '/api/marketplace/professionals/' || p_professional_profile_id::text || '/media/cover' else null end,
    'qualifications', v_qualifications
  );
end;
$function$;

revoke all on function public.get_independent_professional_public_profile(uuid) from public;
revoke all on function public.get_independent_professional_public_profile(uuid) from anon, authenticated;
grant execute on function public.get_independent_professional_public_profile(uuid) to anon, authenticated;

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
    ),'[]'::jsonb),
    'booking_policy',coalesce((
      select jsonb_build_object(
        'advance_booking_days',bp.advance_booking_days,
        'minimum_notice_hours',bp.minimum_notice_hours,
        'cancellation_notice_hours',bp.cancellation_notice_hours,
        'reschedule_notice_hours',bp.reschedule_notice_hours,
        'customer_policy_note',bp.customer_policy_note
      )
      from public.professional_booking_policies bp
      where bp.professional_profile_id=e.id
    ), jsonb_build_object(
      'advance_booking_days',60,
      'minimum_notice_hours',2,
      'cancellation_notice_hours',24,
      'reschedule_notice_hours',24,
      'customer_policy_note',null
    ))
  )
  from eligible e;
$function$;

revoke all on function private.get_independent_professional_booking_options(uuid) from public, anon, authenticated;
grant execute on function private.get_independent_professional_booking_options(uuid) to anon, authenticated;
