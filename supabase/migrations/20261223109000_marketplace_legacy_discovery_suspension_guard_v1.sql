-- Enforce global account suspension across legacy public Marketplace discovery RPCs.
-- This migration is forward-only and intentionally preserves existing RPC signatures,
-- return shapes, SECURITY DEFINER status, search_path settings, and execute grants.
-- Apply only after review; this file has NOT been applied to the live database.

CREATE OR REPLACE FUNCTION private.get_independent_professional_booking_options(
  p_professional_profile_id uuid
)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
  WITH eligible AS (
    SELECT pp.id, pp.provider_account_id, pp.timezone
    FROM public.professional_profiles pp
    JOIN public.profiles owner_profile
      ON owner_profile.id = pp.user_id
     AND owner_profile.suspended_at IS NULL
     AND owner_profile.deleted_at IS NULL
    JOIN public.provider_accounts pa
      ON pa.id = pp.provider_account_id
    WHERE pp.id = p_professional_profile_id
      AND pp.discoverable = true
      AND pp.publication_status = 'published'
      AND pa.provider_type = 'independent'
      AND pa.status = 'active'
      AND EXISTS (
        SELECT 1
        FROM public.independent_services s
        WHERE s.professional_profile_id = pp.id
          AND s.provider_account_id = pp.provider_account_id
          AND s.active
          AND s.publication_status = 'published'
      )
  )
  SELECT jsonb_build_object(
    'professional_id', e.id,
    'timezone', e.timezone,
    'services', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'service_id', s.id,
        'name', s.name,
        'duration_minutes', s.duration_minutes,
        'price_minor', s.price_minor,
        'promotional_price_minor', s.promotional_price_minor,
        'currency_code', s.currency_code::text,
        'delivery_modes', s.delivery_modes
      ) ORDER BY s.name, s.id)
      FROM public.independent_services s
      WHERE s.professional_profile_id = e.id
        AND s.provider_account_id = e.provider_account_id
        AND s.active
        AND s.publication_status = 'published'
    ), '[]'::jsonb),
    'studio_locations', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'location_id', pl.id,
        'location_type', pl.location_type,
        'label', pl.label,
        'region', gr.name,
        'public_address', CASE
          WHEN pl.exact_address_visibility = 'public'
           AND pl.is_public
           AND pl.location_type <> 'mobile_base'
          THEN pl.public_address ELSE NULL END
      ) ORDER BY pl.created_at, pl.id)
      FROM public.provider_locations pl
      LEFT JOIN public.geo_regions gr ON gr.id = pl.region_id
      WHERE pl.provider_account_id = e.provider_account_id
        AND pl.active
        AND pl.is_public
        AND pl.location_type IN ('independent_studio', 'meeting_point')
    ), '[]'::jsonb),
    'mobile_service_areas', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'region_id', psa.region_id,
        'area_type', psa.area_type,
        'region', gr.name,
        'radius_km', CASE WHEN psa.area_type = 'radius'
          THEN round(psa.radius_meters::numeric / 1000, 1) ELSE NULL END,
        'travel_fee_minor', psa.travel_fee_minor,
        'currency_code', psa.currency_code::text
      ) ORDER BY psa.created_at, psa.id)
      FROM public.provider_service_areas psa
      LEFT JOIN public.geo_regions gr ON gr.id = psa.region_id
      WHERE psa.provider_account_id = e.provider_account_id
        AND psa.active
    ), '[]'::jsonb),
    'booking_policy', coalesce((
      SELECT jsonb_build_object(
        'advance_booking_days', bp.advance_booking_days,
        'minimum_notice_hours', bp.minimum_notice_hours,
        'cancellation_notice_hours', bp.cancellation_notice_hours,
        'reschedule_notice_hours', bp.reschedule_notice_hours,
        'customer_policy_note', bp.customer_policy_note
      )
      FROM public.professional_booking_policies bp
      WHERE bp.professional_profile_id = e.id
    ), jsonb_build_object(
      'advance_booking_days', 60,
      'minimum_notice_hours', 2,
      'cancellation_notice_hours', 24,
      'reschedule_notice_hours', 24,
      'customer_policy_note', NULL
    ))
  )
  FROM eligible e;
$function$;


