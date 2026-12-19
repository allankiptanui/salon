
create table public.provider_service_areas (
 id uuid primary key default gen_random_uuid(),
 provider_account_id uuid not null references public.provider_accounts(id) on delete restrict,
 area_type text not null check(area_type in ('region','radius')),
 region_id uuid references public.geo_regions(id) on delete restrict,
 origin_location_id uuid, radius_meters integer,
 travel_fee_minor bigint check(travel_fee_minor is null or travel_fee_minor>=0),
 currency_code text not null default 'KES' check(currency_code ~ '^[A-Z]{3}$'),
 active boolean not null default true, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 foreign key(provider_account_id,origin_location_id) references public.provider_locations(provider_account_id,id) on delete restrict,
 check((area_type='region' and region_id is not null and origin_location_id is null and radius_meters is null)
  or (area_type='radius' and region_id is null and origin_location_id is not null and radius_meters between 1000 and 100000))
);
create unique index provider_service_areas_region_unique_idx on public.provider_service_areas(provider_account_id,region_id) where area_type='region';
create unique index provider_service_areas_radius_unique_idx on public.provider_service_areas(provider_account_id,origin_location_id,radius_meters) where area_type='radius';
create index provider_service_areas_account_active_idx on public.provider_service_areas(provider_account_id,active);

create or replace function public.provider_service_area_guard()
returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_region_type text; v_location_geog extensions.geography;
begin
 if new.area_type='region' then
  select region_type into v_region_type from public.geo_regions where id=new.region_id and active;
  if not found or v_region_type='country' then raise exception 'provider_service_area_region_invalid'; end if;
 else
  select geog into v_location_geog from public.provider_locations
  where id=new.origin_location_id and provider_account_id=new.provider_account_id and active;
  if not found or v_location_geog is null then raise exception 'provider_service_area_origin_requires_active_geocoded_location'; end if;
 end if;
 return new;
end;
$$;
create trigger provider_service_area_guard_trg
before insert or update of provider_account_id,area_type,region_id,origin_location_id,radius_meters
on public.provider_service_areas for each row execute function public.provider_service_area_guard();

create or replace function public.provider_account_has_access(p_provider_account_id uuid)
returns boolean language sql stable security definer set search_path=pg_catalog,public,auth as $$
 select exists(select 1 from public.provider_accounts pa where pa.id=p_provider_account_id and (
  (pa.provider_type='salon' and public.provider_account_is_salon_member(pa.salon_id))
  or (pa.provider_type='independent' and public.provider_account_is_member(pa.id))
 ));
$$;

create or replace function public.create_salon_branch_provider_location()
returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_provider_account_id uuid;
begin
 select id into v_provider_account_id from public.provider_accounts where provider_type='salon' and salon_id=new.salon_id;
 if v_provider_account_id is null then raise exception 'salon_provider_account_missing'; end if;
 insert into public.provider_locations(provider_account_id,salon_id,branch_id,location_type,exact_address_visibility,is_public)
 values(v_provider_account_id,new.salon_id,new.id,'salon_branch','public',true) on conflict do nothing;
 return new;
end;
$$;
create trigger salon_branches_create_provider_location_trg
after insert on public.salon_branches for each row execute function public.create_salon_branch_provider_location();

insert into public.provider_locations(provider_account_id,salon_id,branch_id,location_type,exact_address_visibility,is_public)
select pa.id,b.salon_id,b.id,'salon_branch','public',true
from public.salon_branches b join public.provider_accounts pa on pa.provider_type='salon' and pa.salon_id=b.salon_id
on conflict do nothing;

alter table public.geo_regions enable row level security;
alter table public.provider_locations enable row level security;
alter table public.provider_service_areas enable row level security;
revoke all on public.geo_regions,public.provider_locations,public.provider_service_areas from anon,authenticated;
grant select on public.geo_regions to anon,authenticated;
grant select on public.provider_locations,public.provider_service_areas to authenticated;
grant all on public.geo_regions,public.provider_locations,public.provider_service_areas to service_role;
create policy geo_regions_public_read on public.geo_regions for select to anon,authenticated using(active);
create policy provider_locations_member_read on public.provider_locations for select to authenticated using(public.provider_account_has_access(provider_account_id));
create policy provider_service_areas_member_read on public.provider_service_areas for select to authenticated using(public.provider_account_has_access(provider_account_id));
revoke all on function public.provider_account_has_access(uuid) from public,anon;
grant execute on function public.provider_account_has_access(uuid) to authenticated,service_role;
