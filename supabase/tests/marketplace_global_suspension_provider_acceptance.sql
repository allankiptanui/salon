-- Marketplace public discovery and booking must exclude globally
-- suspended/deleted professional owners. Structural assertions are complemented
-- by authenticated/anonymous behavioral fixtures in disposable DB acceptance.

do $$
declare
  v_definition text;
begin
  v_definition := pg_get_functiondef(
    'private.get_independent_professional_public_profile(uuid)'::regprocedure
  );
  if v_definition not ilike '%owner_profile.suspended_at is null%'
     or v_definition not ilike '%owner_profile.deleted_at is null%' then
    raise exception 'public_professional_profile_owner_active_guard_missing';
  end if;

  v_definition := pg_get_functiondef(
    'public.filter_independent_marketplace_available_services(date,uuid[])'::regprocedure
  );
  if v_definition not ilike '%owner_profile.suspended_at is null%'
     or v_definition not ilike '%owner_profile.deleted_at is null%' then
    raise exception 'marketplace_service_discovery_owner_active_guard_missing';
  end if;

  v_definition := pg_get_functiondef(
    'public.preview_independent_marketplace_service_slots(date,uuid[])'::regprocedure
  );
  if v_definition not ilike '%owner_profile.suspended_at is null%'
     or v_definition not ilike '%owner_profile.deleted_at is null%' then
    raise exception 'marketplace_slot_preview_owner_active_guard_missing';
  end if;

  v_definition := pg_get_functiondef(
    'private.search_independent_marketplace_nearby(text,text,uuid,double precision,double precision,integer,bigint,bigint,integer,integer)'::regprocedure
  );
  if v_definition not ilike '%owner_profile.suspended_at is null%'
     or v_definition not ilike '%owner_profile.deleted_at is null%' then
    raise exception 'marketplace_search_owner_active_guard_missing';
  end if;

  v_definition := pg_get_functiondef(
    'private.compute_independent_booking_slots_core(uuid,uuid,date,boolean)'::regprocedure
  );
  if v_definition not ilike '%owner_profile.suspended_at is null%'
     or v_definition not ilike '%owner_profile.deleted_at is null%' then
    raise exception 'marketplace_slot_core_owner_active_guard_missing';
  end if;

  v_definition := pg_get_functiondef(
    'private.confirm_independent_booking_v2(uuid,text,text,uuid,uuid,text,numeric,numeric,text)'::regprocedure
  );
  if v_definition not ilike '%owner_profile.suspended_at is null%'
     or v_definition not ilike '%active_customer_account_required%' then
    raise exception 'marketplace_confirmation_owner_and_customer_active_guards_missing';
  end if;

  raise notice 'PASS — globally suspended independent professionals are excluded from public discovery, slots and booking confirmation';
end;
$$;
