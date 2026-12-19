
create table public.professional_profiles (
 id uuid primary key default gen_random_uuid(),
 provider_account_id uuid not null references public.provider_accounts(id) on delete restrict,
 user_id uuid not null references public.profiles(id) on delete restrict,
 display_name text not null check (length(btrim(display_name)) between 2 and 100),
 headline text check (headline is null or length(headline) <= 140),
 bio text check (bio is null or length(bio) <= 3000),
 years_experience smallint check (years_experience is null or years_experience between 0 and 70),
 languages text[] not null default '{}',
 specialties text[] not null default '{}',
 timezone text not null default 'Africa/Nairobi',
 avatar_path text,
 cover_path text,
 discoverable boolean not null default false,
 publication_status text not null default 'draft'
   check (publication_status in ('draft','pending_review','published','suspended','archived')),
 published_at timestamptz,
 created_by uuid not null references public.profiles(id) on delete restrict,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(provider_account_id,user_id),
 unique(id,provider_account_id)
);

create table public.independent_services (
 id uuid primary key default gen_random_uuid(),
 provider_account_id uuid not null references public.provider_accounts(id) on delete restrict,
 professional_profile_id uuid not null,
 name text not null check (length(btrim(name)) between 2 and 120),
 description text check (description is null or length(description) <= 3000),
 category text not null check (length(btrim(category)) between 2 and 80),
 duration_minutes smallint not null check (duration_minutes between 5 and 720),
 buffer_before_minutes smallint not null default 0 check (buffer_before_minutes between 0 and 180),
 buffer_after_minutes smallint not null default 0 check (buffer_after_minutes between 0 and 180),
 price_minor bigint not null check (price_minor >= 0),
 promotional_price_minor bigint check (promotional_price_minor is null or promotional_price_minor >= 0),
 currency_code char(3) not null default 'KES',
 active boolean not null default true,
 publication_status text not null default 'draft'
   check (publication_status in ('draft','published','archived')),
 created_by uuid not null references public.profiles(id) on delete restrict,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 constraint independent_services_profile_provider_fk
   foreign key (professional_profile_id,provider_account_id)
   references public.professional_profiles(id,provider_account_id) on delete restrict,
 constraint independent_services_promo_check
   check (promotional_price_minor is null or promotional_price_minor <= price_minor),
 constraint independent_services_currency_check
   check (currency_code ~ '^[A-Z]{3}$'),
 unique(id,provider_account_id)
);

create table public.professional_availability_rules (
 id uuid primary key default gen_random_uuid(),
 provider_account_id uuid not null references public.provider_accounts(id) on delete restrict,
 professional_profile_id uuid not null,
 weekday smallint not null check (weekday between 0 and 6),
 start_time time not null,
 end_time time not null,
 active boolean not null default true,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 foreign key (professional_profile_id,provider_account_id)
   references public.professional_profiles(id,provider_account_id) on delete cascade,
 check (end_time > start_time),
 unique(professional_profile_id,weekday,start_time,end_time)
);

create table public.professional_availability_exceptions (
 id uuid primary key default gen_random_uuid(),
 provider_account_id uuid not null references public.provider_accounts(id) on delete restrict,
 professional_profile_id uuid not null,
 exception_date date not null,
 exception_type text not null check (exception_type in ('closed','custom_hours')),
 start_time time,
 end_time time,
 reason text check (reason is null or length(reason) <= 500),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 foreign key (professional_profile_id,provider_account_id)
   references public.professional_profiles(id,provider_account_id) on delete cascade,
 check (
   (exception_type='closed' and start_time is null and end_time is null)
   or
   (exception_type='custom_hours' and start_time is not null and end_time is not null and end_time > start_time)
 )
);
create unique index professional_availability_exception_closed_uq
 on public.professional_availability_exceptions(professional_profile_id,exception_date)
 where exception_type='closed';
create unique index professional_availability_exception_hours_uq
 on public.professional_availability_exceptions(professional_profile_id,exception_date,start_time,end_time)
 where exception_type='custom_hours';

