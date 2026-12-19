
create or replace function public.guard_independent_professional_record()
returns trigger language plpgsql security definer
set search_path = pg_catalog, public
as $$
declare v_provider_type text; v_profile_provider uuid;
begin
 select provider_type into v_provider_type from public.provider_accounts where id=new.provider_account_id;
 if v_provider_type is distinct from 'independent' then
   raise exception 'Professional operations are only available to independent provider accounts';
 end if;

 if tg_table_name='professional_profiles' then
   if not exists (
     select 1 from public.provider_account_memberships m
     where m.provider_account_id=new.provider_account_id
       and m.user_id=new.user_id and m.active
   ) then raise exception 'Professional must be an active member of the provider account'; end if;
   if tg_op='INSERT' and auth.uid() is not null and new.created_by is distinct from auth.uid() then
     raise exception 'created_by must match the authenticated actor';
   end if;
   if tg_op='UPDATE' and (
     new.provider_account_id is distinct from old.provider_account_id or
     new.user_id is distinct from old.user_id or
     new.created_by is distinct from old.created_by
   ) then raise exception 'Professional identity and provider ownership are immutable'; end if;
 else
   select provider_account_id into v_profile_provider
   from public.professional_profiles where id=new.professional_profile_id;
   if v_profile_provider is distinct from new.provider_account_id then
     raise exception 'Professional profile does not belong to this provider account';
   end if;
   if tg_op='INSERT' and auth.uid() is not null and (to_jsonb(new)->>'created_by') is not null
      and (to_jsonb(new)->>'created_by') is distinct from auth.uid()::text then
     raise exception 'created_by must match the authenticated actor';
   end if;
   if tg_op='UPDATE' and (to_jsonb(new)->>'created_by') is distinct from (to_jsonb(old)->>'created_by') then
     raise exception 'created_by is immutable';
   end if;
   if tg_table_name='professional_portfolio_items' then
     if new.media_path not like new.provider_account_id::text || '/' || new.professional_profile_id::text || '/%' then
       raise exception 'Portfolio media path must be scoped to its provider account and professional';
     end if;
   end if;
 end if;
 return new;
end;
$$;
revoke all on function public.guard_independent_professional_record() from public, anon, authenticated;

create or replace function public.guard_professional_publication_fields()
returns trigger language plpgsql
set search_path = pg_catalog, public
as $$
begin
 if auth.uid() is not null then
   if tg_table_name='professional_profiles' then
     if tg_op='INSERT' then
       if new.publication_status not in ('draft','pending_review') or new.published_at is not null then
         raise exception 'New professional profiles must enter review before publication';
       end if;
     else
       if new.publication_status='published' and old.publication_status is distinct from 'published' then
         raise exception 'Only the platform review workflow can publish a professional profile';
       end if;
       if new.published_at is distinct from old.published_at then
         raise exception 'published_at is controlled by the platform review workflow';
       end if;
     end if;
   elsif tg_table_name='professional_portfolio_items' then
     if tg_op='INSERT' then
       if new.moderation_status <> 'pending' or new.reviewed_by is not null
          or new.reviewed_at is not null or new.visibility='public' then
         raise exception 'New portfolio items must be submitted for moderation';
       end if;
     else
       if new.moderation_status is distinct from old.moderation_status
         or new.reviewed_by is distinct from old.reviewed_by
         or new.reviewed_at is distinct from old.reviewed_at then
         raise exception 'Portfolio moderation fields are controlled by the platform review workflow';
       end if;
       if new.visibility='public' and old.visibility is distinct from 'public' then
         raise exception 'Portfolio items must pass moderation before public visibility';
       end if;
     end if;
   end if;
 end if;
 return new;
end;
$$;
revoke all on function public.guard_professional_publication_fields() from public, anon;

drop trigger professional_profiles_publication_guard on public.professional_profiles;
create trigger professional_profiles_publication_guard
before insert or update on public.professional_profiles
for each row execute function public.guard_professional_publication_fields();

drop trigger professional_portfolio_moderation_guard on public.professional_portfolio_items;
create trigger professional_portfolio_moderation_guard
before insert or update on public.professional_portfolio_items
for each row execute function public.guard_professional_publication_fields();

-- Authenticated clients must not directly create or alter verification document metadata.
revoke all on public.professional_verification_documents from anon, authenticated;
