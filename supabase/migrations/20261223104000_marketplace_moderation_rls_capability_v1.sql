-- Replace only the seven Marketplace moderation policies that relied on
-- private.is_platform_admin(). Provider/self-service policy branches are kept.
-- The five unrelated ownership and self-service policies are not dropped.

drop policy if exists professional_moderation_events_admin_read
  on public.professional_moderation_events;
create policy professional_moderation_events_admin_read
  on public.professional_moderation_events
  for select
  to authenticated
  using (private.has_platform_capability('marketplace_moderator'));

drop policy if exists professional_portfolio_read
  on public.professional_portfolio_items;
create policy professional_portfolio_read
  on public.professional_portfolio_items
  for select
  to authenticated
  using (
    provider_account_has_access(provider_account_id)
    or private.has_platform_capability('marketplace_moderator')
  );

drop policy if exists professional_portfolio_update
  on public.professional_portfolio_items;
create policy professional_portfolio_update
  on public.professional_portfolio_items
  for update
  to authenticated
  using (
    private.provider_account_can_manage_professionals(provider_account_id)
    or (
      private.is_active_profile()
      and exists (
        select 1
        from public.professional_profiles profile_record
        where profile_record.id = professional_portfolio_items.professional_profile_id
          and profile_record.provider_account_id = professional_portfolio_items.provider_account_id
          and profile_record.user_id = (select auth.uid())
      )
    )
    or private.has_platform_capability('marketplace_moderator')
  )
  with check (
    (
      provider_account_has_access(provider_account_id)
      or private.has_platform_capability('marketplace_moderator')
    )
    and (
      private.provider_account_can_manage_professionals(provider_account_id)
      or (
        private.is_active_profile()
        and exists (
          select 1
          from public.professional_profiles profile_record
          where profile_record.id = professional_portfolio_items.professional_profile_id
            and profile_record.provider_account_id = professional_portfolio_items.provider_account_id
            and profile_record.user_id = (select auth.uid())
        )
      )
      or private.has_platform_capability('marketplace_moderator')
    )
  );

drop policy if exists professional_profiles_read
  on public.professional_profiles;
create policy professional_profiles_read
  on public.professional_profiles
  for select
  to authenticated
  using (
    provider_account_has_access(provider_account_id)
    or private.has_platform_capability('marketplace_moderator')
  );

drop policy if exists professional_profiles_update
  on public.professional_profiles;
create policy professional_profiles_update
  on public.professional_profiles
  for update
  to authenticated
  using (
    (
      user_id = (select auth.uid())
      and private.is_active_profile()
    )
    or private.provider_account_can_manage_professionals(provider_account_id)
    or private.has_platform_capability('marketplace_moderator')
  )
  with check (
    (
      provider_account_has_access(provider_account_id)
      or private.has_platform_capability('marketplace_moderator')
    )
    and (
      (
        user_id = (select auth.uid())
        and private.is_active_profile()
      )
      or private.provider_account_can_manage_professionals(provider_account_id)
      or private.has_platform_capability('marketplace_moderator')
    )
  );

drop policy if exists professional_verifications_read
  on public.professional_verifications;
create policy professional_verifications_read
  on public.professional_verifications
  for select
  to authenticated
  using (
    private.provider_account_can_manage_professionals(provider_account_id)
    or private.has_platform_capability('marketplace_moderator')
    or (
      private.is_active_profile()
      and exists (
        select 1
        from public.professional_profiles profile_record
        where profile_record.id = professional_verifications.professional_profile_id
          and profile_record.provider_account_id = professional_verifications.provider_account_id
          and profile_record.user_id = (select auth.uid())
      )
    )
  );

drop policy if exists professional_verifications_update
  on public.professional_verifications;
create policy professional_verifications_update
  on public.professional_verifications
  for update
  to authenticated
  using (
    private.has_platform_capability('marketplace_moderator')
    or (
      private.is_active_profile()
      and exists (
        select 1
        from public.professional_profiles profile_record
        where profile_record.id = professional_verifications.professional_profile_id
          and profile_record.provider_account_id = professional_verifications.provider_account_id
          and profile_record.user_id = (select auth.uid())
      )
    )
  )
  with check (
    private.has_platform_capability('marketplace_moderator')
    or (
      private.is_active_profile()
      and exists (
        select 1
        from public.professional_profiles profile_record
        where profile_record.id = professional_verifications.professional_profile_id
          and profile_record.provider_account_id = professional_verifications.provider_account_id
          and profile_record.user_id = (select auth.uid())
      )
    )
  );

-- Intentionally unchanged:
-- professional_portfolio_owner_delete
-- professional_portfolio_owner_insert
-- professional_profiles_manager_delete
-- professional_profiles_self_insert
-- professional_verifications_owner_insert
