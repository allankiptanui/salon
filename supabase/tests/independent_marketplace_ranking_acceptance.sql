-- Rollback-safe acceptance checks for public-only marketplace location signals.
BEGIN;

DO $$
DECLARE
  v_nearby text;
  v_legacy text;
  v_rank text;
  v_rank_start integer;
  v_rank_end integer;
  v_region text;
  v_region_start integer;
  v_region_end integer;
  v_nearby_lower text;
  v_legacy_lower text;
BEGIN
  SELECT pg_get_functiondef(
    'private.search_independent_marketplace_nearby(text,text,uuid,double precision,double precision,integer,bigint,bigint,integer,integer)'::regprocedure
  ) INTO v_nearby;
  SELECT pg_get_functiondef(
    'private.search_independent_marketplace(text,text,uuid,bigint,bigint,integer,integer)'::regprocedure
  ) INTO v_legacy;

  v_nearby_lower := lower(v_nearby);
  v_legacy_lower := lower(v_legacy);

  IF position('text_relevance desc' IN v_nearby_lower) = 0 THEN
    RAISE EXCEPTION 'marketplace_text_relevance_order_missing';
  END IF;
  IF position('nearest_public_or_service_origin_meters asc nulls last' IN v_nearby_lower) = 0 THEN
    RAISE EXCEPTION 'marketplace_proximity_order_missing';
  END IF;

  v_rank_start := position('select min(distance.distance_meters)' IN v_nearby_lower);
  v_rank_end := position(') end as nearest_public_or_service_origin_meters' IN v_nearby_lower);
  IF v_rank_start = 0 OR v_rank_end <= v_rank_start THEN
    RAISE EXCEPTION 'marketplace_public_proximity_rank_subquery_missing';
  END IF;
  v_rank := substring(v_nearby_lower FROM v_rank_start FOR v_rank_end - v_rank_start);

  IF position('pl.is_public' IN v_rank) = 0
     OR position('pl.exact_address_visibility = ''public''' IN v_rank) = 0
     OR position('pl.location_type in (''independent_studio'', ''meeting_point'')' IN v_rank) = 0 THEN
    RAISE EXCEPTION 'marketplace_rank_must_use_public_exact_address_locations_only';
  END IF;
  IF position('provider_service_areas' IN v_rank) > 0 THEN
    RAISE EXCEPTION 'private_mobile_origins_must_not_affect_proximity_ranking';
  END IF;

  v_region_start := position('p_region_id is not null and (' IN v_nearby_lower);
  IF v_region_start = 0 THEN
    RAISE EXCEPTION 'marketplace_nearby_region_filter_missing';
  END IF;
  v_region_end := position('or (p_latitude is not null' IN substring(v_nearby_lower FROM v_region_start));
  IF v_region_end = 0 THEN
    RAISE EXCEPTION 'marketplace_nearby_region_filter_end_missing';
  END IF;
  v_region := substring(v_nearby_lower FROM v_region_start FOR v_region_end);
  IF position('pl.is_public' IN v_region) = 0
     OR position('pl.location_type in (''independent_studio'', ''meeting_point'')' IN v_region) = 0 THEN
    RAISE EXCEPTION 'marketplace_nearby_region_filter_uses_private_locations';
  END IF;

  IF position('and pl.is_public' IN v_legacy_lower) = 0
     OR position('pl.location_type in (''independent_studio'', ''meeting_point'')' IN v_legacy_lower) = 0 THEN
    RAISE EXCEPTION 'legacy_marketplace_region_filter_uses_private_locations';
  END IF;

  IF position('psa.area_type = ''region''' IN v_nearby_lower) = 0
     OR position('psa.area_type = ''radius''' IN v_nearby_lower) = 0 THEN
    RAISE EXCEPTION 'published_mobile_service_area_eligibility_changed';
  END IF;
END $$;

ROLLBACK;
