CREATE OR REPLACE FUNCTION private.guard_independent_payment_refund()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'auth', 'private'
AS $function$
DECLARE
  v_payment public.independent_appointment_payments%rowtype;
  v_reserved bigint;
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT *
      INTO v_payment
      FROM public.independent_appointment_payments
     WHERE id = NEW.payment_id
     FOR UPDATE;

    IF NOT FOUND
       OR v_payment.status NOT IN ('succeeded', 'reversed')
       OR v_payment.appointment_id <> NEW.appointment_id
       OR v_payment.provider_account_id <> NEW.provider_account_id
       OR v_payment.customer_id <> NEW.customer_id
       OR v_payment.currency_code::text <> NEW.currency_code::text THEN
      RAISE EXCEPTION 'refund_payment_scope_invalid';
    END IF;

    SELECT coalesce(sum(amount_minor), 0)
      INTO v_reserved
      FROM public.independent_appointment_refunds
     WHERE payment_id = NEW.payment_id
       AND status IN ('requested', 'processing', 'succeeded');

    IF NEW.amount_minor > v_payment.amount_minor - v_reserved THEN
      RAISE EXCEPTION 'refund_exceeds_remaining_captured_amount';
    END IF;

    IF auth.uid() IS NOT NULL AND NEW.requested_by IS DISTINCT FROM auth.uid() THEN
      RAISE EXCEPTION 'refund_actor_mismatch';
    END IF;
  ELSE
    SELECT *
      INTO v_payment
      FROM public.independent_appointment_payments
     WHERE id = NEW.payment_id
     FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'refund_payment_not_found';
    END IF;

    IF NEW.payment_id IS DISTINCT FROM OLD.payment_id
       OR NEW.appointment_id IS DISTINCT FROM OLD.appointment_id
       OR NEW.provider_account_id IS DISTINCT FROM OLD.provider_account_id
       OR NEW.customer_id IS DISTINCT FROM OLD.customer_id
       OR NEW.amount_minor IS DISTINCT FROM OLD.amount_minor
       OR NEW.currency_code IS DISTINCT FROM OLD.currency_code
       OR NEW.requested_by IS DISTINCT FROM OLD.requested_by THEN
      RAISE EXCEPTION 'refund_snapshot_immutable';
    END IF;

    IF NEW.status IS DISTINCT FROM OLD.status AND NOT (
      (OLD.status = 'requested' AND NEW.status IN ('processing', 'cancelled'))
      OR (OLD.status = 'processing' AND NEW.status IN ('succeeded', 'failed'))
    ) THEN
      RAISE EXCEPTION 'invalid_refund_status_transition';
    END IF;

    IF NEW.status IN ('succeeded', 'failed', 'cancelled')
       AND OLD.status IS DISTINCT FROM NEW.status THEN
      NEW.processed_at := coalesce(NEW.processed_at, now());
    END IF;

    NEW.updated_at := now();
  END IF;

  RETURN NEW;
END;
$function$;