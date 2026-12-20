CREATE OR REPLACE FUNCTION private.guard_approved_portfolio_content_immutable()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path TO ''
AS $function$
BEGIN
  IF OLD.moderation_status = 'approved'
     AND current_user NOT IN ('service_role', 'postgres', 'supabase_admin')
     AND NOT coalesce(private.is_platform_admin(), false)
     AND (
       NEW.title IS DISTINCT FROM OLD.title
       OR NEW.description IS DISTINCT FROM OLD.description
       OR NEW.media_path IS DISTINCT FROM OLD.media_path
       OR NEW.media_kind IS DISTINCT FROM OLD.media_kind
     ) THEN
    RAISE EXCEPTION 'approved_portfolio_content_immutable_create_new_item_for_review';
  END IF;
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION private.guard_approved_portfolio_content_immutable() FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION private.guard_approved_portfolio_content_immutable() TO authenticated;

CREATE TRIGGER professional_portfolio_approved_content_immutable
BEFORE UPDATE OF title, description, media_path, media_kind
ON public.professional_portfolio_items
FOR EACH ROW
EXECUTE FUNCTION private.guard_approved_portfolio_content_immutable();
