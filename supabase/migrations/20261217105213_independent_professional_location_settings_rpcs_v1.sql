
create or replace function private.can_manage_independent_provider_settings(p_provider_account_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.provider_accounts pa
    where pa.id = p_provider_account_id
      and pa.provider_type = 'independent'
      and pa.status = 'active'
      and (
        private.provider_account_can_manage_professionals(pa.id)
        or exists (
          select 1
          from public.professional_profiles pp
          join public.profiles pr on pr.id = pp.user_id
          where pp.provider_account_id = pa.id
            and pp.user_id = (select auth.uid())
            and pr.suspended_at is null
            and pr.deleted_at is null
        )
      )
  );
$$;

create or replace function private.save_independent_provider_location(
  p_provider_account_id uuid,
  p_location_id uuid,
  p_location_type text,
  p_label text,
  p_public_address text,
  p_private_address text,
  p_region_id uuid,
  p_latitude numeric,
  p_longitude numeric,
  p_exact_address_visibility text,
  p_is_public boolean
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare v_id uuid;
begin
  if (select auth.uid()) is null then raise exception 'authentication_required'; end if;
  if not private.can_manage_independent_provider_settings(p_provider_account_id) then
    raise exception 'provider_settings_access_denied';
  end if;
  if p_location_type not in ('independent_studio','mobile_base','meeting_point') then
    raise exception 'invalid_independent_location_type';
  end if;
  if p_location_type = 'mobile_base' and
     (coalesce(p_exact_address_visibility,'private') <> 'private' or coalesce(p_is_public,false)) then
    raise exception 'mobile_base_must_remain_private';
  end if;
  if p_location_type <> 'mobile_base' and p_exact_address_visibility not in ('public','confirmed_booking_only','private') then
    raise exception 'invalid_address_visibility';
  end if;
  if (p_latitude is null) <> (p_longitude is null) then
    raise exception 'latitude_and_longitude_must_be_provided_together';
  end if;

  if p_location_id is null then
    insert into public.provider_locations (
      provider_account_id, location_type, label, public_address, private_address,
      region_id, latitude, longitude, exact_address_visibility, is_public,
      active, created_by
    ) values (
      p_provider_account_id, p_location_type, nullif(btrim(p_label), ''),
      nullif(btrim(p_public_address), ''), nullif(btrim(p_private_address), ''),
      p_region_id, p_latitude, p_longitude,
      case when p_location_type='mobile_base' then 'private' else p_exact_address_visibility end,
      case when p_location_type='mobile_base' then false else coalesce(p_is_public,false) end,
      true, (select auth.uid())
    ) returning id into v_id;
  else
    update public.provider_locations
    set location_type = p_location_type,
        label = nullif(btrim(p_label), ''),
        public_address = nullif(btrim(p_public_address), ''),
        private_address = nullif(btrim(p_private_address), ''),
        region_id = p_region_id,
        latitude = p_latitude,
        longitude = p_longitude,
        exact_address_visibility = case when p_location_type='mobile_base' then 'private' else p_exact_address_visibility end,
        is_public = case when p_location_type='mobile_base' then false else coalesce(p_is_public,false) end,
        updated_at = now()
    where id = p_location_id
      and provider_account_id = p_provider_account_id
      and salon_id is null and branch_id is null
    returning id into v_id;
    if v_id is null then raise exception 'provider_location_not_found'; end if;
  end if;
  return v_id;
end;
$$;

create or replace function private.set_independent_provider_location_active(
  p_provider_account_id uuid, p_location_id uuid, p_active boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then raise exception 'authentication_required'; end if;
  if not private.can_manage_independent_provider_settings(p_provider_account_id) then
    raise exception 'provider_settings_access_denied';
  end if;
  update public.provider_locations
  set active = p_active, updated_at = now()
  where id = p_location_id
    and provider_account_id = p_provider_account_id
    and salon_id is null and branch_id is null
    and location_type in ('independent_studio','mobile_base','meeting_point');
  if not found then raise exception 'provider_location_not_found'; end if;
end;
$$;

create or replace function private.save_independent_provider_service_area(
  p_provider_account_id uuid,
  p_service_area_id uuid,
  p_area_type text,
  p_region_id uuid,
  p_origin_location_id uuid,
  p_radius_meters integer,
  p_travel_fee_minor bigint,
  p_currency_code text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare v_id uuid; v_currency text;
begin
  if (select auth.uid()) is null then raise exception 'authentication_required'; end if;
  if not private.can_manage_independent_provider_settings(p_provider_account_id) then
    raise exception 'provider_settings_access_denied';
  end if;
  if p_area_type not in ('region','radius') then raise exception 'invalid_service_area_type'; end if;
  if p_travel_fee_minor is not null and p_travel_fee_minor < 0 then raise exception 'invalid_travel_fee'; end if;
  v_currency := upper(coalesce(nullif(btrim(p_currency_code),''),'KES'));
  if v_currency !~ '^[A-Z]{3}$' then raise exception 'invalid_currency_code'; end if;
  if p_area_type='region' and (p_region_id is null or p_origin_location_id is not null or p_radius_meters is not null) then
    raise exception 'invalid_region_service_area_parameters';
  end if;
  if p_area_type='radius' and (p_region_id is not null or p_origin_location_id is null or p_radius_meters not between 1000 and 100000) then
    raise exception 'invalid_radius_service_area_parameters';
  end if;

  if p_service_area_id is null then
    insert into public.provider_service_areas (
      provider_account_id, area_type, region_id, origin_location_id,
      radius_meters, travel_fee_minor, currency_code, active
    ) values (
      p_provider_account_id, p_area_type, p_region_id, p_origin_location_id,
      p_radius_meters, p_travel_fee_minor, v_currency, true
    ) returning id into v_id;
  else
    update public.provider_service_areas
    set area_type=p_area_type, region_id=p_region_id,
        origin_location_id=p_origin_location_id, radius_meters=p_radius_meters,
        travel_fee_minor=p_travel_fee_minor, currency_code=v_currency,
        updated_at=now()
    where id=p_service_area_id and provider_account_id=p_provider_account_id
    returning id into v_id;
    if v_id is null then raise exception 'provider_service_area_not_found'; end if;
  end if;
  return v_id;
end;
$$;

create or replace function private.set_independent_provider_service_area_active(
  p_provider_account_id uuid, p_service_area_id uuid, p_active boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then raise exception 'authentication_required'; end if;
  if not private.can_manage_independent_provider_settings(p_provider_account_id) then
    raise exception 'provider_settings_access_denied';
  end if;
  update public.provider_service_areas
  set active=p_active, updated_at=now()
  where id=p_service_area_id and provider_account_id=p_provider_account_id;
  if not found then raise exception 'provider_service_area_not_found'; end if;
end;
$$;

revoke all on function private.can_manage_independent_provider_settings(uuid) from public, anon, authenticated;
revoke all on function private.save_independent_provider_location(uuid,uuid,text,text,text,text,uuid,numeric,numeric,text,boolean) from public, anon, authenticated;
revoke all on function private.set_independent_provider_location_active(uuid,uuid,boolean) from public, anon, authenticated;
revoke all on function private.save_independent_provider_service_area(uuid,uuid,text,uuid,uuid,integer,bigint,text) from public, anon, authenticated;
revoke all on function private.set_independent_provider_service_area_active(uuid,uuid,boolean) from public, anon, authenticated;

grant execute on function private.can_manage_independent_provider_settings(uuid) to authenticated;
grant execute on function private.save_independent_provider_location(uuid,uuid,text,text,text,text,uuid,numeric,numeric,text,boolean) to authenticated;
grant execute on function private.set_independent_provider_location_active(uuid,uuid,boolean) to authenticated;
grant execute on function private.save_independent_provider_service_area(uuid,uuid,text,uuid,uuid,integer,bigint,text) to authenticated;
grant execute on function private.set_independent_provider_service_area_active(uuid,uuid,boolean) to authenticated;

create or replace function public.save_independent_provider_location(
  p_provider_account_id uuid, p_location_id uuid, p_location_type text,
  p_label text, p_public_address text, p_private_address text, p_region_id uuid,
  p_latitude numeric, p_longitude numeric, p_exact_address_visibility text,
  p_is_public boolean
)
returns uuid language sql security invoker set search_path=''
as $$ select private.save_independent_provider_location(
  p_provider_account_id,p_location_id,p_location_type,p_label,p_public_address,
  p_private_address,p_region_id,p_latitude,p_longitude,p_exact_address_visibility,p_is_public
); $$;

create or replace function public.set_independent_provider_location_active(
  p_provider_account_id uuid, p_location_id uuid, p_active boolean
)
returns void language sql security invoker set search_path=''
as $$ select private.set_independent_provider_location_active(p_provider_account_id,p_location_id,p_active); $$;

create or replace function public.save_independent_provider_service_area(
  p_provider_account_id uuid, p_service_area_id uuid, p_area_type text,
  p_region_id uuid, p_origin_location_id uuid, p_radius_meters integer,
  p_travel_fee_minor bigint, p_currency_code text
)
returns uuid language sql security invoker set search_path=''
as $$ select private.save_independent_provider_service_area(
  p_provider_account_id,p_service_area_id,p_area_type,p_region_id,p_origin_location_id,
  p_radius_meters,p_travel_fee_minor,p_currency_code
); $$;

create or replace function public.set_independent_provider_service_area_active(
  p_provider_account_id uuid, p_service_area_id uuid, p_active boolean
)
returns void language sql security invoker set search_path=''
as $$ select private.set_independent_provider_service_area_active(p_provider_account_id,p_service_area_id,p_active); $$;

revoke all on function public.save_independent_provider_location(uuid,uuid,text,text,text,text,uuid,numeric,numeric,text,boolean) from public, anon;
revoke all on function public.set_independent_provider_location_active(uuid,uuid,boolean) from public, anon;
revoke all on function public.save_independent_provider_service_area(uuid,uuid,text,uuid,uuid,integer,bigint,text) from public, anon;
revoke all on function public.set_independent_provider_service_area_active(uuid,uuid,boolean) from public, anon;
grant execute on function public.save_independent_provider_location(uuid,uuid,text,text,text,text,uuid,numeric,numeric,text,boolean) to authenticated;
grant execute on function public.set_independent_provider_location_active(uuid,uuid,boolean) to authenticated;
grant execute on function public.save_independent_provider_service_area(uuid,uuid,text,uuid,uuid,integer,bigint,text) to authenticated;
grant execute on function public.set_independent_provider_service_area_active(uuid,uuid,boolean) to authenticated;
