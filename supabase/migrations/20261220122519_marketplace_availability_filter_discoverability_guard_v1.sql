CREATE OR REPLACE FUNCTION public.filter_independent_marketplace_available_services(
  p_date date,
  p_service_ids uuid[]
)
RETURNS TABLE(service_id uuid)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
BEGIN
  IF p_date IS NULL THEN
    RAISE EXCEPTION 'availability_date_required';
  END IF;
  IF p_service_ids IS NULL OR cardinality(p_service_ids) > 50 THEN
    RAISE EXCEPTION 'invalid_service_id_list';
  END IF;
  IF p_date > current_date + 366 THEN
    RAISE EXCEPTION 'availability_date_too_far';
  END IF;

  RETURN QUERY
  SELECT DISTINCT s.id
  FROM unnest(p_service_ids) requested(service_id)
  JOIN public.independent_services s ON s.id = requested.service_id
  JOIN public.professional_profiles p
    ON p.id = s.professional_profile_id
   AND p.provider_account_id = s.provider_account_id
   AND p.publication_status = 'published'
   AND p.discoverable = true
  JOIN public.provider_accounts a
    ON a.id = s.provider_account_id
   AND a.provider_type = 'independent'
   AND a.status = 'active'
  WHERE s.active
    AND s.publication_status = 'published'
    AND EXISTS (
      SELECT 1
      FROM private.compute_independent_booking_slots_core(p.id, s.id, p_date, true) slots
    )
  ORDER BY s.id;
END;
$function$;