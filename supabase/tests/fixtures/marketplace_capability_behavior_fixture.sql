-- Disposable PostgreSQL fixture. Applies production capability, moderation RPC and RLS migrations unchanged.
create extension if not exists pgcrypto;
do $$ begin
 if not exists(select 1 from pg_roles where rolname='anon') then create role anon nologin; end if;
 if not exists(select 1 from pg_roles where rolname='authenticated') then create role authenticated nologin; end if;
 if not exists(select 1 from pg_roles where rolname='service_role') then create role service_role nologin bypassrls; end if;
end $$;
create schema auth;
create schema private;
create table auth.users(id uuid primary key);
create table public.profiles(id uuid primary key, role text not null default 'customer', suspended_at timestamptz, deleted_at timestamptz);
create table public.platform_owner_principals(user_id uuid primary key references public.profiles(id));
create table public.provider_accounts(id uuid primary key, owner_user_id uuid not null references public.profiles(id), provider_type text not null default 'independent');
create table public.provider_account_memberships(
 provider_account_id uuid not null references public.provider_accounts(id),
 user_id uuid not null references public.profiles(id),
 active boolean not null default true,
 role text not null check (role in ('owner','admin','manager','member')),
 primary key(provider_account_id,user_id)
);
create table public.professional_profiles(
 id uuid primary key, user_id uuid not null, provider_account_id uuid not null,
 display_name text not null, publication_status text not null, discoverable boolean not null default false,
 submitted_at timestamptz, published_at timestamptz, reviewed_by uuid, reviewed_at timestamptz, rejection_reason text
);
create table public.professional_portfolio_items(
 id uuid primary key, professional_profile_id uuid not null, provider_account_id uuid not null,
 title text not null, description text, media_path text, media_kind text,
 moderation_status text not null, visibility text not null, reviewed_by uuid, reviewed_at timestamptz,
 moderation_note text, created_at timestamptz not null default now()
);
create table public.professional_verifications(
 id uuid primary key, professional_profile_id uuid not null, provider_account_id uuid not null,
 verification_type text not null, status text not null, submitted_at timestamptz,
 reviewed_by uuid, reviewed_at timestamptz, reviewer_note text, expires_at timestamptz
);
create table public.professional_verification_documents(
 id uuid primary key, verification_id uuid not null, provider_account_id uuid not null,
 uploaded_by uuid not null, storage_path text not null
);
create table public.professional_applications(
 id uuid primary key, professional_profile_id uuid, provider_account_id uuid not null, user_id uuid not null,
 application_status text not null, reviewed_at timestamptz, reviewed_by uuid, reviewer_note text, updated_at timestamptz
);
create table public.professional_application_events(
 id bigint generated always as identity primary key, application_id uuid not null, actor_user_id uuid,
 event_type text not null, from_status text, to_status text, event_data jsonb not null default '{}'::jsonb
);
create table public.independent_appointment_reviews(
 id uuid primary key, appointment_id uuid not null, professional_profile_id uuid not null,
 customer_id uuid not null, rating smallint not null, comment text, status text not null,
 moderation_reason text, moderated_by uuid, moderated_at timestamptz, updated_at timestamptz,
 created_at timestamptz not null default now()
);
create table public.independent_appointment_review_events(
 id bigint generated always as identity primary key, review_id uuid not null, appointment_id uuid not null,
 professional_profile_id uuid not null, actor_id uuid not null, event_type text not null,
 from_status text, to_status text, reason text
);
create table public.professional_moderation_events(
 id bigint generated always as identity primary key, provider_account_id uuid not null,
 professional_profile_id uuid, entity_type text not null, entity_id uuid not null,
 event_type text not null, from_status text, to_status text, actor_id uuid, reason text,
 metadata jsonb not null default '{}'::jsonb, created_at timestamptz not null default now()
);
create or replace function auth.uid() returns uuid language sql stable as $$
 select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
$$;
create or replace function auth.jwt() returns jsonb language sql stable as $$
 select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb
$$;
create or replace function public.is_platform_owner(p_user_id uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.platform_owner_principals where user_id=p_user_id)
$$;

create or replace function private.professional_verification_has_documents(p_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.professional_verification_documents where verification_id=p_id)
$$;
create or replace function public.provider_account_has_access(p_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.provider_accounts where id=p_id and owner_user_id=(select auth.uid()))
$$;
create or replace function private.provider_account_can_manage_professionals(p_provider_account_id uuid)
returns boolean language sql stable security definer
set search_path = pg_catalog, public
as $provider_helper$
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
$provider_helper$;
create or replace function private.is_active_profile()
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.profiles where id=(select auth.uid()) and suspended_at is null and deleted_at is null)
$$;
grant usage on schema public,auth,private to anon,authenticated,service_role;
grant execute on function auth.uid(),auth.jwt(),public.is_platform_owner(uuid) to public;
grant execute on function public.provider_account_has_access(uuid),
 private.provider_account_can_manage_professionals(uuid),private.is_active_profile(),
 private.professional_verification_has_documents(uuid) to authenticated;
