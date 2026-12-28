-- Sequence 56: public marketplace location filtering and ranking must use only public location signals.
CREATE OR REPLACE FUNCTION private.search_independent_marketplace(
  p_query text DEFAULT NULL,
  p_category text DEFAULT NULL,
  p_region_id uuid DEFAULT NULL,
  p_min_price_minor bigint DEFAULT NULL,
  p_max_price_minor bigint DEFAULT NULL,
  p_limit integer DEFAULT 20,
  p_offset integer DEFAULT 0
)
RETURNS TABLE(
  service_id uuid, professional_id uuid, service_name text, service_description text,
  service_category text, duration_minutes smallint, price_minor bigint,
  promotional_price_minor bigint, currency_code text, professional_name text,
  headline text, bio text, years_experience smallint, languages text[],
  specialties text[], timezone text, location_options jsonb, mobile_service_areas jsonb
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
  WITH RECURSIVE selected_regions AS (
    SELECT gr.id
    FROM public.geo_regions gr
    WHERE p_region_id IS NOT NULL AND gr.id = p_region_id AND gr.active
    UNION ALL
    SELECT child.id
    FROM public.geo_regions child
    JOIN selected_regions parent ON child.parent_id = parent.id
    WHERE child.active
  ),
  eligible AS (
    SELECT
      s.id AS service_id, pp.id AS professional_id,
      s.name AS service_name, s.description AS service_description,
      s.category AS service_category, s.duration_minutes,
      s.price_minor, s.promotional_price_minor,
      s.currency_code::text AS currency_code,
      pp.display_name AS professional_name, pp.headline, pp.bio,
      pp.years_experience, pp.languages, pp.specialties, pp.timezone,
      s.provider_account_id
    FROM public.independent_services s
    JOIN public.professional_profiles pp
      ON pp.id = s.professional_profile_id
     AND pp.provider_account_id = s.provider_account_id
    JOIN public.provider_accounts pa ON pa.id = s.provider_account_id
    WHERE pa.provider_type = 'independent'
      AND pa.status = 'active'
      AND pp.discoverable = true
      AND pp.publication_status = 'published'
      AND s.active = true
      AND s.publication_status = 'published'
      AND (p_query IS NULL OR btrim(p_query) = ''
        OR pp.display_name ILIKE '%' || btrim(p_query) || '%'
        OR coalesce(pp.headline, '') ILIKE '%' || btrim(p_query) || '%'
        OR coalesce(pp.bio, '') ILIKE '%' || btrim(p_query) || '%'
        OR s.name ILIKE '%' || btrim(p_query) || '%'
        OR s.category ILIKE '%' || btrim(p_query) || '%')
      AND (p_category IS NULL OR btrim(p_category) = ''
        OR lower(s.category) = lower(btrim(p_category)))
      AND (p_min_price_minor IS NULL OR coalesce(s.promotional_price_minor, s.price_minor) >= p_min_price_minor)
      AND (p_max_price_minor IS NULL OR coalesce(s.promotional_price_minor, s.price_minor) <= p_max_price_minor)
      AND (
        p_region_id IS NULL
        OR EXISTS (
          SELECT 1
          FROM public.provider_locations pl
          WHERE pl.provider_account_id = s.provider_account_id
            AND pl.active
            AND pl.is_public
            AND pl.location_type IN ('independent_studio', 'meeting_point')
            AND pl.region_id IN (SELECT id FROM selected_regions)
        )
        OR EXISTS (
          SELECT 1
          FROM public.provider_service_areas psa
          WHERE psa.provider_account_id = s.provider_account_id
            AND psa.active
            AND psa.area_type = 'region'
            AND psa.region_id IN (SELECT id FROM selected_regions)
        )
      )
  )
  SELECT
    e.service_id, e.professional_id, e.service_name, e.service_description,
    e.service_category, e.duration_minutes, e.price_minor,
    e.promotional_price_minor, e.currency_code, e.professional_name,
    e.headline, e.bio, e.years_experience, e.languages, e.specialties, e.timezone,
    coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'location_type', pl.location_type,
        'label', pl.label,
        'region', gr.name,
        'public_address',
          CASE WHEN pl.exact_address_visibility = 'public'
                 AND pl.is_public
                 AND pl.location_type <> 'mobile_base'
               THEN pl.public_address ELSE NULL END
      ) ORDER BY pl.created_at)
      FROM public.provider_locations pl
      LEFT JOIN public.geo_regions gr ON gr.id = pl.region_id
      WHERE pl.provider_account_id = e.provider_account_id
        AND pl.active AND pl.is_public
        AND pl.location_type IN ('independent_studio', 'meeting_point')
    ), '[]'::jsonb) AS location_options,
    coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'area_type', psa.area_type,
        'region', gr.name,
        'radius_km', CASE WHEN psa.area_type = 'radius'
          THEN round(psa.radius_meters::numeric / 1000, 1) ELSE NULL END,
        'travel_fee_minor', psa.travel_fee_minor,
        'currency_code', psa.currency_code
      ) ORDER BY psa.created_at)
      FROM public.provider_service_areas psa
      LEFT JOIN public.geo_regions gr ON gr.id = psa.region_id
      WHERE psa.provider_account_id = e.provider_account_id
        AND psa.active
    ), '[]'::jsonb) AS mobile_service_areas
  FROM eligible e
  ORDER BY e.professional_name, e.service_name, e.service_id
  LIMIT least(greatest(coalesce(p_limit, 20), 1), 50)
  OFFSET greatest(coalesce(p_offset, 0), 0);