create table public.professional_time_off (
 id uuid primary key default gen_random_uuid(),
 provider_account_id uuid not null references public.provider_accounts(id) on delete restrict,
 professional_profile_id uuid not null,
 starts_at timestamptz not null,
 ends_at timestamptz not null,
 reason text check (reason is null or length(reason) <= 500),
 status text not null default 'pending' check (status in ('pending','approved','rejected','cancelled')),
 created_by uuid not null references public.profiles(id) on delete restrict,
 reviewed_by uuid references public.profiles(id) on delete restrict,
 reviewed_at timestamptz,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 foreign key (professional_profile_id,provider_account_id)
   references public.professional_profiles(id,provider_account_id) on delete cascade,
 check (ends_at > starts_at)
);

create table public.professional_portfolio_items (
 id uuid primary key default gen_random_uuid(),
 provider_account_id uuid not null references public.provider_accounts(id) on delete restrict,
 professional_profile_id uuid not null,
 title text not null check (length(btrim(title)) between 2 and 120),
 description text check (description is null or length(description) <= 1000),
 media_path text not null,
 media_kind text not null check (media_kind in ('image','video')),
 display_order integer not null default 0,
 visibility text not null default 'private' check (visibility in ('private','pending_review','public','hidden')),
 moderation_status text not null default 'pending' check (moderation_status in ('pending','approved','rejected')),
 consent_confirmed boolean not null default false,
 reviewed_by uuid references public.profiles(id) on delete restrict,
 reviewed_at timestamptz,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 foreign key (professional_profile_id,provider_account_id)
   references public.professional_profiles(id,provider_account_id) on delete cascade,
 unique(media_path)
);

create table public.professional_verifications (
 id uuid primary key default gen_random_uuid(),
 provider_account_id uuid not null references public.provider_accounts(id) on delete restrict,
 professional_profile_id uuid not null,
 verification_type text not null check (verification_type in ('identity','professional_qualification','business_registration','address','other')),
 status text not null default 'not_submitted'
   check (status in ('not_submitted','submitted','under_review','verified','rejected','expired')),
 submitted_at timestamptz,
 reviewed_by uuid references public.profiles(id) on delete restrict,
 reviewed_at timestamptz,
 expires_at timestamptz,
 reviewer_note text check (reviewer_note is null or length(reviewer_note) <= 2000),
 rejection_reason_code text,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 foreign key (professional_profile_id,provider_account_id)
   references public.professional_profiles(id,provider_account_id) on delete cascade,
 unique(professional_profile_id,verification_type)
);

create table public.professional_verification_documents (
 id uuid primary key default gen_random_uuid(),
 verification_id uuid not null references public.professional_verifications(id) on delete restrict,
 provider_account_id uuid not null references public.provider_accounts(id) on delete restrict,
 storage_path text not null unique,
 document_kind text not null check (document_kind in ('identity_front','identity_back','qualification','registration','proof_of_address','other')),
 mime_type text not null check (mime_type in ('image/jpeg','image/png','image/webp','application/pdf')),
 file_size_bytes bigint not null check (file_size_bytes between 1 and 15728640),
 uploaded_by uuid not null references public.profiles(id) on delete restrict,
 created_at timestamptz not null default now()
);

create index professional_profiles_provider_idx on public.professional_profiles(provider_account_id);
create index professional_profiles_publication_idx on public.professional_profiles(publication_status,discoverable);
create index independent_services_provider_idx on public.independent_services(provider_account_id,active,publication_status);
create index independent_services_profile_idx on public.independent_services(professional_profile_id,active);
create index professional_availability_rules_lookup_idx on public.professional_availability_rules(professional_profile_id,weekday,active);
create index professional_availability_exceptions_lookup_idx on public.professional_availability_exceptions(professional_profile_id,exception_date);
create index professional_time_off_lookup_idx on public.professional_time_off(professional_profile_id,starts_at,ends_at,status);
create index professional_portfolio_profile_idx on public.professional_portfolio_items(professional_profile_id,visibility,display_order);
create index professional_verifications_provider_idx on public.professional_verifications(provider_account_id,status);
create index professional_verification_documents_verification_idx on public.professional_verification_documents(verification_id);

create or replace function public.provider_account_can_manage_professionals(p_provider_account_id uuid)
returns boolean language sql stable security definer
set search_path = pg_catalog, public
as $$
 select exists (
   select 1
   from public.provider_account_memberships m
   join public.provider_accounts a on a.id=m.provider_account_id
   where m.provider_account_id=p_provider_account_id
     and m.user_id=(select auth.uid())
     and m.active
     and m.role in ('owner','admin','manager')
     and a.provider_type='independent'
 )
