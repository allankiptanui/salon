-- Phase 2B: delivery-mode filtering and server-side result ordering.
-- Search is bounded to the existing public search RPC's 50-row maximum.
create or replace function public.search_independent_marketplace_discovery(
  p_query text default null,
  p_category text default null,
  p_latitude double precision default null,
  p_longitude double precision default null,
  p_radius_meters integer default 25000,
  p_min_price_minor bigint default null,
  p_max_price_minor bigint default null,
  p_delivery_mode text default null,
  p_sort_by text default 'recommended',
  p_limit integer default 30,
  p_offset integer default 0
)
returns table(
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
  mobile_service_areas jsonb,
  delivery_modes text[]
)
language plpgsql
stable
security invoker
set search_path = ''
as $function$
begin
  if p_delivery_mode is not null and p_delivery_mode not in ('studio','mobile') then
    raise exception 'invalid_delivery_mode';
  end if;
  if p_sort_by is null or p_sort_by not in ('recommended','price_asc','price_desc','experience') then
    raise exception 'invalid_sort_order';
  end if;

  return query
  with base as (
    select found.*,
      row_number() over () as search_order,
      coalesce(s.delivery_modes, array[]::text[]) as modes
    from public.search_independent_marketplace_nearby(
      p_query, p_category, null, p_latitude, p_longitude,
      p_radius_meters, p_min_price_minor, p_max_price_minor, 50, 0
    ) found
    join public.independent_services s on s.id=found.service_id
    where p_delivery_mode is null or p_delivery_mode=any(s.delivery_modes)
  )
  select
    b.service_id,b.professional_id,b.service_name,b.service_description,
    b.service_category,b.duration_minutes,b.price_minor,b.promotional_price_minor,
    b.currency_code,b.professional_name,b.headline,b.bio,b.years_experience,
    b.languages,b.specialties,b.timezone,b.location_options,b.mobile_service_areas,
    b.modes
  from base b
  order by
    case when p_sort_by='recommended' then b.search_order end asc nulls last,
    case when p_sort_by='price_asc' then b.currency_code end asc nulls last,
    case when p_sort_by='price_asc' then coalesce(b.promotional_price_minor,b.price_minor) end asc nulls last,
    case when p_sort_by='price_desc' then b.currency_code end asc nulls last,
    case when p_sort_by='price_desc' then coalesce(b.promotional_price_minor,b.price_minor) end desc nulls last,
    case when p_sort_by='experience' then b.years_experience end desc nulls last,
    b.service_id
  limit least(greatest(coalesce(p_limit,30),1),50)
  offset greatest(coalesce(p_offset,0),0);
end;
$function$;

revoke all on function public.search_independent_marketplace_discovery(
  text,text,double precision,double precision,integer,bigint,bigint,text,text,integer,integer
) from public;
revoke all on function public.search_independent_marketplace_discovery(
  text,text,double precision,double precision,integer,bigint,bigint,text,text,integer,integer
) from anon, authenticated;
grant execute on function public.search_independent_marketplace_discovery(
  text,text,double precision,double precision,integer,bigint,bigint,text,text,integer,integer
) to anon, authenticated;
