
create policy professional_profiles_admin_read
 on public.professional_profiles for select to authenticated
 using (private.is_platform_admin());

create policy professional_portfolio_admin_read
 on public.professional_portfolio_items for select to authenticated
 using (private.is_platform_admin());

create policy professional_verifications_admin_read
 on public.professional_verifications for select to authenticated
 using (private.is_platform_admin());
