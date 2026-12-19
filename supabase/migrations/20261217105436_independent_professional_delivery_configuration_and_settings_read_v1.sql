
create or replace function private.validate_independent_service_delivery_modes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_has_studio boolean;
  v_has_mobile boolean;
begin
  if new.delivery_modes is null
     or cardinality(new.delivery_modes) < 1
     or cardinality(new.delivery_modes) > 2
     or not (new.delivery_modes <@ array['studio','mobile']::text[]) then
    raise exception 'invalid_delivery_modes';
  end if;

  if 'studio' = any(new.delivery_modes) then
    select exists (
      select 1 from public.provider_locations l
      where l.provider_account_id=new.provider_account_id
        and l.active
        and l.location_type in ('independent_studio','meeting_point')
    ) into v_has_studio;
    if not v_has_studio then
      raise exception 'studio_delivery_requires_active_studio_or_meeting_point';
    end if;
  end if;

  if 'mobile' = any(new.delivery_modes) then
    select exists (
      select 1 from public.provider_service_areas a
      where a.provider_account_id=new.provider_account_id
        and a.active
        and (a.travel_fee_minor is null or a.currency_code=new.currency_code)
    ) into v_has_mobile;
    if not v_has_mobile then
      raise exception 'mobile_delivery_requires_active_service_area_with_matching_currency';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists independent_service_delivery_configuration_guard on public.independent_services;
create trigger independent_service_delivery_configuration_guard
before insert or update of delivery_modes, provider_account_id, currency_code, active, publication_status
on public.independent_services
for each row execute function private.validate_independent_service_delivery_modes();

create or replace function private.set_independent_service_delivery_modes(
  p_provider_account_id uuid,
  p_service_id uuid,
  p_delivery_modes text[]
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
  if p_delivery_modes is null
     or cardinality(p_delivery_modes) < 1
     or cardinality(p_delivery_modes) > 2
     or not (p_delivery_modes <@ array['studio','mobile']::text[]) then
    raise exception 'invalid_delivery_modes';
  end if;

  update public.independent_services
  set delivery_modes=p_delivery_modes, updated_at=now()
  where id=p_service_id and provider_account_id=p_provider_account_id;
  if not found then raise exception 'independent_service_not_found'; end if;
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
declare v_location_type text;
begin
  if (select auth.uid()) is null then raise exception 'authentication_required'; end if;
  if not private.can_manage_independent_provider_settings(p_provider_account_id) then
    raise exception 'provider_settings_access_denied';
  end if;
  select location_type into v_location_type
  from public.provider_locations
  where id=p_location_id and provider_account_id=p_provider_account_id
    and salon_id is null and branch_id is null;
  if not found then raise exception 'provider_location_not_found'; end if;

  if not p_active and v_location_type in ('independent_studio','meeting_point')
     and exists (
       select 1 from public.independent_services s
       where s.provider_account_id=p_provider_account_id
         and s.active and s.publication_status='published'
         and 'studio'=any(s.delivery_modes)
         and not exists (
           select 1 from public.provider_locations l
           where l.provider_account_id=p_provider_account_id and l.active
             and l.id<>p_location_id
             and l.location_type in ('independent_studio','meeting_point')
         )
     ) then
    raise exception 'cannot_deactivate_last_studio_location_used_by_published_services';
  end if;

  update public.provider_locations set active=p_active,updated_at=now()
  where id=p_location_id and provider_account_id=p_provider_account_id;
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

  if not p_active and exists (
    select 1 from public.independent_services s
    where s.provider_account_id=p_provider_account_id
      and s.active and s.publication_status='published'
      and 'mobile'=any(s.delivery_modes)
      and not exists (
        select 1 from public.provider_service_areas a
        where a.provider_account_id=p_provider_account_id
          and a.active and a.id<>p_service_area_id
          and (a.travel_fee_minor is null or a.currency_code=s.currency_code)
      )
  ) then
    raise exception 'cannot_deactivate_last_mobile_service_area_used_by_published_services';
  end if;

  update public.provider_service_areas set active=p_active,updated_at=now()
  where id=p_service_area_id and provider_account_id=p_provider_account_id;
  if not found then raise exception 'provider_service_area_not_found'; end if;
end;
$$;

create or replace function private.get_independent_provider_location_settings(p_provider_account_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare v_result jsonb;
begin
  if (select auth.uid()) is null then raise exception 'authentication_required'; end if;
  if not private.can_manage_independent_provider_settings(p_provider_account_id) then
    raise exception 'provider_settings_access_denied';
  end if;

  select jsonb_build_object(
    'provider_account_id',p_provider_account_id,
    'locations',coalesce((
      select jsonb_agg(jsonb_build_object(
        'id',l.id,'location_type',l.location_type,'label',l.label,
        'public_address',l.public_address,'private_address',l.private_address,
        'region_id',l.region_id,'latitude',l.latitude,'longitude',l.longitude,
        'exact_address_visibility',l.exact_address_visibility,
        'is_public',l.is_public,'active',l.active
      ) order by l.created_at)
      from public.provider_locations l
      where l.provider_account_id=p_provider_account_id
        and l.salon_id is null and l.branch_id is null
        and l.location_type in ('independent_studio','mobile_base','meeting_point')
    ),'[]'::jsonb),
    'service_areas',coalesce((
      select jsonb_agg(jsonb_build_object(
        'id',a.id,'area_type',a.area_type,'region_id',a.region_id,
        'origin_location_id',a.origin_location_id,'radius_meters',a.radius_meters,
        'travel_fee_minor',a.travel_fee_minor,'currency_code',a.currency_code,
        'active',a.active
      ) order by a.created_at)
      from public.provider_service_areas a
      where a.provider_account_id=p_provider_account_id
    ),'[]'::jsonb),
    'services',coalesce((
      select jsonb_agg(jsonb_build_object(
        'id',s.id,'professional_profile_id',s.professional_profile_id,
        'name',s.name,'currency_code',s.currency_code,
        'active',s.active,'publication_status',s.publication_status,
        'delivery_modes',s.delivery_modes
      ) order by s.created_at)
      from public.independent_services s
      where s.provider_account_id=p_provider_account_id
    ),'[]'::jsonb)
  ) into v_result;
  return v_result;
end;
$$;

revoke all on function private.validate_independent_service_delivery_modes() from public,anon,authenticated;
revoke all on function private.set_independent_service_delivery_modes(uuid,uuid,text[]) from public,anon,authenticated;
revoke all on function private.get_independent_provider_location_settings(uuid) from public,anon,authenticated;
grant execute on function private.set_independent_service_delivery_modes(uuid,uuid,text[]) to authenticated;
grant execute on function private.get_independent_provider_location_settings(uuid) to authenticated;

create or replace function public.set_independent_service_delivery_modes(
  p_provider_account_id uuid,p_service_id uuid,p_delivery_modes text[]
)
returns void language sql security invoker set search_path=''
as $$ select private.set_independent_service_delivery_modes(p_provider_account_id,p_service_id,p_delivery_modes); $$;

create or replace function public.get_independent_provider_location_settings(p_provider_account_id uuid)
returns jsonb language sql stable security invoker set search_path=''
as $$ select private.get_independent_provider_location_settings(p_provider_account_id); $$;

revoke all on function public.set_independent_service_delivery_modes(uuid,uuid,text[]) from public,anon;
revoke all on function public.get_independent_provider_location_settings(uuid) from public,anon;
grant execute on function public.set_independent_service_delivery_modes(uuid,uuid,text[]) to authenticated;
grant execute on function public.get_independent_provider_location_settings(uuid) to authenticated;
