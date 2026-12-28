
alter table public.provider_accounts add constraint provider_accounts_id_salon_id_key unique (id, salon_id);
create table public.geo_regions (
 id uuid primary key default gen_random_uuid(), country_code text not null check(country_code ~ '^[A-Z]{2}$'),
 region_type text not null check(region_type in ('country','county','town','neighbourhood')),
 name text not null check(length(btrim(name)) between 1 and 120), slug text not null check(slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
 parent_id uuid references public.geo_regions(id) on delete restrict, active boolean not null default true,
 sort_order integer not null default 100, created_at timestamptz not null default now(),
 unique nulls not distinct(country_code,parent_id,region_type,slug),
 check((region_type='country' and parent_id is null) or (region_type<>'country' and parent_id is not null))
);
create index geo_regions_parent_idx on public.geo_regions(parent_id,region_type,active);
create or replace function public.geo_region_hierarchy_guard()
returns trigger language plpgsql set search_path=pg_catalog,public as $$
declare v_parent_type text; v_parent_country text;
begin
 if new.region_type='country' then
  if new.parent_id is not null then raise exception 'geo_country_cannot_have_parent'; end if; return new;
 end if;
 select region_type,country_code into v_parent_type,v_parent_country from public.geo_regions where id=new.parent_id;
 if not found or v_parent_country<>new.country_code then raise exception 'geo_region_parent_invalid'; end if;
 if (new.region_type='county' and v_parent_type<>'country') or (new.region_type='town' and v_parent_type<>'county') or (new.region_type='neighbourhood' and v_parent_type<>'town') then raise exception 'geo_region_hierarchy_invalid'; end if;
 return new;
end; $$;
create trigger geo_regions_hierarchy_guard before insert or update of region_type,parent_id,country_code on public.geo_regions for each row execute function public.geo_region_hierarchy_guard();
insert into public.geo_regions(country_code,region_type,name,slug) values('KE','country','Kenya','kenya') on conflict do nothing;

create table public.provider_locations (
 id uuid primary key default gen_random_uuid(), provider_account_id uuid not null references public.provider_accounts(id) on delete restrict,
 salon_id uuid, branch_id uuid, location_type text not null check(location_type in ('salon_branch','independent_studio','mobile_base','meeting_point')),
 label text, public_address text, private_address text, region_id uuid references public.geo_regions(id) on delete restrict,
 latitude numeric(9,6), longitude numeric(9,6), geog extensions.geography(Point,4326),
 exact_address_visibility text not null default 'private' check(exact_address_visibility in ('public','confirmed_booking_only','private')),
 is_public boolean not null default false, active boolean not null default true,
 created_by uuid references public.profiles(id) on delete set null,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 unique(provider_account_id,id),
 foreign key(provider_account_id,salon_id) references public.provider_accounts(id,salon_id) on delete restrict,
 foreign key(salon_id,branch_id) references public.salon_branches(salon_id,id) on delete cascade,
 check((location_type='salon_branch' and salon_id is not null and branch_id is not null) or (location_type<>'salon_branch' and salon_id is null and branch_id is null)),
 check((latitude is null and longitude is null) or (latitude is not null and longitude is not null)),
 check(latitude is null or latitude between -90 and 90), check(longitude is null or longitude between -180 and 180),
 check(location_type<>'mobile_base' or exact_address_visibility='private'),
 check(location_type<>'mobile_base' or is_public=false)
);
create unique index provider_locations_one_per_branch_idx on public.provider_locations(branch_id) where branch_id is not null;
create index provider_locations_account_active_idx on public.provider_locations(provider_account_id,active);
create index provider_locations_geog_gist_idx on public.provider_locations using gist(geog);
create or replace function public.provider_location_guard()
returns trigger language plpgsql security definer set search_path=pg_catalog,public,extensions as $$
declare v_provider_type text; v_salon_id uuid;
begin
 select provider_type,salon_id into v_provider_type,v_salon_id from public.provider_accounts where id=new.provider_account_id;
 if not found then raise exception 'provider_account_not_found'; end if;
 if new.location_type='salon_branch' then
  if v_provider_type<>'salon' or v_salon_id is distinct from new.salon_id then raise exception 'salon_branch_location_provider_mismatch'; end if;
 elsif v_provider_type<>'independent' then raise exception 'independent_location_requires_independent_provider'; end if;
 if new.latitude is null then new.geog:=null;
 else new.geog:=extensions.ST_SetSRID(extensions.ST_MakePoint(new.longitude::double precision,new.latitude::double precision),4326)::extensions.geography; end if;
 return new;
end; $$;
create trigger provider_location_guard_trg before insert or update of provider_account_id,salon_id,branch_id,location_type,latitude,longitude,exact_address_visibility,is_public on public.provider_locations for each row execute function public.provider_location_guard();
