-- Sequence 51: close suspended/deleted profile bypasses in independent-provider RLS and Storage writes.
-- This is a forward-only policy hardening migration; it preserves existing role/tenant/consent predicates.

CREATE OR REPLACE FUNCTION private.is_active_profile()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = (SELECT auth.uid())
      AND p.suspended_at IS NULL
      AND p.deleted_at IS NULL
  );
$function$;

REVOKE ALL ON FUNCTION private.is_active_profile() FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION private.is_active_profile() TO authenticated;

CREATE OR REPLACE FUNCTION private.provider_account_can_manage_professionals(
  p_provider_account_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.provider_account_memberships m
    JOIN public.provider_accounts a
      ON a.id = m.provider_account_id
    JOIN public.profiles p
      ON p.id = m.user_id
    WHERE m.provider_account_id = p_provider_account_id
      AND m.user_id = (SELECT auth.uid())
      AND m.active
      AND m.role IN ('owner', 'admin', 'manager')
      AND a.provider_type = 'independent'
      AND p.suspended_at IS NULL
      AND p.deleted_at IS NULL
  );
$function$;

-- Independent service catalogue: manager and self-professional paths both require an active profile.
ALTER POLICY independent_services_manager_or_owner_delete ON public.independent_services
USING (
  private.provider_account_can_manage_professionals(provider_account_id)
  OR (
    private.is_active_profile()
    AND EXISTS (
      SELECT 1 FROM public.professional_profiles p
      WHERE p.id = independent_services.professional_profile_id
        AND p.provider_account_id = independent_services.provider_account_id
        AND p.user_id = (SELECT auth.uid())
    )
  )
);

ALTER POLICY independent_services_owner_update ON public.independent_services
USING (
  private.provider_account_can_manage_professionals(provider_account_id)
  OR (
    private.is_active_profile()
    AND EXISTS (
      SELECT 1 FROM public.professional_profiles p
      WHERE p.id = independent_services.professional_profile_id
        AND p.provider_account_id = independent_services.provider_account_id
        AND p.user_id = (SELECT auth.uid())
    )
  )
)
WITH CHECK (
  private.provider_account_can_manage_professionals(provider_account_id)
  OR (
    private.is_active_profile()
    AND EXISTS (
      SELECT 1 FROM public.professional_profiles p
      WHERE p.id = independent_services.professional_profile_id
        AND p.provider_account_id = independent_services.provider_account_id
        AND p.user_id = (SELECT auth.uid())
    )
  )
);

ALTER POLICY independent_services_owner_write ON public.independent_services
WITH CHECK (
  private.provider_account_can_manage_professionals(provider_account_id)
  OR (
    private.is_active_profile()
    AND EXISTS (
      SELECT 1 FROM public.professional_profiles p
      WHERE p.id = independent_services.professional_profile_id
        AND p.provider_account_id = independent_services.provider_account_id
        AND p.user_id = (SELECT auth.uid())
    )
  )
);

-- Availability rules.
ALTER POLICY professional_availability_rules_owner_delete ON public.professional_availability_rules
USING (
  private.provider_account_can_manage_professionals(provider_account_id)
  OR (
    private.is_active_profile()
    AND EXISTS (
      SELECT 1 FROM public.professional_profiles p
      WHERE p.id = professional_availability_rules.professional_profile_id
        AND p.provider_account_id = professional_availability_rules.provider_account_id
        AND p.user_id = (SELECT auth.uid())
    )
  )
);

ALTER POLICY professional_availability_rules_owner_update ON public.professional_availability_rules
USING (
  private.provider_account_can_manage_professionals(provider_account_id)
  OR (
    private.is_active_profile()
    AND EXISTS (
      SELECT 1 FROM public.professional_profiles p
      WHERE p.id = professional_availability_rules.professional_profile_id
        AND p.provider_account_id = professional_availability_rules.provider_account_id
        AND p.user_id = (SELECT auth.uid())
    )
  )
)
WITH CHECK (
  private.provider_account_can_manage_professionals(provider_account_id)
  OR (
    private.is_active_profile()
    AND EXISTS (
      SELECT 1 FROM public.professional_profiles p
      WHERE p.id = professional_availability_rules.professional_profile_id
        AND p.provider_account_id = professional_availability_rules.provider_account_id
        AND p.user_id = (SELECT auth.uid())
    )
  )
);

