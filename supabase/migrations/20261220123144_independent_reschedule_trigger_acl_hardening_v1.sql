CREATE OR REPLACE FUNCTION private.release_pending_independent_reschedules()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
BEGIN
  IF NEW.status IS DISTINCT FROM OLD.status AND NEW.status <> 'confirmed' THEN
    UPDATE public.independent_appointment_slot_holds h
    SET status = 'cancelled', updated_at = now()
    FROM public.independent_booking_reschedule_requests r
    WHERE r.independent_appointment_id = NEW.id
      AND r.status = 'pending'
      AND h.id = r.slot_hold_id
      AND h.status = 'held';

    UPDATE public.independent_booking_reschedule_requests
    SET status = 'cancelled', updated_at = now()
    WHERE independent_appointment_id = NEW.id
      AND status = 'pending';
  END IF;
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION private.release_pending_independent_reschedules() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.release_pending_independent_reschedules() TO service_role;
