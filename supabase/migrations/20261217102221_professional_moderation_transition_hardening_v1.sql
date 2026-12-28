
create or replace function public.guard_professional_publication_fields()
returns trigger
language plpgsql
set search_path = pg_catalog, public, auth, private
as $$
declare v_is_admin boolean := coalesce(private.is_platform_admin(),false);
begin
 if tg_table_name='professional_profiles' then
   if tg_op='INSERT' then
     if not v_is_admin and (
       new.publication_status not in ('draft','pending_review')
       or new.published_at is not null
       or new.reviewed_by is not null
       or new.reviewed_at is not null
       or new.rejection_reason is not null
     ) then
       raise exception 'New professional profiles must be drafts or submitted for review';
     end if;
     if new.publication_status='pending_review' and new.submitted_at is null then
       new.submitted_at:=now();
     end if;
   elsif not v_is_admin then
     if new.publication_status is distinct from old.publication_status
       and not (new.publication_status='pending_review'
         and old.publication_status in ('draft','rejected')) then
       raise exception 'Only platform administrators can approve, reject, suspend or archive professional profiles';
     end if;
     if new.published_at is distinct from old.published_at
       or new.reviewed_by is distinct from old.reviewed_by
       or new.reviewed_at is distinct from old.reviewed_at
       or new.rejection_reason is distinct from old.rejection_reason then
       raise exception 'Professional review metadata is controlled by platform administrators';
     end if;
     if new.publication_status='pending_review' and old.publication_status is distinct from 'pending_review' then
       new.submitted_at:=now();
     end if;
   else
     if new.publication_status is distinct from old.publication_status then
       if new.publication_status in ('published','rejected') and old.publication_status<>'pending_review' then
         raise exception 'Profiles can only be approved or rejected from pending review';
       elsif new.publication_status='suspended' and old.publication_status<>'published' then
         raise exception 'Only published profiles can be suspended';
       elsif new.publication_status='archived' and old.publication_status not in ('published','rejected','suspended') then
         raise exception 'Only reviewed profiles can be archived';
       end if;
     end if;
     if new.publication_status='published' then
       new.published_at:=coalesce(new.published_at,now());
       new.reviewed_by:=auth.uid();
       new.reviewed_at:=now();
       new.rejection_reason:=null;
     elsif new.publication_status='rejected' then
       new.published_at:=null;
       new.reviewed_by:=auth.uid();
       new.reviewed_at:=now();
       if nullif(btrim(new.rejection_reason),'') is null then
         raise exception 'A rejection reason is required';
       end if;
     elsif new.publication_status in ('suspended','archived') then
       new.published_at:=null;
       new.reviewed_by:=auth.uid();
       new.reviewed_at:=now();
     end if;
   end if;
 elsif tg_table_name='professional_portfolio_items' then
   if tg_op='INSERT' then
     if not v_is_admin and (
       new.moderation_status<>'pending'
       or new.reviewed_by is not null
       or new.reviewed_at is not null
       or new.visibility='public'
     ) then
       raise exception 'New portfolio items must enter pending moderation';
     end if;
   elsif not v_is_admin then
     if new.moderation_status is distinct from old.moderation_status
       and not (old.moderation_status='rejected' and new.moderation_status='pending') then
       raise exception 'Portfolio moderation status is controlled by platform administrators';
     end if;
     if new.reviewed_by is distinct from old.reviewed_by
       or new.reviewed_at is distinct from old.reviewed_at then
       if not (old.moderation_status='rejected' and new.moderation_status='pending'
         and new.reviewed_by is null and new.reviewed_at is null) then
         raise exception 'Portfolio review metadata is controlled by platform administrators';
       end if;
     end if;
     if new.visibility='public' then
       raise exception 'Portfolio items cannot be made public before administrator approval';
     end if;
   else
     if new.moderation_status is distinct from old.moderation_status
       and not (
         (old.moderation_status='pending' and new.moderation_status in ('approved','rejected'))
         or (old.moderation_status='approved' and new.moderation_status='rejected')
       ) then
       raise exception 'Invalid portfolio moderation transition';
     end if;
     if new.moderation_status='approved' then
       new.visibility:='public';
       new.reviewed_by:=auth.uid();
       new.reviewed_at:=now();
     elsif new.moderation_status='rejected' then
       new.visibility:='hidden';
       new.reviewed_by:=auth.uid();
       new.reviewed_at:=now();
     end if;
   end if;
 end if;
 return new;
end;
$$;
revoke all on function public.guard_professional_publication_fields() from public, anon;

create or replace function public.guard_professional_verification_workflow()
returns trigger
language plpgsql
set search_path = pg_catalog, public, auth, private
as $$
declare v_is_admin boolean := coalesce(private.is_platform_admin(),false);
begin
 if tg_op='INSERT' then
   if not v_is_admin and (
     new.status<>'not_submitted'
     or new.reviewed_by is not null
     or new.reviewed_at is not null
     or new.reviewer_note is not null
     or new.expires_at is not null
   ) then
     raise exception 'Verification records must begin as not submitted';
   end if;
 elsif not v_is_admin then
   if new.status is distinct from old.status then
     if not (
       (old.status='not_submitted' and new.status='submitted')
       or (old.status='rejected' and new.status='submitted')
     ) then
       raise exception 'Only platform administrators can change verification review status';
     end if;
     if not exists (
       select 1 from public.professional_verification_documents d
       where d.verification_id=new.id
     ) then
       raise exception 'At least one verification document is required before submission';
     end if;
     new.submitted_at:=now();
   end if;
   if new.reviewed_by is distinct from old.reviewed_by
     or new.reviewed_at is distinct from old.reviewed_at
     or new.reviewer_note is distinct from old.reviewer_note
     or new.expires_at is distinct from old.expires_at then
     raise exception 'Verification review metadata is controlled by platform administrators';
   end if;
 elsif new.status is distinct from old.status then
   if not (
     (old.status='submitted' and new.status='under_review')
     or (old.status='under_review' and new.status in ('verified','rejected'))
     or (old.status='verified' and new.status='expired')
   ) then
     raise exception 'Invalid verification review transition';
   end if;
   new.reviewed_by:=auth.uid();
   new.reviewed_at:=now();
   if new.status='rejected' and nullif(btrim(new.reviewer_note),'') is null then
     raise exception 'A reviewer note is required when rejecting verification';
   end if;
   if new.status='verified' and new.expires_at is not null and new.expires_at<=now() then
     raise exception 'Verification expiry must be in the future';
   end if;
 end if;
 return new;
end;
$$;
revoke all on function public.guard_professional_verification_workflow() from public, anon;

drop policy professional_verification_documents_owner_upload_metadata on public.professional_verification_documents;
create policy professional_verification_documents_owner_upload_metadata
 on public.professional_verification_documents for insert to authenticated
 with check (
   uploaded_by=(select auth.uid())
   and exists (
     select 1
     from public.professional_verifications v
     join public.professional_profiles p
       on p.id=v.professional_profile_id
      and p.provider_account_id=v.provider_account_id
     where v.id=professional_verification_documents.verification_id
       and v.provider_account_id=professional_verification_documents.provider_account_id
       and v.status in ('not_submitted','rejected')
       and p.user_id=(select auth.uid())
   )
 );