$$;
revoke all on function public.provider_account_can_manage_professionals(uuid) from public, anon;
grant execute on function public.provider_account_can_manage_professionals(uuid) to authenticated;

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
   if new.created_by is distinct from auth.uid() then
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
     if new.publication_status='published' and old.publication_status is distinct from 'published' then
       raise exception 'Only the platform review workflow can publish a professional profile';
     end if;
     if new.published_at is distinct from old.published_at then
       raise exception 'published_at is controlled by the platform review workflow';
     end if;
   elsif tg_table_name='professional_portfolio_items' then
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
 return new;
end;
$$;
revoke all on function public.guard_professional_publication_fields() from public, anon;

create or replace function public.guard_verification_document_parent()
returns trigger language plpgsql security definer
set search_path = pg_catalog, public
as $$
begin
 if not exists (
   select 1 from public.professional_verifications v
   where v.id=new.verification_id and v.provider_account_id=new.provider_account_id
 ) then raise exception 'Verification document must belong to the stated provider account'; end if;
 return new;
end;
$$;
revoke all on function public.guard_verification_document_parent() from public, anon, authenticated;

create or replace function public.touch_professional_updated_at()
returns trigger language plpgsql
set search_path = pg_catalog, public
as $$
begin new.updated_at=now(); return new; end;
$$;
revoke all on function public.touch_professional_updated_at() from public, anon;

create trigger professional_profiles_independent_guard before insert or update on public.professional_profiles
for each row execute function public.guard_independent_professional_record();
create trigger independent_services_independent_guard before insert or update on public.independent_services
for each row execute function public.guard_independent_professional_record();
create trigger professional_availability_rules_independent_guard before insert or update on public.professional_availability_rules
for each row execute function public.guard_independent_professional_record();
create trigger professional_availability_exceptions_independent_guard before insert or update on public.professional_availability_exceptions
for each row execute function public.guard_independent_professional_record();
create trigger professional_time_off_independent_guard before insert or update on public.professional_time_off
for each row execute function public.guard_independent_professional_record();
create trigger professional_portfolio_items_independent_guard before insert or update on public.professional_portfolio_items
for each row execute function public.guard_independent_professional_record();
create trigger professional_verifications_independent_guard before insert or update on public.professional_verifications
for each row execute function public.guard_independent_professional_record();
create trigger professional_verification_documents_parent_guard before insert or update on public.professional_verification_documents
for each row execute function public.guard_verification_document_parent();

create trigger professional_profiles_publication_guard before update on public.professional_profiles
for each row execute function public.guard_professional_publication_fields();
create trigger professional_portfolio_moderation_guard before update on public.professional_portfolio_items
for each row execute function public.guard_professional_publication_fields();

do $$
declare t text;
begin
 foreach t in array array[
  'professional_profiles','independent_services','professional_availability_rules',
  'professional_availability_exceptions','professional_time_off','professional_portfolio_items',
  'professional_verifications','professional_verification_documents'
 ] loop
   execute format('create trigger %I_touch_updated_at before update on public.%I for each row execute function public.touch_professional_updated_at()',t,t);
 end loop;
end $$;

alter table public.professional_profiles enable row level security;
alter table public.independent_services enable row level security;
alter table public.professional_availability_rules enable row level security;
alter table public.professional_availability_exceptions enable row level security;
alter table public.professional_time_off enable row level security;
alter table public.professional_portfolio_items enable row level security;
alter table public.professional_verifications enable row level security;
alter table public.professional_verification_documents enable row level security;

grant select,insert,update,delete on public.professional_profiles to authenticated;
grant select,insert,update,delete on public.independent_services to authenticated;
grant select,insert,update,delete on public.professional_availability_rules to authenticated;
grant select,insert,update,delete on public.professional_availability_exceptions to authenticated;
grant select,insert,update,delete on public.professional_time_off to authenticated;
grant select,insert,update,delete on public.professional_portfolio_items to authenticated;
grant select on public.professional_verifications to authenticated;

create policy professional_profiles_member_read on public.professional_profiles
for select to authenticated using (public.provider_account_has_access(provider_account_id));
create policy professional_profiles_self_insert on public.professional_profiles
for insert to authenticated with check (
 user_id=(select auth.uid()) and created_by=(select auth.uid())
 and public.provider_account_has_access(provider_account_id)
);
create policy professional_profiles_self_or_manager_update on public.professional_profiles
for update to authenticated
using (user_id=(select auth.uid()) or public.provider_account_can_manage_professionals(provider_account_id))
with check (public.provider_account_has_access(provider_account_id) and
 (user_id=(select auth.uid()) or public.provider_account_can_manage_professionals(provider_account_id)));
