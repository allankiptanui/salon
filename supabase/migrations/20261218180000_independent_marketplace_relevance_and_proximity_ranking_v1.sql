-- Verified forward definition from the live database.
-- Ranking excludes private mobile-base coordinates from the distance tie-break.
CREATE OR REPLACE FUNCTION private.search_independent_marketplace_nearby(p_query text DEFAULT NULL::text, p_category text DEFAULT NULL::text, p_region_id uuid DEFAULT NULL::uuid, p_latitude double precision DEFAULT NULL::double precision, p_longitude double precision DEFAULT NULL::double precision, p_radius_meters integer DEFAULT 25000, p_min_price_minor bigint DEFAULT NULL::bigint, p_max_price_minor bigint DEFAULT NULL::bigint, p_limit integer DEFAULT 20, p_offset integer DEFAULT 0)
 RETURNS TABLE(service_id uuid, professional_id uuid, service_name text, service_description text, service_category text, duration_minutes smallint, price_minor bigint, promotional_price_minor bigint, currency_code text, professional_name text, headline text, bio text, years_experience smallint, languages text[], specialties text[], timezone text, location_options jsonb, mobile_service_areas jsonb)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_query text := nullif(lower(btrim(p_query)), '');
begin
  if (p_latitude is null) <> (p_longitude is null) then
    raise exception 'latitude_and_longitude_must_be_provided_together';
  end if;
  if p_latitude is not null and (p_latitude < -90 or p_latitude > 90
     or p_longitude < -180 or p_longitude > 180) then
    raise exception 'coordinates_out_of_range';
  end if;
  if p_radius_meters is null or p_radius_meters < 1000 or p_radius_meters > 100000 then
    raise exception 'search_radius_must_be_between_1_and_100_km';
  end if;
  if p_min_price_minor is not null and p_min_price_minor < 0 then
    raise exception 'minimum_price_cannot_be_negative';
  end if;
  if p_max_price_minor is not null and p_max_price_minor < 0 then
    raise exception 'maximum_price_cannot_be_negative';
  end if;
  if p_min_price_minor is not null and p_max_price_minor is not null
     and p_min_price_minor > p_max_price_minor then
    raise exception 'minimum_price_exceeds_maximum_price';
  end if;

  return query
  with recursive selected_regions as (
    select gr.id
    from public.geo_regions gr
    where p_region_id is not null and gr.id=p_region_id and gr.active
    union all
    select child.id
    from public.geo_regions child
    join selected_regions parent on child.parent_id=parent.id
    where child.active
  ),
  eligible as (
    select
      s.id as service_id, pp.id as professional_id,
      s.name as service_name, s.description as service_description,
      s.category as service_category, s.duration_minutes,
      s.price_minor, s.promotional_price_minor,
      s.currency_code::text as currency_code,
      pp.display_name as professional_name, pp.headline, pp.bio,
      pp.years_experience, pp.languages, pp.specialties, pp.timezone,
      s.provider_account_id
    from public.independent_services s
    join public.professional_profiles pp
      on pp.id=s.professional_profile_id
     and pp.provider_account_id=s.provider_account_id
    join public.provider_accounts pa on pa.id=s.provider_account_id
    where pa.provider_type='independent' and pa.status='active'
      and pp.discoverable=true and pp.publication_status='published'
      and s.active=true and s.publication_status='published'
      and (v_query is null
        or pp.display_name ilike '%'||v_query||'%'
        or coalesce(pp.headline,'') ilike '%'||v_query||'%'
        or coalesce(pp.bio,'') ilike '%'||v_query||'%'
        or s.name ilike '%'||v_query||'%'
        or s.category ilike '%'||v_query||'%')
      and (p_category is null or btrim(p_category)=''
        or lower(s.category)=lower(btrim(p_category)))
      and (p_min_price_minor is null
        or coalesce(s.promotional_price_minor,s.price_minor)>=p_min_price_minor)
      and (p_max_price_minor is null
        or coalesce(s.promotional_price_minor,s.price_minor)<=p_max_price_minor)
      and (
        (p_region_id is null and p_latitude is null)
        or (p_region_id is not null and (
          exists (
            select 1 from public.provider_locations pl
            where pl.provider_account_id=s.provider_account_id
              and pl.active and pl.region_id in (select id from selected_regions)
          )
          or exists (
            select 1 from public.provider_service_areas psa
            where psa.provider_account_id=s.provider_account_id
              and psa.active and psa.area_type='region'
              and psa.region_id in (select id from selected_regions)
          )
        ))
        or (p_latitude is not null and (
          exists (
            select 1 from public.provider_locations pl
            where pl.provider_account_id=s.provider_account_id
              and pl.active and pl.location_type in ('independent_studio','meeting_point')
              and pl.geog is not null
              and extensions.st_dwithin(
                pl.geog,
                extensions.st_setsrid(
                  extensions.st_makepoint(p_longitude,p_latitude),4326
                )::extensions.geography,
                p_radius_meters
              )
          )
          or exists (
            select 1
            from public.provider_service_areas psa
            join public.provider_locations origin
              on origin.id=psa.origin_location_id
             and origin.provider_account_id=psa.provider_account_id
             and origin.active and origin.geog is not null
            where psa.provider_account_id=s.provider_account_id
              and psa.active and psa.area_type='radius'
              and extensions.st_dwithin(
                origin.geog,
                extensions.st_setsrid(
                  extensions.st_makepoint(p_longitude,p_latitude),4326
                )::extensions.geography,
                psa.radius_meters
              )
          )
        ))
      )
  ),
  ranked as (
    select e.*,
      case
        when v_query is null then 0
        when lower(e.service_name)=v_query then 100
        when lower(e.professional_name)=v_query then 95
        when lower(e.service_name) like v_query||'%' then 85
        when lower(e.professional_name) like v_query||'%' then 80
        when lower(coalesce(e.service_category,''))=v_query then 75
        when lower(e.service_name) like '%'||v_query||'%' then 70
        when lower(e.professional_name) like '%'||v_query||'%' then 65
        when lower(coalesce(e.headline,'')) like '%'||v_query||'%' then 45
        when lower(coalesce(e.service_category,'')) like '%'||v_query||'%' then 40
        when lower(coalesce(e.bio,'')) like '%'||v_query||'%' then 20
        else 0
      end as text_relevance,
      case when p_latitude is null then null::double precision else (
        select min(distance.distance_meters)
        from (
          select extensions.st_distance(
            pl.geog,
            extensions.st_setsrid(extensions.st_makepoint(p_longitude,p_latitude),4326)::extensions.geography
          ) as distance_meters
          from public.provider_locations pl
          where pl.provider_account_id=e.provider_account_id
            and pl.active and pl.location_type in ('independent_studio','meeting_point')
            and pl.geog is not null
          union all
          select extensions.st_distance(
            origin.geog,
            extensions.st_setsrid(extensions.st_makepoint(p_longitude,p_latitude),4326)::extensions.geography
          ) as distance_meters
          from public.provider_service_areas psa
          join public.provider_locations origin
            on origin.id=psa.origin_location_id
           and origin.provider_account_id=psa.provider_account_id
          where psa.provider_account_id=e.provider_account_id
            and psa.active and psa.area_type='radius'
            and origin.active and origin.geog is not null
        ) distance
      ) end as nearest_public_or_service_origin_meters
    from eligible e
  )
  select
    r.service_id,r.professional_id,r.service_name,r.service_description,
    r.service_category,r.duration_minutes,r.price_minor,
    r.promotional_price_minor,r.currency_code,r.professional_name,
    r.headline,r.bio,r.years_experience,r.languages,r.specialties,r.timezone,
    coalesce((
      select jsonb_agg(jsonb_build_object(
        'location_type',pl.location_type,'label',pl.label,'region',gr.name,
        'public_address',case when pl.exact_address_visibility='public'
          and pl.is_public and pl.location_type<>'mobile_base'
          then pl.public_address else null end
      ) order by pl.created_at)
      from public.provider_locations pl
      left join public.geo_regions gr on gr.id=pl.region_id
      where pl.provider_account_id=r.provider_account_id
        and pl.active and pl.is_public
        and pl.location_type in ('independent_studio','meeting_point')
    ),'[]'::jsonb),
    coalesce((
      select jsonb_agg(jsonb_build_object(
        'area_type',psa.area_type,'region',gr.name,
        'radius_km',case when psa.area_type='radius'
          then round(psa.radius_meters::numeric/1000,1) else null end,
        'travel_fee_minor',psa.travel_fee_minor,'currency_code',psa.currency_code
      ) order by psa.created_at)
      from public.provider_service_areas psa
      left join public.geo_regions gr on gr.id=psa.region_id
      where psa.provider_account_id=r.provider_account_id and psa.active
    ),'[]'::jsonb)
  from ranked r
  order by
    r.text_relevance desc,
    r.nearest_public_or_service_origin_meters asc nulls last,
    r.years_experience desc nulls last,
    r.service_id
  limit least(greatest(coalesce(p_limit,20),1),50)
  offset greatest(coalesce(p_offset,0),0);
end;
$function$