CREATE OR REPLACE FUNCTION private.search_independent_marketplace(
  p_query text DEFAULT NULL::text,
  p_category text DEFAULT NULL::text,
  p_region_id uuid DEFAULT NULL::uuid,
  p_min_price_minor bigint DEFAULT NULL::bigint,
  p_max_price_minor bigint DEFAULT NULL::bigint,
  p_limit integer DEFAULT 20,
  p_offset integer DEFAULT 0
)
RETURNS TABLE(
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
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
  WITH RECURSIVE selected_regions AS (
    SELECT gr.id
    FROM public.geo_regions gr
    WHERE p_region_id IS NOT NULL
      AND gr.id = p_region_id
      AND gr.active
    UNION ALL
    SELECT child.id
    FROM public.geo_regions child
    JOIN selected_regions parent ON child.parent_id = parent.id
    WHERE child.active
  ),
  eligible AS (
    SELECT
      s.id AS service_id,
      pp.id AS professional_id,
      s.name AS service_name,
      s.description AS service_description,
      s.category AS service_category,
      s.duration_minutes,
      s.price_minor,
      s.promotional_price_minor,
      s.currency_code::text AS currency_code,
      pp.display_name AS professional_name,
      pp.headline,
      pp.bio,
      pp.years_experience,
      pp.languages,
      pp.specialties,
      pp.timezone,
      s.provider_account_id
    FROM public.independent_services s
    JOIN public.professional_profiles pp
      ON pp.id = s.professional_profile_id
     AND pp.provider_account_id = s.provider_account_id
    JOIN public.profiles owner_profile
      ON owner_profile.id = pp.user_id
     AND owner_profile.suspended_at IS NULL
     AND owner_profile.deleted_at IS NULL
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
      AND (p_min_price_minor IS NULL
        OR coalesce(s.promotional_price_minor, s.price_minor) >= p_min_price_minor)
      AND (p_max_price_minor IS NULL
        OR coalesce(s.promotional_price_minor, s.price_minor) <= p_max_price_minor)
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
      SELECT jsonb_agg(jsonb_build_object(
        'location_type', pl.location_type,
        'label', pl.label,
        'region', gr.name,
        'public_address', CASE
          WHEN pl.exact_address_visibility = 'public'
           AND pl.is_public
           AND pl.location_type <> 'mobile_base'
          THEN pl.public_address ELSE NULL END
      ) ORDER BY pl.created_at)
      FROM public.provider_locations pl
      LEFT JOIN public.geo_regions gr ON gr.id = pl.region_id
      WHERE pl.provider_account_id = e.provider_account_id
        AND pl.active
        AND pl.is_public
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


CREATE OR REPLACE FUNCTION private.get_independent_professional_reputation(
  p_professional_profile_id uuid
)
RETURNS TABLE(
  average_rating numeric,
  review_count bigint,
  rating_distribution jsonb,
  reviews jsonb
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
  WITH eligible AS (
    SELECT
      r.*,
      a.service_name_snapshot,
      row_number() OVER (
        PARTITION BY r.customer_id, r.professional_profile_id
        ORDER BY r.created_at DESC, r.id DESC
      ) AS customer_provider_rank
    FROM public.independent_appointment_reviews r
    JOIN public.independent_appointments a ON a.id = r.appointment_id
    JOIN public.professional_profiles pp ON pp.id = r.professional_profile_id
    JOIN public.profiles owner_profile
      ON owner_profile.id = pp.user_id
     AND owner_profile.suspended_at IS NULL
     AND owner_profile.deleted_at IS NULL
    WHERE r.professional_profile_id = p_professional_profile_id
      AND r.status = 'published'
      AND a.status = 'completed'
      AND pp.publication_status = 'published'
      AND pp.discoverable
  ),
  counted AS (
    SELECT * FROM eligible WHERE customer_provider_rank = 1
  )
  SELECT
    round(avg(rating)::numeric, 2),
    count(*)::bigint,
    coalesce((
      SELECT jsonb_object_agg(stars::text, n)
      FROM (
        SELECT rating AS stars, count(*)::int AS n
        FROM counted
        GROUP BY rating
      ) distribution
    ), '{}'::jsonb),
    coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'rating', x.rating,
        'comment', x.comment,
        'service_name', x.service_name_snapshot,
        'created_at', x.created_at,
        'verified', true
      ) ORDER BY x.created_at DESC)
      FROM (
        SELECT *
        FROM counted
        ORDER BY created_at DESC
        LIMIT 20
      ) x
    ), '[]'::jsonb)
  FROM counted;
$function$;


-- Structural postconditions: fail if any replacement omitted either owner-state predicate.
DO $verification$
DECLARE
  v_name text;
  v_definition text;
BEGIN
  FOREACH v_name IN ARRAY ARRAY[
    'get_independent_professional_booking_options',
    'search_independent_marketplace',
    'get_independent_professional_reputation'
  ]
  LOOP
    SELECT pg_get_functiondef(p.oid)
      INTO v_definition
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'private'
      AND p.proname = v_name;

    IF v_definition IS NULL
       OR position('suspended_at' IN v_definition) = 0
       OR position('deleted_at' IN v_definition) = 0
       OR position('owner_profile' IN v_definition) = 0 THEN
      RAISE EXCEPTION 'Marketplace suspension guard verification failed for %', v_name;
    END IF;
  END LOOP;
END;
$verification$;