ALTER POLICY professional_availability_rules_owner_write ON public.professional_availability_rules
WITH CHECK (
  private.provider_account_can_manage_professionals(provider_account_id)
  OR (
    private.is_active_profile()
    AND EXISTS (
      SELECT 1 FROM public.professional_profiles p
      WHERE p.id = professional_availability_rules.professional_profile_id
        AND p.provider_account_id = professional_availability_rules.provider_account_id
        AND p.user_id = (SELECT auth.uid())
    )
  )
);

-- Availability exceptions.
ALTER POLICY professional_availability_exceptions_owner_delete ON public.professional_availability_exceptions
USING (
  private.provider_account_can_manage_professionals(provider_account_id)
  OR (
    private.is_active_profile()
    AND EXISTS (
      SELECT 1 FROM public.professional_profiles p
      WHERE p.id = professional_availability_exceptions.professional_profile_id
        AND p.provider_account_id = professional_availability_exceptions.provider_account_id
        AND p.user_id = (SELECT auth.uid())
    )
  )
);

ALTER POLICY professional_availability_exceptions_owner_update ON public.professional_availability_exceptions
USING (
  private.provider_account_can_manage_professionals(provider_account_id)
  OR (
    private.is_active_profile()
    AND EXISTS (
      SELECT 1 FROM public.professional_profiles p
      WHERE p.id = professional_availability_exceptions.professional_profile_id
        AND p.provider_account_id = professional_availability_exceptions.provider_account_id
        AND p.user_id = (SELECT auth.uid())
    )
  )
)
WITH CHECK (
  private.provider_account_can_manage_professionals(provider_account_id)
  OR (
    private.is_active_profile()
    AND EXISTS (
      SELECT 1 FROM public.professional_profiles p
      WHERE p.id = professional_availability_exceptions.professional_profile_id
        AND p.provider_account_id = professional_availability_exceptions.provider_account_id
        AND p.user_id = (SELECT auth.uid())
    )
  )
);

ALTER POLICY professional_availability_exceptions_owner_write ON public.professional_availability_exceptions
WITH CHECK (
  private.provider_account_can_manage_professionals(provider_account_id)
  OR (
    private.is_active_profile()
    AND EXISTS (
      SELECT 1 FROM public.professional_profiles p
      WHERE p.id = professional_availability_exceptions.professional_profile_id
        AND p.provider_account_id = professional_availability_exceptions.provider_account_id
        AND p.user_id = (SELECT auth.uid())
    )
  )
);

-- Portfolio metadata.
ALTER POLICY professional_portfolio_owner_delete ON public.professional_portfolio_items
USING (
  private.provider_account_can_manage_professionals(provider_account_id)
  OR (
    private.is_active_profile()
    AND EXISTS (
      SELECT 1 FROM public.professional_profiles p
      WHERE p.id = professional_portfolio_items.professional_profile_id
        AND p.provider_account_id = professional_portfolio_items.provider_account_id
        AND p.user_id = (SELECT auth.uid())
    )
  )
);

ALTER POLICY professional_portfolio_owner_insert ON public.professional_portfolio_items
WITH CHECK (
  consent_confirmed
  AND (
    private.provider_account_can_manage_professionals(provider_account_id)
    OR (
      private.is_active_profile()
      AND EXISTS (
        SELECT 1 FROM public.professional_profiles p
        WHERE p.id = professional_portfolio_items.professional_profile_id
          AND p.provider_account_id = professional_portfolio_items.provider_account_id
          AND p.user_id = (SELECT auth.uid())
      )
    )
  )
);

