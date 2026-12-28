-- Minimal PostgreSQL fixture for exercising the Marketplace ACL migration.
-- It intentionally defines signatures only; application function bodies are not run here.
create role anon nologin;
create role authenticated nologin;
create role service_role nologin;

create schema private;

create function public.search_independent_marketplace_discovery(text,text,double precision,double precision,integer,bigint,bigint,text,text,integer,integer) returns integer language sql as 'select 1';
create function public.search_independent_marketplace_nearby(text,text,uuid,double precision,double precision,integer,bigint,bigint,integer,integer) returns integer language sql as 'select 1';
create function public.search_independent_marketplace(text,text,uuid,bigint,bigint,integer,integer) returns integer language sql as 'select 1';
create function public.filter_independent_marketplace_available_services(date,uuid[]) returns integer language sql as 'select 1';
create function public.preview_independent_marketplace_service_slots(date,uuid[]) returns integer language sql as 'select 1';
create function public.get_independent_professional_public_profile(uuid) returns integer language sql as 'select 1';
create function public.get_independent_professional_booking_options(uuid) returns integer language sql as 'select 1';
create function public.get_independent_professional_reputation(uuid) returns integer language sql as 'select 1';
create function public.get_independent_professional_reputations(uuid[]) returns integer language sql as 'select 1';

create function private.search_independent_marketplace_nearby(text,text,uuid,double precision,double precision,integer,bigint,bigint,integer,integer) returns integer language sql as 'select 1';
create function private.search_independent_marketplace(text,text,uuid,bigint,bigint,integer,integer) returns integer language sql as 'select 1';
create function private.get_independent_professional_public_profile(uuid) returns integer language sql as 'select 1';
create function private.get_independent_professional_booking_options(uuid) returns integer language sql as 'select 1';
create function private.get_independent_professional_reputation(uuid) returns integer language sql as 'select 1';
create function private.get_independent_professional_reputations(uuid[]) returns integer language sql as 'select 1';
