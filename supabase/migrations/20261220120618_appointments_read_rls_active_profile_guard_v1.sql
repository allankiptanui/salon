CREATE OR REPLACE FUNCTION public.can_read_salon_branch(p_salon_id uuid, p_branch_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles profile_record
    JOIN public.salon_memberships membership_record
      ON membership_record.user_id = profile_record.id
    JOIN public.salon_branch_assignments assignment_record
      ON assignment_record.salon_id = membership_record.salon_id
     AND assignment_record.user_id = membership_record.user_id
     AND assignment_record.active
    WHERE profile_record.id = (SELECT auth.uid())
      AND profile_record.suspended_at IS NULL
      AND profile_record.deleted_at IS NULL
      AND membership_record.salon_id = p_salon_id
      AND membership_record.active
      AND membership_record.role IN ('manager', 'receptionist')
      AND assignment_record.branch_id = p_branch_id
  );
$function$;

REVOKE ALL ON FUNCTION public.can_read_salon_branch(uuid, uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.can_read_salon_branch(uuid, uuid) TO authenticated, service_role;

DROP POLICY IF EXISTS "read appointments in authorized salon scope" ON public.appointments;

CREATE POLICY "read appointments in authorized salon scope"
ON public.appointments
FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.profiles active_profile
    WHERE active_profile.id = (SELECT auth.uid())
      AND active_profile.suspended_at IS NULL
      AND active_profile.deleted_at IS NULL
  )
  AND (
    (
      customer_id = (SELECT auth.uid())
      AND EXISTS (
        SELECT 1
        FROM public.salon_customers c
        WHERE c.salon_id = appointments.salon_id
          AND c.customer_id = (SELECT auth.uid())
          AND c.active
      )
    )
    OR (
      staff_id = (SELECT auth.uid())
      AND EXISTS (
        SELECT 1
        FROM public.salon_memberships m
        WHERE m.salon_id = appointments.salon_id
          AND m.user_id = (SELECT auth.uid())
          AND m.active
          AND m.role = 'staff'
      )
    )
    OR EXISTS (
      SELECT 1
      FROM public.salon_memberships m
      WHERE m.salon_id = appointments.salon_id
        AND m.user_id = (SELECT auth.uid())
        AND m.active
        AND m.role IN ('owner', 'admin')
    )
    OR public.can_read_salon_branch(salon_id, branch_id)
  )
);