ALTER POLICY professional_portfolio_update ON public.professional_portfolio_items
USING (
  private.provider_account_can_manage_professionals(provider_account_id)
  OR (
    private.is_active_profile()
    AND EXISTS (
      SELECT 1 FROM public.professional_profiles p
      WHERE p.id = professional_portfolio_items.professional_profile_id
        AND p.provider_account_id = professional_portfolio_items.provider_account_id
        AND p.user_id = (SELECT auth.uid())
    )
  )
  OR private.is_platform_admin()
)
WITH CHECK (
  (provider_account_has_access(provider_account_id) OR private.is_platform_admin())
  AND (
    private.provider_account_can_manage_professionals(provider_account_id)
    OR (
      private.is_active_profile()
      AND EXISTS (
        SELECT 1 FROM public.professional_profiles p
        WHERE p.id = professional_portfolio_items.professional_profile_id
          AND p.provider_account_id = professional_portfolio_items.provider_account_id
          AND p.user_id = (SELECT auth.uid())
      )
    )
    OR private.is_platform_admin()
  )
);

-- Professional profile self-management.
ALTER POLICY professional_profiles_self_insert ON public.professional_profiles
WITH CHECK (
  user_id = (SELECT auth.uid())
  AND created_by = (SELECT auth.uid())
  AND private.is_active_profile()
  AND provider_account_has_access(provider_account_id)
);

ALTER POLICY professional_profiles_update ON public.professional_profiles
USING (
  (user_id = (SELECT auth.uid()) AND private.is_active_profile())
  OR private.provider_account_can_manage_professionals(provider_account_id)
  OR private.is_platform_admin()
)
WITH CHECK (
  (provider_account_has_access(provider_account_id) OR private.is_platform_admin())
  AND (
    (user_id = (SELECT auth.uid()) AND private.is_active_profile())
    OR private.provider_account_can_manage_professionals(provider_account_id)
    OR private.is_platform_admin()
  )
);

-- Time-off requests.
ALTER POLICY professional_time_off_owner_insert ON public.professional_time_off
WITH CHECK (
  created_by = (SELECT auth.uid())
  AND (
    private.provider_account_can_manage_professionals(provider_account_id)
    OR (
      private.is_active_profile()
      AND EXISTS (
        SELECT 1 FROM public.professional_profiles p
        WHERE p.id = professional_time_off.professional_profile_id
          AND p.provider_account_id = professional_time_off.provider_account_id
          AND p.user_id = (SELECT auth.uid())
      )
    )
  )
);

ALTER POLICY professional_time_off_owner_or_manager_delete ON public.professional_time_off
USING (
  private.provider_account_can_manage_professionals(provider_account_id)
  OR (
    status = 'pending'
    AND private.is_active_profile()
    AND EXISTS (
      SELECT 1 FROM public.professional_profiles p
      WHERE p.id = professional_time_off.professional_profile_id
        AND p.provider_account_id = professional_time_off.provider_account_id
        AND p.user_id = (SELECT auth.uid())
    )
  )
);

-- Verification metadata and evidence ownership.
ALTER POLICY professional_verification_documents_owner_upload_metadata ON public.professional_verification_documents
WITH CHECK (
  uploaded_by = (SELECT auth.uid())
  AND private.is_active_profile()
  AND EXISTS (
    SELECT 1
    FROM public.professional_verifications v
    JOIN public.professional_profiles p
      ON p.id = v.professional_profile_id
     AND p.provider_account_id = v.provider_account_id
    WHERE v.id = professional_verification_documents.verification_id
      AND v.provider_account_id = professional_verification_documents.provider_account_id
      AND v.status IN ('not_submitted', 'rejected')
      AND p.user_id = (SELECT auth.uid())
  )
);

ALTER POLICY professional_verifications_owner_insert ON public.professional_verifications
WITH CHECK (
  status = 'not_submitted'
  AND reviewed_by IS NULL
  AND reviewed_at IS NULL
  AND reviewer_note IS NULL
  AND expires_at IS NULL
  AND private.is_active_profile()
  AND EXISTS (
    SELECT 1 FROM public.professional_profiles p
    WHERE p.id = professional_verifications.professional_profile_id
      AND p.provider_account_id = professional_verifications.provider_account_id
      AND p.user_id = (SELECT auth.uid())
  )
);

