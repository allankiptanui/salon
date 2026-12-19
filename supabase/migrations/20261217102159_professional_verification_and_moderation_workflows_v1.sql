
-- Platform administrator predicate; kept in the non-exposed schema.
create or replace function private.is_platform_admin()
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public, auth
as $$
 select exists (
   select 1
   from public.profiles p
   where p.id=(select auth.uid())
     and p.role='admin'
     and p.suspended_at is null
     and p.deleted_at is null
 )
$$;
revoke all on function private.is_platform_admin() from public, anon;
grant usage on schema private to authenticated;
grant execute on function private.is_platform_admin() to authenticated;

-- Add explicit profile review lifecycle and decision metadata.
alter table public.professional_profiles
 add column if not exists submitted_at timestamptz,
 add column if not exists reviewed_by uuid references public.profiles(id) on delete restrict,
 add column if not exists reviewed_at timestamptz,
 add column if not exists rejection_reason text;

alter table public.professional_profiles
 drop constraint if exists professional_profiles_publication_status_check;
alter table public.professional_profiles
 add constraint professional_profiles_publication_status_check
 check (publication_status in ('draft','pending_review','published','rejected','suspended','archived'));

-- Durable, append-only record of moderation decisions and lifecycle transitions.
create table public.professional_moderation_events (
 id bigint generated always as identity primary key,
 provider_account_id uuid not null references public.provider_accounts(id) on delete restrict,
 professional_profile_id uuid references public.professional_profiles(id) on delete restrict,
 entity_type text not null check (entity_type in ('professional_profile','portfolio_item','verification')),
 entity_id uuid not null,
 event_type text not null,
 from_status text,
 to_status text,
 actor_id uuid references public.profiles(id) on delete set null,
 reason text,
 metadata jsonb not null default '{}'::jsonb,
 created_at timestamptz not null default now()
);
create index professional_moderation_events_provider_idx
 on public.professional_moderation_events(provider_account_id,created_at desc);
create index professional_moderation_events_profile_idx
 on public.professional_moderation_events(professional_profile_id,created_at desc);

alter table public.professional_moderation_events enable row level security;
grant select on public.professional_moderation_events to authenticated;
create policy professional_moderation_events_admin_read
 on public.professional_moderation_events
 for select to authenticated using (private.is_platform_admin());

create or replace function private.prevent_professional_moderation_event_mutation()
returns trigger language plpgsql
set search_path = pg_catalog, public
as $$
begin
 raise exception 'Professional moderation events are append-only';
end;
$$;
revoke all on function private.prevent_professional_moderation_event_mutation() from public, anon, authenticated;
create trigger professional_moderation_events_immutable
 before update or delete on public.professional_moderation_events
 for each row execute function private.prevent_professional_moderation_event_mutation();

create or replace function private.log_professional_moderation_transition()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
 v_old_status text;
 v_new_status text;
 v_provider_id uuid;
 v_profile_id uuid;
 v_actor_id uuid;
 v_reason text;
 v_entity_type text;
begin
 if tg_table_name='professional_profiles' then
   v_old_status:=to_jsonb(old)->>'publication_status';
   v_new_status:=to_jsonb(new)->>'publication_status';
   v_profile_id:=(to_jsonb(new)->>'id')::uuid;
   v_entity_type:='professional_profile';
 elsif tg_table_name='professional_portfolio_items' then
   v_old_status:=to_jsonb(old)->>'moderation_status';
   v_new_status:=to_jsonb(new)->>'moderation_status';
   v_profile_id:=(to_jsonb(new)->>'professional_profile_id')::uuid;
   v_entity_type:='portfolio_item';
 else
   v_old_status:=to_jsonb(old)->>'status';
   v_new_status:=to_jsonb(new)->>'status';
   v_profile_id:=(to_jsonb(new)->>'professional_profile_id')::uuid;
   v_entity_type:='verification';
 end if;

 if v_old_status is not distinct from v_new_status then
   return new;
 end if;

 v_provider_id:=(to_jsonb(new)->>'provider_account_id')::uuid;
 v_actor_id:=coalesce(
   (select auth.uid()),
   nullif(to_jsonb(new)->>'reviewed_by','')::uuid
 );
 v_reason:=coalesce(
   to_jsonb(new)->>'rejection_reason',
   to_jsonb(new)->>'reviewer_note'
 );

 insert into public.professional_moderation_events(
   provider_account_id,professional_profile_id,entity_type,entity_id,
   event_type,from_status,to_status,actor_id,reason,metadata
 )
 values(
   v_provider_id,v_profile_id,v_entity_type,(to_jsonb(new)->>'id')::uuid,
   v_entity_type||'.status_changed',v_old_status,v_new_status,v_actor_id,v_reason,
   jsonb_build_object('recorded_by_trigger',true)
 );
 return new;
end;
$$;
revoke all on function private.log_professional_moderation_transition() from public, anon, authenticated;

