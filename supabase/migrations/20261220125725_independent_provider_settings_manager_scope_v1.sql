CREATE OR REPLACE FUNCTION private.can_manage_independent_provider_settings(p_provider_account_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
  SELECT coalesce(
    private.provider_account_can_manage_professionals(p_provider_account_id),
    false
  );
$function$;