ALTER POLICY professional_verifications_read ON public.professional_verifications
USING (
  private.provider_account_can_manage_professionals(provider_account_id)
  OR private.is_platform_admin()
  OR (
    private.is_active_profile()
    AND EXISTS (
      SELECT 1 FROM public.professional_profiles p
      WHERE p.id = professional_verifications.professional_profile_id
        AND p.provider_account_id = professional_verifications.provider_account_id
        AND p.user_id = (SELECT auth.uid())
    )
  )
);

ALTER POLICY professional_verifications_update ON public.professional_verifications
USING (
  private.is_platform_admin()
  OR (
    private.is_active_profile()
    AND EXISTS (
      SELECT 1 FROM public.professional_profiles p
      WHERE p.id = professional_verifications.professional_profile_id
        AND p.provider_account_id = professional_verifications.provider_account_id
        AND p.user_id = (SELECT auth.uid())
    )
  )
)
WITH CHECK (
  private.is_platform_admin()
  OR (
    private.is_active_profile()
    AND EXISTS (
      SELECT 1 FROM public.professional_profiles p
      WHERE p.id = professional_verifications.professional_profile_id
        AND p.provider_account_id = professional_verifications.provider_account_id
        AND p.user_id = (SELECT auth.uid())
    )
  )
);

-- Storage object paths are provider/profile/..., so enforce the same active actor rules
-- at the object boundary, not only at the corresponding metadata table.
ALTER POLICY professional_portfolio_member_delete ON storage.objects
USING (
  bucket_id = 'professional-portfolio'
  AND EXISTS (
    SELECT 1 FROM public.professional_profiles p
    WHERE p.provider_account_id::text = (storage.foldername(objects.name))[1]
      AND p.id::text = (storage.foldername(objects.name))[2]
      AND (
        (p.user_id = (SELECT auth.uid()) AND private.is_active_profile())
        OR private.provider_account_can_manage_professionals(p.provider_account_id)
      )
  )
);

ALTER POLICY professional_portfolio_member_update ON storage.objects
USING (
  bucket_id = 'professional-portfolio'
  AND EXISTS (
    SELECT 1 FROM public.professional_profiles p
    WHERE p.provider_account_id::text = (storage.foldername(objects.name))[1]
      AND p.id::text = (storage.foldername(objects.name))[2]
      AND (
        (p.user_id = (SELECT auth.uid()) AND private.is_active_profile())
        OR private.provider_account_can_manage_professionals(p.provider_account_id)
      )
  )
)
WITH CHECK (
  bucket_id = 'professional-portfolio'
  AND EXISTS (
    SELECT 1 FROM public.professional_profiles p
    WHERE p.provider_account_id::text = (storage.foldername(objects.name))[1]
      AND p.id::text = (storage.foldername(objects.name))[2]
      AND (
        (p.user_id = (SELECT auth.uid()) AND private.is_active_profile())
        OR private.provider_account_can_manage_professionals(p.provider_account_id)
      )
  )
);

ALTER POLICY professional_portfolio_member_upload ON storage.objects
WITH CHECK (
  bucket_id = 'professional-portfolio'
  AND EXISTS (
    SELECT 1 FROM public.professional_profiles p
    WHERE p.provider_account_id::text = (storage.foldername(objects.name))[1]
      AND p.id::text = (storage.foldername(objects.name))[2]
      AND (
        (p.user_id = (SELECT auth.uid()) AND private.is_active_profile())
        OR private.provider_account_can_manage_professionals(p.provider_account_id)
      )
  )
);

ALTER POLICY professional_verification_private_upload ON storage.objects
WITH CHECK (
  bucket_id = 'professional-verification'
  AND EXISTS (
    SELECT 1
    FROM public.professional_verifications v
    JOIN public.professional_profiles p
      ON p.id = v.professional_profile_id
     AND p.provider_account_id = v.provider_account_id
    WHERE v.status IN ('not_submitted', 'rejected')
      AND p.provider_account_id::text = (storage.foldername(objects.name))[1]
      AND p.id::text = (storage.foldername(objects.name))[2]
      AND v.id::text = (storage.foldername(objects.name))[3]
      AND p.user_id = (SELECT auth.uid())
      AND private.is_active_profile()
  )
);