create policy professional_profiles_manager_delete on public.professional_profiles
for delete to authenticated using (public.provider_account_can_manage_professionals(provider_account_id));

create policy independent_services_member_read on public.independent_services
for select to authenticated using (public.provider_account_has_access(provider_account_id));
create policy independent_services_owner_write on public.independent_services
for insert to authenticated with check (
 public.provider_account_can_manage_professionals(provider_account_id)
 or exists(select 1 from public.professional_profiles p where p.id=professional_profile_id
   and p.provider_account_id=provider_account_id and p.user_id=(select auth.uid()))
);
create policy independent_services_owner_update on public.independent_services
for update to authenticated
using (public.provider_account_can_manage_professionals(provider_account_id)
 or exists(select 1 from public.professional_profiles p where p.id=professional_profile_id
   and p.provider_account_id=provider_account_id and p.user_id=(select auth.uid())))
with check (public.provider_account_has_access(provider_account_id));
create policy independent_services_manager_or_owner_delete on public.independent_services
for delete to authenticated using (
 public.provider_account_can_manage_professionals(provider_account_id)
 or exists(select 1 from public.professional_profiles p where p.id=professional_profile_id
   and p.provider_account_id=provider_account_id and p.user_id=(select auth.uid()))
);

create policy professional_availability_rules_member_read on public.professional_availability_rules
for select to authenticated using (public.provider_account_has_access(provider_account_id));
create policy professional_availability_rules_owner_write on public.professional_availability_rules
for insert to authenticated with check (
 public.provider_account_can_manage_professionals(provider_account_id)
 or exists(select 1 from public.professional_profiles p where p.id=professional_profile_id
   and p.provider_account_id=provider_account_id and p.user_id=(select auth.uid()))
);
create policy professional_availability_rules_owner_update on public.professional_availability_rules
for update to authenticated using (
 public.provider_account_can_manage_professionals(provider_account_id)
 or exists(select 1 from public.professional_profiles p where p.id=professional_profile_id
   and p.provider_account_id=provider_account_id and p.user_id=(select auth.uid()))
) with check (public.provider_account_has_access(provider_account_id));
create policy professional_availability_rules_owner_delete on public.professional_availability_rules
for delete to authenticated using (
 public.provider_account_can_manage_professionals(provider_account_id)
 or exists(select 1 from public.professional_profiles p where p.id=professional_profile_id
   and p.provider_account_id=provider_account_id and p.user_id=(select auth.uid()))
);

create policy professional_availability_exceptions_member_read on public.professional_availability_exceptions
for select to authenticated using (public.provider_account_has_access(provider_account_id));
create policy professional_availability_exceptions_owner_write on public.professional_availability_exceptions
for insert to authenticated with check (
 public.provider_account_can_manage_professionals(provider_account_id)
 or exists(select 1 from public.professional_profiles p where p.id=professional_profile_id
   and p.provider_account_id=provider_account_id and p.user_id=(select auth.uid()))
);
create policy professional_availability_exceptions_owner_update on public.professional_availability_exceptions
for update to authenticated using (
 public.provider_account_can_manage_professionals(provider_account_id)
 or exists(select 1 from public.professional_profiles p where p.id=professional_profile_id
   and p.provider_account_id=provider_account_id and p.user_id=(select auth.uid()))
) with check (public.provider_account_has_access(provider_account_id));
create policy professional_availability_exceptions_owner_delete on public.professional_availability_exceptions
for delete to authenticated using (
 public.provider_account_can_manage_professionals(provider_account_id)
 or exists(select 1 from public.professional_profiles p where p.id=professional_profile_id
   and p.provider_account_id=provider_account_id and p.user_id=(select auth.uid()))
);

