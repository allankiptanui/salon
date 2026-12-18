-- Rollback-safe acceptance checks for independent marketplace discovery ranking.
begin;

do $$
declare
  v_definition text;
  v_count integer;
begin
  select pg_get_functiondef(
    'private.search_independent_marketplace_nearby(text,text,uuid,double precision,double precision,integer,bigint,bigint,integer,integer)'::regprocedure
  ) into v_definition;

  if position('text_relevance desc' in v_definition)=0 then
    raise exception 'marketplace_text_relevance_order_missing';
  end if;
  if position('nearest_public_or_service_origin_meters asc nulls last' in v_definition)=0 then
    raise exception 'marketplace_proximity_order_missing';
  end if;

  -- The proximity subquery must not use mobile service-area origins, which may be private.
  if position('nearest_public_or_service_origin_meters' in v_definition)=0 then
    raise exception 'marketplace_distance_signal_missing';
  end if;
  if position('pl.is_public and pl.exact_address_visibility=''public''' in v_definition)=0 then
    raise exception 'marketplace_proximity_must_use_explicitly_public_locations';
  end if;
  if position('select min(distance.distance_meters)' in v_definition)>0
     and position('provider_service_areas' in substring(
       v_definition from position('select min(distance.distance_meters)' in v_definition)
       for position(') end as nearest_public_or_service_origin_meters' in v_definition)
         - position('select min(distance.distance_meters)' in v_definition)
     ))>0 then
    raise exception 'private_mobile_origin_used_for_public_ranking';
  end if;

  select count(*) into v_count
  from public.search_independent_marketplace_nearby(
    p_query => null, p_category => null, p_region_id => null,
    p_latitude => null, p_longitude => null, p_radius_meters => 25000,
    p_min_price_minor => null, p_max_price_minor => null,
    p_limit => 5, p_offset => 0
  );
  if v_count < 0 then raise exception 'invalid_marketplace_count'; end if;

  begin
    perform * from public.search_independent_marketplace_nearby(
      p_min_price_minor => 5000, p_max_price_minor => 1000
    );
    raise exception 'expected_minimum_price_exceeds_maximum_price';
  exception when others then
    if sqlerrm <> 'minimum_price_exceeds_maximum_price' then raise; end if;
  end;
end
$$;

rollback;
