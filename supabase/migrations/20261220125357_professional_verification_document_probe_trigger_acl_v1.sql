CREATE OR REPLACE FUNCTION public.guard_professional_verification_workflow()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_is_admin boolean := coalesce(private.is_platform_admin(), false);
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NOT v_is_admin AND (
      NEW.status <> 'not_submitted'
      OR NEW.reviewed_by IS NOT NULL
      OR NEW.reviewed_at IS NOT NULL
      OR NEW.reviewer_note IS NOT NULL
      OR NEW.expires_at IS NOT NULL
    ) THEN
      RAISE EXCEPTION 'Verification records must begin as not submitted';
    END IF;
  ELSIF NOT v_is_admin THEN
    IF NEW.status IS DISTINCT FROM OLD.status THEN
      IF NOT (
        (OLD.status = 'not_submitted' AND NEW.status = 'submitted')
        OR (OLD.status = 'rejected' AND NEW.status = 'submitted')
      ) THEN
        RAISE EXCEPTION 'Only platform administrators can change verification review status';
      END IF;
      IF NOT private.professional_verification_has_documents(NEW.id) THEN
        RAISE EXCEPTION 'At least one verification document is required before submission';
      END IF;
      NEW.submitted_at := now();
    END IF;
    IF NEW.reviewed_by IS DISTINCT FROM OLD.reviewed_by
       OR NEW.reviewed_at IS DISTINCT FROM OLD.reviewed_at
       OR NEW.reviewer_note IS DISTINCT FROM OLD.reviewer_note
       OR NEW.expires_at IS DISTINCT FROM OLD.expires_at THEN
      RAISE EXCEPTION 'Verification review metadata is controlled by platform administrators';
    END IF;
  ELSIF NEW.status IS DISTINCT FROM OLD.status THEN
    IF NOT (
      (OLD.status = 'submitted' AND NEW.status = 'under_review')
      OR (OLD.status = 'under_review' AND NEW.status IN ('verified', 'rejected'))
      OR (OLD.status = 'verified' AND NEW.status = 'expired')
    ) THEN
      RAISE EXCEPTION 'Invalid verification review transition';
    END IF;
    NEW.reviewed_by := auth.uid();
    NEW.reviewed_at := now();
    IF NEW.status = 'rejected' AND nullif(btrim(NEW.reviewer_note), '') IS NULL THEN
      RAISE EXCEPTION 'A reviewer note is required when rejecting verification';
    END IF;
    IF NEW.status = 'verified' AND NEW.expires_at IS NOT NULL AND NEW.expires_at <= now() THEN
      RAISE EXCEPTION 'Verification expiry must be in the future';
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION private.professional_verification_has_documents(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION private.professional_verification_has_documents(uuid) FROM anon;
REVOKE ALL ON FUNCTION private.professional_verification_has_documents(uuid) FROM authenticated;
REVOKE ALL ON FUNCTION private.professional_verification_has_documents(uuid) FROM service_role;

REVOKE ALL ON FUNCTION public.guard_professional_verification_workflow() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.guard_professional_verification_workflow() FROM anon;
REVOKE ALL ON FUNCTION public.guard_professional_verification_workflow() FROM authenticated;
REVOKE ALL ON FUNCTION public.guard_professional_verification_workflow() FROM service_role;
