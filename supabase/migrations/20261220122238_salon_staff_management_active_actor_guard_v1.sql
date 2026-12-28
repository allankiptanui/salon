-- Sequence 52: independently validate the active actor inside the salon staff writer.
CREATE OR REPLACE FUNCTION public.manage_staff_for_salon(
  p_actor uuid,
  p_salon uuid,
  p_staff uuid,
  p_active boolean,
  p_services uuid[],
  p_hours jsonb
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  h jsonb;
  wd integer;
  st time;
  en time;
  seen integer[] := '{}';
  v_branch uuid;
  v_actor_role text;
  v_active_actor uuid;
BEGIN
  SELECT p.id INTO v_active_actor
  FROM public.profiles p
  WHERE p.id = p_actor
    AND p.suspended_at IS NULL
    AND p.deleted_at IS NULL
  FOR SHARE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'forbidden';
  END IF;

  SELECT m.role INTO v_actor_role
  FROM public.salon_memberships m
  WHERE m.user_id = p_actor
    AND m.salon_id = p_salon
    AND m.active;

  IF coalesce(v_actor_role, '') NOT IN ('owner', 'admin', 'manager') THEN
    RAISE EXCEPTION 'forbidden';
  END IF;

  SELECT sp.branch_id INTO v_branch
  FROM public.staff_profiles sp
  WHERE sp.salon_id = p_salon
    AND sp.user_id = p_staff
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'not_found';
  END IF;

  IF v_actor_role = 'manager' AND NOT EXISTS (
    SELECT 1
    FROM public.salon_branch_assignments ba
    WHERE ba.salon_id = p_salon
      AND ba.user_id = p_actor
      AND ba.branch_id = v_branch
      AND ba.active
  ) THEN
    RAISE EXCEPTION 'forbidden';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM unnest(coalesce(p_services, '{}'::uuid[])) s
    WHERE NOT EXISTS (
      SELECT 1
      FROM public.salon_services x
      WHERE x.id = s
        AND x.salon_id = p_salon
        AND x.deleted_at IS NULL
        AND (x.branch_id IS NULL OR x.branch_id = v_branch)
    )
  ) THEN
    RAISE EXCEPTION 'unknown_service';
  END IF;

  FOR h IN SELECT * FROM jsonb_array_elements(coalesce(p_hours, '[]'::jsonb)) LOOP
    wd := (h->>'weekday')::integer;
    st := (h->>'start')::time;
    en := (h->>'end')::time;
    IF wd < 0 OR wd > 6 OR en <= st OR wd = ANY(seen) THEN
      RAISE EXCEPTION 'invalid_hours';
    END IF;
    seen := seen || wd;
  END LOOP;

  UPDATE public.staff_profiles
  SET active = p_active
  WHERE salon_id = p_salon AND user_id = p_staff;

  DELETE FROM public.staff_services
  WHERE salon_id = p_salon AND staff_id = p_staff;

  INSERT INTO public.staff_services(salon_id, staff_id, service_id)
  SELECT p_salon, p_staff, s
  FROM unnest(coalesce(p_services, '{}'::uuid[])) s;

  DELETE FROM public.staff_hours
  WHERE salon_id = p_salon AND staff_id = p_staff;

  INSERT INTO public.staff_hours(salon_id, branch_id, staff_id, weekday, start_time, end_time)
  SELECT p_salon, v_branch, p_staff,
    (e->>'weekday')::integer, (e->>'start')::time, (e->>'end')::time
  FROM jsonb_array_elements(coalesce(p_hours, '[]'::jsonb)) e;

  INSERT INTO public.audit_logs(actor_id, salon_id, action, entity, entity_id, meta)
  VALUES (
    p_actor, p_salon, 'staff.update', 'staff', p_staff::text,
    jsonb_build_object(
      'active', p_active,
      'services', coalesce(array_length(p_services, 1), 0),
      'hours', coalesce(jsonb_array_length(p_hours), 0),
      'branch_id', v_branch
    )
  );
END;
$function$;