create policy professional_time_off_member_read on public.professional_time_off
for select to authenticated using (public.provider_account_has_access(provider_account_id));
create policy professional_time_off_owner_insert on public.professional_time_off
for insert to authenticated with check (
 created_by=(select auth.uid()) and (
  public.provider_account_can_manage_professionals(provider_account_id)
  or exists(select 1 from public.professional_profiles p where p.id=professional_profile_id
    and p.provider_account_id=provider_account_id and p.user_id=(select auth.uid()))
 )
);
create policy professional_time_off_manager_update on public.professional_time_off
for update to authenticated using (public.provider_account_can_manage_professionals(provider_account_id))
with check (public.provider_account_can_manage_professionals(provider_account_id));
create policy professional_time_off_owner_or_manager_delete on public.professional_time_off
for delete to authenticated using (
 public.provider_account_can_manage_professionals(provider_account_id)
 or (status='pending' and exists(select 1 from public.professional_profiles p
   where p.id=professional_profile_id and p.provider_account_id=provider_account_id
   and p.user_id=(select auth.uid())))
);

create policy professional_portfolio_member_read on public.professional_portfolio_items
for select to authenticated using (public.provider_account_has_access(provider_account_id));
create policy professional_portfolio_owner_insert on public.professional_portfolio_items
for insert to authenticated with check (
 consent_confirmed and (
  public.provider_account_can_manage_professionals(provider_account_id)
  or exists(select 1 from public.professional_profiles p where p.id=professional_profile_id
    and p.provider_account_id=provider_account_id and p.user_id=(select auth.uid()))
 )
);
create policy professional_portfolio_owner_update on public.professional_portfolio_items
for update to authenticated using (
 public.provider_account_can_manage_professionals(provider_account_id)
 or exists(select 1 from public.professional_profiles p where p.id=professional_profile_id
   and p.provider_account_id=provider_account_id and p.user_id=(select auth.uid()))
) with check (public.provider_account_has_access(provider_account_id) and consent_confirmed);
create policy professional_portfolio_owner_delete on public.professional_portfolio_items
for delete to authenticated using (
 public.provider_account_can_manage_professionals(provider_account_id)
 or exists(select 1 from public.professional_profiles p where p.id=professional_profile_id
   and p.provider_account_id=provider_account_id and p.user_id=(select auth.uid()))
);

create policy professional_verifications_member_read on public.professional_verifications
for select to authenticated using (public.provider_account_has_access(provider_account_id));
-- No authenticated writes or grants for verification outcomes or document metadata.

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values
 ('professional-portfolio','professional-portfolio',false,52428800,
  array['image/jpeg','image/png','image/webp','video/mp4']),
 ('professional-verification','professional-verification',false,15728640,
  array['image/jpeg','image/png','image/webp','application/pdf'])
on conflict (id) do nothing;

create policy professional_portfolio_member_upload on storage.objects
for insert to authenticated with check (
 bucket_id='professional-portfolio'
 and exists (
  select 1 from public.professional_profiles p
  where p.provider_account_id::text=(storage.foldername(name))[1]
    and p.id::text=(storage.foldername(name))[2]
    and (p.user_id=(select auth.uid()) or public.provider_account_can_manage_professionals(p.provider_account_id))
 )
);
create policy professional_portfolio_member_read on storage.objects
for select to authenticated using (
 bucket_id='professional-portfolio'
 and exists (
  select 1 from public.professional_profiles p
  where p.provider_account_id::text=(storage.foldername(name))[1]
    and p.id::text=(storage.foldername(name))[2]
    and public.provider_account_has_access(p.provider_account_id)
 )
);
create policy professional_portfolio_member_update on storage.objects
for update to authenticated
using (
 bucket_id='professional-portfolio'
 and exists (
  select 1 from public.professional_profiles p
  where p.provider_account_id::text=(storage.foldername(name))[1]
    and p.id::text=(storage.foldername(name))[2]
    and (p.user_id=(select auth.uid()) or public.provider_account_can_manage_professionals(p.provider_account_id))
 )
)
with check (
 bucket_id='professional-portfolio'
 and exists (
  select 1 from public.professional_profiles p
  where p.provider_account_id::text=(storage.foldername(name))[1]
    and p.id::text=(storage.foldername(name))[2]
    and (p.user_id=(select auth.uid()) or public.provider_account_can_manage_professionals(p.provider_account_id))
 )
);
create policy professional_portfolio_member_delete on storage.objects
for delete to authenticated using (
 bucket_id='professional-portfolio'
 and exists (
  select 1 from public.professional_profiles p
  where p.provider_account_id::text=(storage.foldername(name))[1]
    and p.id::text=(storage.foldername(name))[2]
    and (p.user_id=(select auth.uid()) or public.provider_account_can_manage_professionals(p.provider_account_id))
 )
);