create trigger professional_profile_moderation_event
 after update of publication_status on public.professional_profiles
 for each row execute function private.log_professional_moderation_transition();
create trigger professional_portfolio_moderation_event
 after update of moderation_status on public.professional_portfolio_items
 for each row execute function private.log_professional_moderation_transition();
create trigger professional_verification_moderation_event
 after update of status on public.professional_verifications
 for each row execute function private.log_professional_moderation_transition();

-- Enforce profile and portfolio moderation transitions in the database.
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
       or new.reviewed_by is distinct from old.reviewed_by
       or new.reviewed_at is distinct from old.reviewed_at then
       raise exception 'Portfolio moderation decisions are controlled by platform administrators';
     end if;
     if new.visibility='public' then
       raise exception 'Portfolio items cannot be made public before administrator approval';
     end if;
   else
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

-- Verification lifecycle: owners may submit; only active platform admins may review.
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
     if not (old.status='not_submitted' and new.status='submitted') then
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
 else
   if new.status in ('under_review','verified','rejected','expired') then
     new.reviewed_by:=auth.uid();
     new.reviewed_at:=now();
   end if;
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
create trigger professional_verification_workflow_guard
 before insert or update on public.professional_verifications
 for each row execute function public.guard_professional_verification_workflow();

-- Correct the profile ownership predicate (previously compared p.provider_account_id to itself).
drop policy professional_portfolio_owner_delete on public.professional_portfolio_items;
create policy professional_portfolio_owner_delete on public.professional_portfolio_items
 for delete to authenticated using (
   private.provider_account_can_manage_professionals(provider_account_id)
   or exists (
     select 1 from public.professional_profiles p
     where p.id=professional_portfolio_items.professional_profile_id
       and p.provider_account_id=professional_portfolio_items.provider_account_id
       and p.user_id=(select auth.uid())
   )
 );

-- Only active platform admins can make moderation decisions.
create policy professional_profiles_admin_review
 on public.professional_profiles for update to authenticated
 using (private.is_platform_admin())
 with check (private.is_platform_admin());

create policy professional_portfolio_admin_review
 on public.professional_portfolio_items for update to authenticated
 using (private.is_platform_admin())
 with check (private.is_platform_admin());

create policy professional_verifications_owner_update
 on public.professional_verifications for update to authenticated
 using (
   exists (
     select 1 from public.professional_profiles p
     where p.id=professional_verifications.professional_profile_id
       and p.provider_account_id=professional_verifications.provider_account_id
       and p.user_id=(select auth.uid())
   )
 )
 with check (
   exists (
     select 1 from public.professional_profiles p
     where p.id=professional_verifications.professional_profile_id
       and p.provider_account_id=professional_verifications.provider_account_id
       and p.user_id=(select auth.uid())
   )
 );

create policy professional_verifications_admin_review
 on public.professional_verifications for update to authenticated
 using (private.is_platform_admin())
 with check (private.is_platform_admin());

grant update on public.professional_verifications to authenticated;

-- Document metadata can be inserted by the professional only after the object exists in the private bucket.
grant insert on public.professional_verification_documents to authenticated;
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
       and v.status='not_submitted'
       and p.user_id=(select auth.uid())
   )
 );

create or replace function public.guard_verification_document_parent()
returns trigger language plpgsql security definer
set search_path = pg_catalog, public, storage
as $$
begin
 if not exists (
   select 1
   from public.professional_verifications v
   join public.professional_profiles p
     on p.id=v.professional_profile_id
    and p.provider_account_id=v.provider_account_id
   join storage.objects o
     on o.bucket_id='professional-verification'
    and o.name=new.storage_path
   where v.id=new.verification_id
     and v.provider_account_id=new.provider_account_id
     and v.status='not_submitted'
     and p.id::text=(storage.foldername(new.storage_path))[2]
     and p.provider_account_id::text=(storage.foldername(new.storage_path))[1]
     and v.id::text=(storage.foldername(new.storage_path))[3]
     and p.user_id=new.uploaded_by
 ) then
   raise exception 'Verification document must be uploaded to the private bucket under its matching provider/profile/verification path before metadata is recorded';
 end if;
 return new;
end;
$$;
revoke all on function public.guard_verification_document_parent() from public, anon, authenticated;

create policy professional_verification_private_upload
 on storage.objects for insert to authenticated
 with check (
   bucket_id='professional-verification'
   and exists (
     select 1
     from public.professional_verifications v
     join public.professional_profiles p
       on p.id=v.professional_profile_id
      and p.provider_account_id=v.provider_account_id
     where v.status='not_submitted'
       and p.provider_account_id::text=(storage.foldername(name))[1]
       and p.id::text=(storage.foldername(name))[2]
       and v.id::text=(storage.foldername(name))[3]
       and p.user_id=(select auth.uid())
   )
 );

-- No authenticated reads, updates, or deletes for verification document metadata or objects.
revoke all on public.professional_verification_documents from anon, authenticated;
grant insert on public.professional_verification_documents to authenticated;
