
-- Consolidate administrator and provider-member access into single policies per command.
drop policy professional_profiles_member_read on public.professional_profiles;
drop policy professional_profiles_admin_read on public.professional_profiles;
create policy professional_profiles_read
 on public.professional_profiles for select to authenticated
 using (public.provider_account_has_access(provider_account_id) or private.is_platform_admin());

drop policy professional_profiles_self_or_manager_update on public.professional_profiles;
drop policy professional_profiles_admin_review on public.professional_profiles;
create policy professional_profiles_update
 on public.professional_profiles for update to authenticated
 using (
   user_id=(select auth.uid())
   or private.provider_account_can_manage_professionals(provider_account_id)
   or private.is_platform_admin()
 )
 with check (
   (public.provider_account_has_access(provider_account_id) or private.is_platform_admin())
   and (
     user_id=(select auth.uid())
     or private.provider_account_can_manage_professionals(provider_account_id)
     or private.is_platform_admin()
   )
 );

drop policy professional_portfolio_member_read on public.professional_portfolio_items;
drop policy professional_portfolio_admin_read on public.professional_portfolio_items;
create policy professional_portfolio_read
 on public.professional_portfolio_items for select to authenticated
 using (public.provider_account_has_access(provider_account_id) or private.is_platform_admin());

drop policy professional_portfolio_owner_update on public.professional_portfolio_items;
drop policy professional_portfolio_admin_review on public.professional_portfolio_items;
create policy professional_portfolio_update
 on public.professional_portfolio_items for update to authenticated
 using (
   private.provider_account_can_manage_professionals(provider_account_id)
   or exists (
     select 1 from public.professional_profiles p
     where p.id=professional_portfolio_items.professional_profile_id
       and p.provider_account_id=professional_portfolio_items.provider_account_id
       and p.user_id=(select auth.uid())
   )
   or private.is_platform_admin()
 )
 with check (
   (public.provider_account_has_access(provider_account_id) or private.is_platform_admin())
   and (
     private.provider_account_can_manage_professionals(provider_account_id)
     or exists (
       select 1 from public.professional_profiles p
       where p.id=professional_portfolio_items.professional_profile_id
         and p.provider_account_id=professional_portfolio_items.provider_account_id
         and p.user_id=(select auth.uid())
     )
     or private.is_platform_admin()
   )
 );

drop policy professional_verifications_owner_read on public.professional_verifications;
drop policy professional_verifications_admin_read on public.professional_verifications;
create policy professional_verifications_read
 on public.professional_verifications for select to authenticated
 using (
   private.provider_account_can_manage_professionals(provider_account_id)
   or private.is_platform_admin()
   or exists (
     select 1 from public.professional_profiles p
     where p.id=professional_verifications.professional_profile_id
       and p.provider_account_id=professional_verifications.provider_account_id
       and p.user_id=(select auth.uid())
   )
 );

drop policy professional_verifications_owner_update on public.professional_verifications;
drop policy professional_verifications_admin_review on public.professional_verifications;
create policy professional_verifications_update
 on public.professional_verifications for update to authenticated
 using (
   private.is_platform_admin()
   or exists (
     select 1 from public.professional_profiles p
     where p.id=professional_verifications.professional_profile_id
       and p.provider_account_id=professional_verifications.provider_account_id
       and p.user_id=(select auth.uid())
   )
 )
 with check (
   private.is_platform_admin()
   or exists (
     select 1 from public.professional_profiles p
     where p.id=professional_verifications.professional_profile_id
       and p.provider_account_id=professional_verifications.provider_account_id
       and p.user_id=(select auth.uid())
   )
 );

-- The documents table has INSERT only and no SELECT/UPDATE/DELETE grants.
-- Remove the old deny-all policy; absence of grants is the stronger boundary.
drop policy professional_verification_documents_deny_authenticated
 on public.professional_verification_documents;

-- Cover the foreign-key access paths identified by the database advisor.
create index if not exists professional_profiles_user_id_fk_idx on public.professional_profiles(user_id);
create index if not exists professional_profiles_created_by_fk_idx on public.professional_profiles(created_by);
create index if not exists professional_profiles_reviewed_by_fk_idx on public.professional_profiles(reviewed_by);

create index if not exists professional_services_profile_provider_fk_idx on public.independent_services(professional_profile_id,provider_account_id);

create index if not exists professional_availability_rules_profile_provider_fk_idx on public.professional_availability_rules(professional_profile_id,provider_account_id);
create index if not exists professional_availability_rules_provider_fk_idx on public.professional_availability_rules(provider_account_id);

create index if not exists professional_availability_exceptions_profile_provider_fk_idx on public.professional_availability_exceptions(professional_profile_id,provider_account_id);
create index if not exists professional_availability_exceptions_provider_fk_idx on public.professional_availability_exceptions(provider_account_id);

create index if not exists professional_time_off_profile_provider_fk_idx on public.professional_time_off(professional_profile_id,provider_account_id);
create index if not exists professional_time_off_provider_fk_idx on public.professional_time_off(provider_account_id);
create index if not exists professional_time_off_created_by_fk_idx on public.professional_time_off(created_by);
create index if not exists professional_time_off_reviewed_by_fk_idx on public.professional_time_off(reviewed_by);

create index if not exists professional_portfolio_profile_provider_fk_idx on public.professional_portfolio_items(professional_profile_id,provider_account_id);
create index if not exists professional_portfolio_provider_fk_idx on public.professional_portfolio_items(provider_account_id);
create index if not exists professional_portfolio_reviewed_by_fk_idx on public.professional_portfolio_items(reviewed_by);

create index if not exists professional_verifications_profile_provider_fk_idx on public.professional_verifications(professional_profile_id,provider_account_id);
create index if not exists professional_verifications_reviewed_by_fk_idx on public.professional_verifications(reviewed_by);

create index if not exists professional_verification_documents_provider_fk_idx on public.professional_verification_documents(provider_account_id);
create index if not exists professional_verification_documents_uploaded_by_fk_idx on public.professional_verification_documents(uploaded_by);

create index if not exists professional_moderation_events_actor_fk_idx on public.professional_moderation_events(actor_id);
