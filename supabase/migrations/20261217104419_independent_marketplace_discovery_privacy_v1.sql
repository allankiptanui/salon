
create or replace function public.search_independent_marketplace(
  p_query text default null,
  p_category text default null,
  p_region_id uuid default null,
  p_min_price_minor bigint default null,
  p_max_price_minor bigint default null,
  p_limit integer default 20,
  p_offset integer default 0
)
returns table (
  service_id uuid,
  professional_id uuid,
  service_name text,
  service_description text,
  service_category text,
  duration_minutes smallint,
  price_minor bigint,
  promotional_price_minor bigint,
  currency_code text,
  professional_name text,
  headline text,
  bio text,
  years_experience smallint,
  languages text[],
  specialties text[],
  timezone text,
  location_options jsonb,
  mobile_service_areas jsonb
)
language sql
stable
security definer
set search_path = ''
as $function$
  with recursive selected_regions as (
    select gr.id
    from public.geo_regions gr
    where p_region_id is not null
      and gr.id = p_region_id
      and gr.active
    union all
    select child.id
    from public.geo_regions child
    join selected_regions parent on child.parent_id = parent.id
    where child.active
  ),
  eligible as (
    select
      s.id as service_id,
      pp.id as professional_id,
      s.name as service_name,
      s.description as service_description,
      s.category as service_category,
      s.duration_minutes,
      s.price_minor,
      s.promotional_price_minor,
      s.currency_code::text as currency_code,
      pp.display_name as professional_name,
      pp.headline,
      pp.bio,
      pp.years_experience,
      pp.languages,
      pp.specialties,
      pp.timezone,
      s.provider_account_id
    from public.independent_services s
    join public.professional_profiles pp
      on pp.id = s.professional_profile_id
     and pp.provider_account_id = s.provider_account_id
    join public.provider_accounts pa
      on pa.id = s.provider_account_id
    where pa.provider_type = 'independent'
      and pa.status = 'active'
      and pp.discoverable = true
      and pp.publication_status = 'published'
      and s.active = true
      and s.publication_status = 'published'
      and (p_query is null or btrim(p_query) = ''
        or pp.display_name ilike '%' || btrim(p_query) || '%'
        or coalesce(pp.headline, '') ilike '%' || btrim(p_query) || '%'
        or coalesce(pp.bio, '') ilike '%' || btrim(p_query) || '%'
        or s.name ilike '%' || btrim(p_query) || '%'
        or s.category ilike '%' || btrim(p_query) || '%')
      and (p_category is null or btrim(p_category) = ''
        or lower(s.category) = lower(btrim(p_category)))
      and (p_min_price_minor is null or coalesce(s.promotional_price_minor, s.price_minor) >= p_min_price_minor)
      and (p_max_price_minor is null or coalesce(s.promotional_price_minor, s.price_minor) <= p_max_price_minor)
      and (
        p_region_id is null
        or exists (
          select 1
          from public.provider_locations pl
          where pl.provider_account_id = s.provider_account_id
            and pl.active
            and pl.region_id in (select id from selected_regions)
        )
        or exists (
          select 1
          from public.provider_service_areas psa
          where psa.provider_account_id = s.provider_account_id
            and psa.active
            and psa.area_type = 'region'
            and psa.region_id in (select id from selected_regions)
        )
      )
  )
  select
    e.service_id,
    e.professional_id,
    e.service_name,
    e.service_description,
    e.service_category,
    e.duration_minutes,
    e.price_minor,
    e.promotional_price_minor,
    e.currency_code,
    e.professional_name,
    e.headline,
    e.bio,
    e.years_experience,
    e.languages,
    e.specialties,
    e.timezone,
    coalesce((
      select jsonb_agg(jsonb_build_object(
        'location_type', pl.location_type,
        'label', pl.label,
        'region', gr.name,
        'public_address',
          case when pl.exact_address_visibility = 'public'
                 and pl.is_public
                 and pl.location_type <> 'mobile_base'
               then pl.public_address else null end
      ) order by pl.created_at)
      from public.provider_locations pl
      left join public.geo_regions gr on gr.id = pl.region_id
      where pl.provider_account_id = e.provider_account_id
        and pl.active
        and pl.is_public
        and pl.location_type in ('independent_studio','meeting_point')
    ), '[]'::jsonb) as location_options,
    coalesce((
      select jsonb_agg(jsonb_build_object(
        'area_type', psa.area_type,
        'region', gr.name,
        'radius_km', case when psa.area_type = 'radius'
          then round(psa.radius_meters::numeric / 1000, 1) else null end,
        'travel_fee_minor', psa.travel_fee_minor,
        'currency_code', psa.currency_code
      ) order by psa.created_at)
      from public.provider_service_areas psa
      left join public.geo_regions gr on gr.id = psa.region_id
      where psa.provider_account_id = e.provider_account_id
        and psa.active
    ), '[]'::jsonb) as mobile_service_areas
  from eligible e
  order by e.professional_name, e.service_name, e.service_id
  limit least(greatest(coalesce(p_limit, 20), 1), 50)
  offset greatest(coalesce(p_offset, 0), 0);
$function$;

revoke all on function public.search_independent_marketplace(text,text,uuid,bigint,bigint,integer,integer) from public;
grant execute on function public.search_independent_marketplace(text,text,uuid,bigint,bigint,integer,integer) to anon, authenticated;

comment on function public.search_independent_marketplace(text,text,uuid,bigint,bigint,integer,integer)
is 'Privacy-safe public marketplace search for published independent professional services. Never returns private addresses, coordinates, account IDs, user IDs, or verification data.';