alter table public.professional_profiles enable row level security;
alter table public.professional_portfolio_items enable row level security;
alter table public.professional_verifications enable row level security;
alter table public.professional_moderation_events enable row level security;
alter table public.independent_appointment_reviews enable row level security;
grant select,update on public.professional_profiles,public.professional_portfolio_items,public.professional_verifications to authenticated;
grant select on public.professional_moderation_events,public.independent_appointment_reviews to authenticated;
grant update on public.professional_profiles,public.professional_portfolio_items,public.professional_verifications to service_role;
\ir ../../migrations/20261223100000_platform_capability_grants_foundation_v1.sql
\ir ../../migrations/20261223101000_platform_security_audit_foundation_v1.sql
\ir ../../migrations/20261223102000_platform_capability_authorization_v1.sql
-- The production moderation-capability migration updates ACLs on these public
-- invoker wrappers. Define their signatures first, then delegate to the production
-- private moderation functions after that migration has replaced those functions.
create function public.get_independent_review_moderation_queue(p_limit integer default 50)
returns table(review_id uuid,appointment_id uuid,professional_profile_id uuid,professional_name text,
 customer_id uuid,rating smallint,comment text,created_at timestamptz)
language sql stable security invoker as $wrapper$ select null::uuid,null::uuid,null::uuid,null::text,null::uuid,null::smallint,null::text,null::timestamptz where false $wrapper$;
create function public.moderate_independent_appointment_review(p_review_id uuid,p_decision text,p_reason text default null)
returns void language plpgsql security invoker as $wrapper$ begin return; end $wrapper$;
\ir ../../migrations/20261223103000_marketplace_moderation_capability_v1.sql
create or replace function public.get_independent_review_moderation_queue(p_limit integer default 50)
returns table(review_id uuid,appointment_id uuid,professional_profile_id uuid,professional_name text,
 customer_id uuid,rating smallint,comment text,created_at timestamptz)
language sql stable security invoker set search_path='' as $wrapper$ select * from private.get_independent_review_moderation_queue(p_limit) $wrapper$;
create or replace function public.moderate_independent_appointment_review(p_review_id uuid,p_decision text,p_reason text default null)
returns void language sql security invoker set search_path='' as $wrapper$ select private.moderate_independent_appointment_review(p_review_id,p_decision,p_reason) $wrapper$;

\ir ../../migrations/20261223104000_marketplace_moderation_rls_capability_v1.sql
create trigger fixture_profile_guard before insert or update on public.professional_profiles
for each row execute function public.guard_professional_publication_fields();
create trigger fixture_portfolio_guard before insert or update on public.professional_portfolio_items
for each row execute function public.guard_professional_publication_fields();
create trigger fixture_verification_guard before insert or update on public.professional_verifications
for each row execute function public.guard_professional_verification_workflow();
create trigger fixture_portfolio_content_guard before update on public.professional_portfolio_items
for each row execute function private.guard_approved_portfolio_content_immutable();

insert into public.profiles(id,role) values
 ('00000000-0000-0000-0000-000000000001','admin'),
 ('00000000-0000-0000-0000-000000000002','customer'),
 ('00000000-0000-0000-0000-000000000003','admin'),
 ('00000000-0000-0000-0000-000000000004','customer'),
 ('00000000-0000-0000-0000-000000000005','customer'),
 ('00000000-0000-0000-0000-000000000006','customer');
insert into auth.users select id from public.profiles;
insert into public.platform_owner_principals values('00000000-0000-0000-0000-000000000003');
insert into public.provider_accounts values('10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000004','independent');
insert into public.provider_account_memberships(provider_account_id,user_id,active,role)
values('10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000004',true,'owner');
insert into public.professional_profiles(id,user_id,provider_account_id,display_name,publication_status) values
 ('20000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000004','10000000-0000-0000-0000-000000000001','Application Review','pending_review'),
 ('20000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000004','10000000-0000-0000-0000-000000000001','Direct Publication','pending_review');
insert into public.professional_portfolio_items(id,professional_profile_id,provider_account_id,title,moderation_status,visibility)
values('30000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000001','Pending item','pending','hidden');
insert into public.professional_verifications(id,professional_profile_id,provider_account_id,verification_type,status)
values('40000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000001','identity','not_submitted');
insert into public.professional_verification_documents values
 ('41000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000004','synthetic/provider/profile/verification/document.pdf');
insert into public.professional_applications(id,professional_profile_id,provider_account_id,user_id,application_status)
values('50000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000004','submitted');
insert into public.independent_appointment_reviews(id,appointment_id,professional_profile_id,customer_id,rating,comment,status) values
 ('60000000-0000-0000-0000-000000000001','61000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000004',5,'Synthetic review one','pending_review'),
 ('60000000-0000-0000-0000-000000000002','61000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000004',4,'Synthetic review two','pending_review');
insert into public.professional_moderation_events(provider_account_id,professional_profile_id,entity_type,entity_id,event_type,from_status,to_status,actor_id,reason)
values('10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000002','professional_profile','20000000-0000-0000-0000-000000000002','fixture.seeded','draft','pending_review','00000000-0000-0000-0000-000000000004','synthetic event');
