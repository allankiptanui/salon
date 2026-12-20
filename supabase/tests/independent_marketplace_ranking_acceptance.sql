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


-- Sequence 56 regression: neither regional eligibility nor proximity ranking may
-- use a provider location that is not explicitly public.
do $$
declare
  v_nearby text;
  v_legacy text;
  v_rank text;
  v_rank_start integer;
  v_rank_end integer;
  v_region text;
  v_region_start integer;
  v_region_end integer;
begin
  select pg_get_functiondef(
    'private.search_independent_marketplace_nearby(text,text,uuid,double precision,double precision,integer,bigint,bigint,integer,integer)'::regprocedure
  ) into v_nearby;
  select pg_get_functiondef(
    'private.search_independent_marketplace(text,text,uuid,bigint,bigint,integer,integer)'::regprocedure
  ) into v_legacy;

  v_rank_start := position('SELECT min(distance.distance_meters)' in v_nearby);
  v_rank_end := position(') END AS nearest_public_or_service_origin_meters' in v_nearby);
  if v_rank_start = 0 or v_rank_end <= v_rank_start then
    raise exception 'marketplace_public_proximity_rank_subquery_missing';
  end if;
  v_rank := substring(v_nearby from v_rank_start for v_rank_end - v_rank_start);
  if position('pl.is_public' in v_rank) = 0
     or position('pl.exact_address_visibility = ''public''' in v_rank) = 0
     or position('pl.location_type IN (''independent_studio'', ''meeting_point'')' in v_rank) = 0 then
    raise exception 'marketplace_rank_must_use_public_exact_address_locations_only';
  end if;
  if position('provider_service_areas' in v_rank) > 0 then
    raise exception 'private_mobile_origins_must_not_affect_proximity_ranking';
  end if;

  v_region_start := position('p_region_id IS NOT NULL AND (' in v_nearby);
  v_region_end := position('OR (p_latitude IS NOT NULL' in substring(v_nearby from v_region_start));
  if v_region_start = 0 or v_region_end = 0 then
    raise exception 'marketplace_nearby_region_filter_missing';
  end if;
  v_region := substring(v_nearby from v_region_start for v_region_end);
  if position('pl.is_public' in v_region) = 0 then
    raise exception 'marketplace_nearby_region_filter_uses_private_locations';
  end if;

  if position('pl.is_public' in v_legacy) = 0 then
    raise exception 'legacy_marketplace_region_filter_uses_private_locations';
  end if;
end $$;
