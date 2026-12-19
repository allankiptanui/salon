
alter function public.search_independent_marketplace(text,text,uuid,bigint,bigint,integer,integer)
  set schema private;

revoke all on function private.search_independent_marketplace(text,text,uuid,bigint,bigint,integer,integer) from public;
grant usage on schema private to anon, authenticated;
grant execute on function private.search_independent_marketplace(text,text,uuid,bigint,bigint,integer,integer) to anon, authenticated;

create function public.search_independent_marketplace(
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
security invoker
set search_path = ''
as $function$
  select *
  from private.search_independent_marketplace(
    p_query, p_category, p_region_id,
    p_min_price_minor, p_max_price_minor, p_limit, p_offset
  );
$function$;

revoke all on function public.search_independent_marketplace(text,text,uuid,bigint,bigint,integer,integer) from public;
grant execute on function public.search_independent_marketplace(text,text,uuid,bigint,bigint,integer,integer) to anon, authenticated;
comment on function public.search_independent_marketplace(text,text,uuid,bigint,bigint,integer,integer)
is 'Privacy-safe public marketplace search wrapper. The restricted implementation returns only published independent service and professional fields.';
