
grant insert on public.professional_verifications to authenticated;
create policy professional_verifications_owner_insert
 on public.professional_verifications for insert to authenticated
 with check (
   status='not_submitted'
   and reviewed_by is null
   and reviewed_at is null
   and reviewer_note is null
   and expires_at is null
   and exists (
     select 1
     from public.professional_profiles p
     where p.id=professional_verifications.professional_profile_id
       and p.provider_account_id=professional_verifications.provider_account_id
       and p.user_id=(select auth.uid())
   )
 );
