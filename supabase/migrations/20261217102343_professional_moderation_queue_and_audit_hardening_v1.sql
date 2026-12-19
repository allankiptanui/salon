
alter table public.professional_portfolio_items
 add column if not exists moderation_note text
 check (moderation_note is null or length(moderation_note)<=2000);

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
     elsif new.publication_status='suspended' then
       new.published_at:=null;
       new.reviewed_by:=auth.uid();
       new.reviewed_at:=now();
       if nullif(btrim(new.rejection_reason),'') is null then
         raise exception 'A reason is required to suspend a professional profile';
       end if;
     elsif new.publication_status='archived' then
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
       or new.moderation_note is not null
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
       or new.reviewed_at is distinct from old.reviewed_at
       or new.moderation_note is distinct from old.moderation_note then
       if not (old.moderation_status='rejected' and new.moderation_status='pending'
         and new.reviewed_by is null and new.reviewed_at is null and new.moderation_note is null) then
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
       new.moderation_note:=null;
     elsif new.moderation_status='rejected' then
       new.visibility:='hidden';
       new.reviewed_by:=auth.uid();
       new.reviewed_at:=now();
       if nullif(btrim(new.moderation_note),'') is null then
         raise exception 'A moderation note is required when rejecting portfolio content';
       end if;
     end if;
   end if;
 end if;
 return new;
end;
$$;
revoke all on function public.guard_professional_publication_fields() from public, anon;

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
 if v_old_status is not distinct from v_new_status then return new; end if;
 v_provider_id:=(to_jsonb(new)->>'provider_account_id')::uuid;
 v_actor_id:=coalesce((select auth.uid()),nullif(to_jsonb(new)->>'reviewed_by','')::uuid);
 v_reason:=coalesce(
   to_jsonb(new)->>'rejection_reason',
   to_jsonb(new)->>'moderation_note',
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

create or replace view public.professional_moderation_queue
with (security_invoker=true)
as
 select
  'professional_profile'::text as entity_type,
  p.id as entity_id,
  p.provider_account_id,
  p.id as professional_profile_id,
  p.display_name as subject,
  p.publication_status as status,
  p.submitted_at as submitted_at,
  p.rejection_reason as review_note
 from public.professional_profiles p
 where p.publication_status='pending_review'
 union all
 select
  'portfolio_item'::text,
  i.id,
  i.provider_account_id,
  i.professional_profile_id,
  i.title,
  i.moderation_status,
  i.created_at,
  i.moderation_note
 from public.professional_portfolio_items i
 where i.moderation_status='pending'
 union all
 select
  'verification'::text,
  v.id,
  v.provider_account_id,
  v.professional_profile_id,
  v.verification_type,
  v.status,
  v.submitted_at,
  v.reviewer_note
 from public.professional_verifications v
 where v.status in ('submitted','under_review');

grant select on public.professional_moderation_queue to authenticated;

-- Move trigger-only SECURITY DEFINER functions out of the exposed public schema.
alter function public.guard_independent_professional_record() set schema private;
alter function public.guard_verification_document_parent() set schema private;
