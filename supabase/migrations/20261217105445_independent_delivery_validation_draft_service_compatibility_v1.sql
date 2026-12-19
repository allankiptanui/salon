
create or replace function private.validate_independent_service_delivery_modes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare v_has_studio boolean; v_has_mobile boolean;
begin
  if new.delivery_modes is null
     or cardinality(new.delivery_modes) < 1
     or cardinality(new.delivery_modes) > 2
     or not (new.delivery_modes <@ array['studio','mobile']::text[]) then
    raise exception 'invalid_delivery_modes';
  end if;

  -- Draft and inactive services may be configured before delivery locations exist.
  if not new.active or new.publication_status <> 'published' then
    return new;
  end if;

  if 'studio' = any(new.delivery_modes) then
    select exists (
      select 1 from public.provider_locations l
      where l.provider_account_id=new.provider_account_id and l.active
        and l.location_type in ('independent_studio','meeting_point')
    ) into v_has_studio;
    if not v_has_studio then raise exception 'studio_delivery_requires_active_studio_or_meeting_point'; end if;
  end if;

  if 'mobile' = any(new.delivery_modes) then
    select exists (
      select 1 from public.provider_service_areas a
      where a.provider_account_id=new.provider_account_id and a.active
        and (a.travel_fee_minor is null or a.currency_code=new.currency_code)
    ) into v_has_mobile;
    if not v_has_mobile then raise exception 'mobile_delivery_requires_active_service_area_with_matching_currency'; end if;
  end if;
  return new;
end;
$$;
