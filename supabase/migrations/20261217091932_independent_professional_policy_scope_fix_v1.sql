
drop policy independent_services_owner_write on public.independent_services;
create policy independent_services_owner_write on public.independent_services
for insert to authenticated with check (
 public.provider_account_can_manage_professionals(independent_services.provider_account_id)
 or exists(select 1 from public.professional_profiles p
   where p.id=independent_services.professional_profile_id
     and p.provider_account_id=independent_services.provider_account_id
     and p.user_id=(select auth.uid()))
);
drop policy independent_services_owner_update on public.independent_services;
create policy independent_services_owner_update on public.independent_services
for update to authenticated
using (
 public.provider_account_can_manage_professionals(independent_services.provider_account_id)
 or exists(select 1 from public.professional_profiles p
   where p.id=independent_services.professional_profile_id
     and p.provider_account_id=independent_services.provider_account_id
     and p.user_id=(select auth.uid()))
)
with check (
 public.provider_account_can_manage_professionals(independent_services.provider_account_id)
 or exists(select 1 from public.professional_profiles p
   where p.id=independent_services.professional_profile_id
     and p.provider_account_id=independent_services.provider_account_id
     and p.user_id=(select auth.uid()))
);

drop policy professional_availability_rules_owner_write on public.professional_availability_rules;
create policy professional_availability_rules_owner_write on public.professional_availability_rules
for insert to authenticated with check (
 public.provider_account_can_manage_professionals(professional_availability_rules.provider_account_id)
 or exists(select 1 from public.professional_profiles p
   where p.id=professional_availability_rules.professional_profile_id
     and p.provider_account_id=professional_availability_rules.provider_account_id
     and p.user_id=(select auth.uid()))
);
drop policy professional_availability_rules_owner_update on public.professional_availability_rules;
create policy professional_availability_rules_owner_update on public.professional_availability_rules
for update to authenticated
using (
 public.provider_account_can_manage_professionals(professional_availability_rules.provider_account_id)
 or exists(select 1 from public.professional_profiles p
   where p.id=professional_availability_rules.professional_profile_id
     and p.provider_account_id=professional_availability_rules.provider_account_id
     and p.user_id=(select auth.uid()))
)
with check (
 public.provider_account_can_manage_professionals(professional_availability_rules.provider_account_id)
 or exists(select 1 from public.professional_profiles p
   where p.id=professional_availability_rules.professional_profile_id
     and p.provider_account_id=professional_availability_rules.provider_account_id
     and p.user_id=(select auth.uid()))
);

drop policy professional_availability_exceptions_owner_write on public.professional_availability_exceptions;
create policy professional_availability_exceptions_owner_write on public.professional_availability_exceptions
for insert to authenticated with check (
 public.provider_account_can_manage_professionals(professional_availability_exceptions.provider_account_id)
 or exists(select 1 from public.professional_profiles p
   where p.id=professional_availability_exceptions.professional_profile_id
     and p.provider_account_id=professional_availability_exceptions.provider_account_id
     and p.user_id=(select auth.uid()))
);
drop policy professional_availability_exceptions_owner_update on public.professional_availability_exceptions;
create policy professional_availability_exceptions_owner_update on public.professional_availability_exceptions
for update to authenticated
using (
 public.provider_account_can_manage_professionals(professional_availability_exceptions.provider_account_id)
 or exists(select 1 from public.professional_profiles p
   where p.id=professional_availability_exceptions.professional_profile_id
     and p.provider_account_id=professional_availability_exceptions.provider_account_id
     and p.user_id=(select auth.uid()))
)
with check (
 public.provider_account_can_manage_professionals(professional_availability_exceptions.provider_account_id)
 or exists(select 1 from public.professional_profiles p
   where p.id=professional_availability_exceptions.professional_profile_id
     and p.provider_account_id=professional_availability_exceptions.provider_account_id
     and p.user_id=(select auth.uid()))
);

drop policy professional_portfolio_owner_insert on public.professional_portfolio_items;
create policy professional_portfolio_owner_insert on public.professional_portfolio_items
for insert to authenticated with check (
 consent_confirmed and (
  public.provider_account_can_manage_professionals(professional_portfolio_items.provider_account_id)
  or exists(select 1 from public.professional_profiles p
    where p.id=professional_portfolio_items.professional_profile_id
      and p.provider_account_id=professional_portfolio_items.provider_account_id
      and p.user_id=(select auth.uid()))
 )
);
drop policy professional_portfolio_owner_update on public.professional_portfolio_items;
create policy professional_portfolio_owner_update on public.professional_portfolio_items
for update to authenticated
using (
 public.provider_account_can_manage_professionals(professional_portfolio_items.provider_account_id)
 or exists(select 1 from public.professional_profiles p
   where p.id=professional_portfolio_items.professional_profile_id
     and p.provider_account_id=professional_portfolio_items.provider_account_id
     and p.user_id=(select auth.uid()))
)
with check (
 consent_confirmed and (
  public.provider_account_can_manage_professionals(professional_portfolio_items.provider_account_id)
  or exists(select 1 from public.professional_profiles p
    where p.id=professional_portfolio_items.professional_profile_id
      and p.provider_account_id=professional_portfolio_items.provider_account_id
      and p.user_id=(select auth.uid()))
 )
);

drop policy professional_verifications_member_read on public.professional_verifications;
create policy professional_verifications_owner_read on public.professional_verifications
for select to authenticated
using (
 public.provider_account_can_manage_professionals(professional_verifications.provider_account_id)
 or exists(select 1 from public.professional_profiles p
   where p.id=professional_verifications.professional_profile_id
     and p.provider_account_id=professional_verifications.provider_account_id
     and p.user_id=(select auth.uid()))
);

create policy professional_verification_documents_deny_authenticated
on public.professional_verification_documents
for all to authenticated using (false) with check (false);