$function$;

CREATE OR REPLACE FUNCTION private.search_independent_marketplace_nearby(
  p_query text DEFAULT NULL,
  p_category text DEFAULT NULL,
  p_region_id uuid DEFAULT NULL,
  p_latitude double precision DEFAULT NULL,
  p_longitude double precision DEFAULT NULL,
  p_radius_meters integer DEFAULT 25000,
  p_min_price_minor bigint DEFAULT NULL,
  p_max_price_minor bigint DEFAULT NULL,
  p_limit integer DEFAULT 20,
  p_offset integer DEFAULT 0
)
RETURNS TABLE(
  service_id uuid, professional_id uuid, service_name text, service_description text,
  service_category text, duration_minutes smallint, price_minor bigint,
  promotional_price_minor bigint, currency_code text, professional_name text,
  headline text, bio text, years_experience smallint, languages text[],
  specialties text[], timezone text, location_options jsonb, mobile_service_areas jsonb
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_query text := nullif(lower(btrim(p_query)), '');
BEGIN
  IF (p_latitude IS NULL) <> (p_longitude IS NULL) THEN
    RAISE EXCEPTION 'latitude_and_longitude_must_be_provided_together';
  END IF;
  IF p_latitude IS NOT NULL AND (p_latitude < -90 OR p_latitude > 90
     OR p_longitude < -180 OR p_longitude > 180) THEN
    RAISE EXCEPTION 'coordinates_out_of_range';
  END IF;
  IF p_radius_meters IS NULL OR p_radius_meters < 1000 OR p_radius_meters > 100000 THEN
    RAISE EXCEPTION 'search_radius_must_be_between_1_and_100_km';
  END IF;
  IF p_min_price_minor IS NOT NULL AND p_min_price_minor < 0 THEN
    RAISE EXCEPTION 'minimum_price_cannot_be_negative';
  END IF;
  IF p_max_price_minor IS NOT NULL AND p_max_price_minor < 0 THEN
    RAISE EXCEPTION 'maximum_price_cannot_be_negative';
  END IF;
  IF p_min_price_minor IS NOT NULL AND p_max_price_minor IS NOT NULL
     AND p_min_price_minor > p_max_price_minor THEN
    RAISE EXCEPTION 'minimum_price_exceeds_maximum_price';
  END IF;

  RETURN QUERY
  WITH RECURSIVE selected_regions AS (
    SELECT gr.id
    FROM public.geo_regions gr
    WHERE p_region_id IS NOT NULL AND gr.id = p_region_id AND gr.active
    UNION ALL
    SELECT child.id
    FROM public.geo_regions child
    JOIN selected_regions parent ON child.parent_id = parent.id
    WHERE child.active
  ),
  eligible AS (
    SELECT
      s.id AS service_id, pp.id AS professional_id,
      s.name AS service_name, s.description AS service_description,
      s.category AS service_category, s.duration_minutes,
      s.price_minor, s.promotional_price_minor,
      s.currency_code::text AS currency_code,
      pp.display_name AS professional_name, pp.headline, pp.bio,
      pp.years_experience, pp.languages, pp.specialties, pp.timezone,
      s.provider_account_id
    FROM public.independent_services s
    JOIN public.professional_profiles pp
      ON pp.id = s.professional_profile_id
     AND pp.provider_account_id = s.provider_account_id
    JOIN public.provider_accounts pa ON pa.id = s.provider_account_id
    WHERE pa.provider_type = 'independent' AND pa.status = 'active'
      AND pp.discoverable = true AND pp.publication_status = 'published'
      AND s.active = true AND s.publication_status = 'published'
      AND (v_query IS NULL
        OR pp.display_name ILIKE '%' || v_query || '%'
        OR coalesce(pp.headline, '') ILIKE '%' || v_query || '%'
        OR coalesce(pp.bio, '') ILIKE '%' || v_query || '%'
        OR s.name ILIKE '%' || v_query || '%'
        OR s.category ILIKE '%' || v_query || '%')
      AND (p_category IS NULL OR btrim(p_category) = ''
        OR lower(s.category) = lower(btrim(p_category)))
      AND (p_min_price_minor IS NULL
        OR coalesce(s.promotional_price_minor, s.price_minor) >= p_min_price_minor)
      AND (p_max_price_minor IS NULL
        OR coalesce(s.promotional_price_minor, s.price_minor) <= p_max_price_minor)
      AND (
        (p_region_id IS NULL AND p_latitude IS NULL)
        OR (p_region_id IS NOT NULL AND (
          EXISTS (
            SELECT 1 FROM public.provider_locations pl
            WHERE pl.provider_account_id = s.provider_account_id
              AND pl.active AND pl.is_public
              AND pl.location_type IN ('independent_studio', 'meeting_point')
              AND pl.region_id IN (SELECT id FROM selected_regions)
          )
          OR EXISTS (
            SELECT 1 FROM public.provider_service_areas psa
            WHERE psa.provider_account_id = s.provider_account_id
              AND psa.active AND psa.area_type = 'region'
              AND psa.region_id IN (SELECT id FROM selected_regions)
          )
        ))
        OR (p_latitude IS NOT NULL AND (
          EXISTS (
            SELECT 1 FROM public.provider_locations pl
            WHERE pl.provider_account_id = s.provider_account_id
              AND pl.active AND pl.is_public AND pl.exact_address_visibility = 'public'
              AND pl.location_type IN ('independent_studio', 'meeting_point')
              AND pl.geog IS NOT NULL
              AND extensions.st_dwithin(
                pl.geog,
                extensions.st_setsrid(extensions.st_makepoint(p_longitude, p_latitude), 4326)::extensions.geography,
                p_radius_meters
              )
          )
          OR EXISTS (
            SELECT 1
            FROM public.provider_service_areas psa
            JOIN public.provider_locations origin
              ON origin.id = psa.origin_location_id
             AND origin.provider_account_id = psa.provider_account_id
             AND origin.active AND origin.geog IS NOT NULL
            WHERE psa.provider_account_id = s.provider_account_id
              AND psa.active AND psa.area_type = 'radius'
              AND extensions.st_dwithin(
                origin.geog,
                extensions.st_setsrid(extensions.st_makepoint(p_longitude, p_latitude), 4326)::extensions.geography,
                psa.radius_meters
              )
          )
        ))
      )
  ),
  ranked AS (
    SELECT e.*,
      CASE
        WHEN v_query IS NULL THEN 0
        WHEN lower(e.service_name) = v_query THEN 100
        WHEN lower(e.professional_name) = v_query THEN 95
        WHEN lower(e.service_name) LIKE v_query || '%' THEN 85
        WHEN lower(e.professional_name) LIKE v_query || '%' THEN 80
        WHEN lower(coalesce(e.service_category, '')) = v_query THEN 75
        WHEN lower(e.service_name) LIKE '%' || v_query || '%' THEN 70
        WHEN lower(e.professional_name) LIKE '%' || v_query || '%' THEN 65
        WHEN lower(coalesce(e.headline, '')) LIKE '%' || v_query || '%' THEN 45
        WHEN lower(coalesce(e.service_category, '')) LIKE '%' || v_query || '%' THEN 40
        WHEN lower(coalesce(e.bio, '')) LIKE '%' || v_query || '%' THEN 20
        ELSE 0
      END AS text_relevance,
      CASE WHEN p_latitude IS NULL THEN NULL::double precision ELSE (
        SELECT min(distance.distance_meters)
        FROM (
          SELECT extensions.st_distance(
            pl.geog,
            extensions.st_setsrid(extensions.st_makepoint(p_longitude, p_latitude), 4326)::extensions.geography
          ) AS distance_meters
          FROM public.provider_locations pl
          WHERE pl.provider_account_id = e.provider_account_id
            AND pl.active
            AND pl.is_public
            AND pl.exact_address_visibility = 'public'
            AND pl.location_type IN ('independent_studio', 'meeting_point')
            AND pl.geog IS NOT NULL
        ) distance
      ) END AS nearest_public_or_service_origin_meters
    FROM eligible e
  )
  SELECT
    r.service_id, r.professional_id, r.service_name, r.service_description,
    r.service_category, r.duration_minutes, r.price_minor,
    r.promotional_price_minor, r.currency_code, r.professional_name,
    r.headline, r.bio, r.years_experience, r.languages, r.specialties, r.timezone,
    coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'location_type', pl.location_type, 'label', pl.label, 'region', gr.name,
        'public_address', CASE WHEN pl.exact_address_visibility = 'public'
          AND pl.is_public AND pl.location_type <> 'mobile_base'
          THEN pl.public_address ELSE NULL END
      ) ORDER BY pl.created_at)
      FROM public.provider_locations pl
      LEFT JOIN public.geo_regions gr ON gr.id = pl.region_id
      WHERE pl.provider_account_id = r.provider_account_id
        AND pl.active AND pl.is_public
        AND pl.location_type IN ('independent_studio', 'meeting_point')
    ), '[]'::jsonb),
    coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'area_type', psa.area_type, 'region', gr.name,
        'radius_km', CASE WHEN psa.area_type = 'radius'
          THEN round(psa.radius_meters::numeric / 1000, 1) ELSE NULL END,
        'travel_fee_minor', psa.travel_fee_minor, 'currency_code', psa.currency_code
      ) ORDER BY psa.created_at)
      FROM public.provider_service_areas psa
      LEFT JOIN public.geo_regions gr ON gr.id = psa.region_id
      WHERE psa.provider_account_id = r.provider_account_id AND psa.active
    ), '[]'::jsonb)
  FROM ranked r
  ORDER BY
    r.text_relevance DESC,
    r.nearest_public_or_service_origin_meters ASC NULLS LAST,
    r.years_experience DESC NULLS LAST,
    r.service_id
  LIMIT least(greatest(coalesce(p_limit, 20), 1), 50)
  OFFSET greatest(coalesce(p_offset, 0), 0);
END;
$function$;
