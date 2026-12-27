-- Atomic, actor-bound synchronization of independent professional application progress.
-- Forward-only: does not alter application lifecycle state or grant service-role bypasses.
create or replace function public.sync_professional_application_progress(
  p_provider_account_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor_id uuid := auth.uid();
  v_application public.professional_applications%rowtype;
  v_profile public.professional_profiles%rowtype;
  v_modes text[];
  v_service_modes text[];
  v_has_studio boolean;
  v_has_mobile_base boolean;
  v_has_mobile_area boolean;
  v_location_ready boolean;
  v_verification_ready boolean;
  v_verification_attention boolean;
  v_payout_status text := 'not_started';
  v_policy_exists boolean := false;
  v_calculated jsonb;
  v_next_section text;
  v_sections jsonb;
  v_changed_count integer;
begin
  if v_actor_id is null then
    raise exception using errcode = '42501', message = 'authentication_required';
  end if;
  if p_provider_account_id is null then
    raise exception using errcode = '22023', message = 'provider_account_required';
  end if;

  perform 1
  from public.profiles actor
  join public.provider_account_memberships membership
    on membership.user_id = actor.id
  join public.provider_accounts account
    on account.id = membership.provider_account_id
  where actor.id = v_actor_id
    and actor.suspended_at is null
    and actor.deleted_at is null
    and membership.provider_account_id = p_provider_account_id
    and membership.role = 'owner'
    and membership.active = true
    and account.provider_type = 'independent'
    and account.status = 'active'
  for share of actor, membership, account;

  if not found then
    raise exception using errcode = '42501', message = 'provider_access_denied';
  end if;

  select application.*
    into v_application
  from public.professional_applications application
  where application.user_id = v_actor_id
  for update;

  if not found then
    return null;
  end if;

  if v_application.provider_account_id is not null
     and v_application.provider_account_id is distinct from p_provider_account_id then
    raise exception using errcode = '23514', message = 'professional_application_provider_conflict';
  end if;

  select profile.*
    into v_profile
  from public.professional_profiles profile
  where profile.provider_account_id = p_provider_account_id
    and profile.user_id = v_actor_id
    and (v_application.professional_profile_id is null
      or profile.id = v_application.professional_profile_id)
  order by profile.created_at
  limit 1
  for update;

  if v_application.professional_profile_id is not null
     and (v_profile.id is null or v_application.professional_profile_id is distinct from v_profile.id) then
    raise exception using errcode = '23514', message = 'professional_application_profile_conflict';
  end if;

  update public.professional_applications
  set provider_account_id = coalesce(provider_account_id, p_provider_account_id),
      professional_profile_id = coalesce(professional_profile_id, v_profile.id),
      updated_at = now()
  where id = v_application.id;

  if v_profile.id is not null then
    insert into public.professional_booking_policies (professional_profile_id)
    values (v_profile.id)
    on conflict (professional_profile_id) do nothing;

    insert into public.professional_payout_readiness (professional_profile_id)
    values (v_profile.id)
    on conflict (professional_profile_id) do nothing;
  end if;

  select coalesce(array_agg(distinct service_mode.mode order by service_mode.mode), '{}'::text[])
    into v_service_modes
  from public.independent_services service
  cross join lateral unnest(coalesce(service.delivery_modes, '{}'::text[])) as service_mode(mode)
  where service.provider_account_id = p_provider_account_id
    and service.professional_profile_id = v_profile.id
    and service.active = true;

  select coalesce(array_agg(distinct requested.mode order by requested.mode), '{}'::text[])
    into v_modes
  from unnest(
    coalesce(v_application.delivery_modes, '{}'::text[])
    || coalesce(v_service_modes, '{}'::text[])
  ) as requested(mode);

  if cardinality(v_modes) > 2 or not (v_modes <@ array['studio','mobile']::text[]) then
    raise exception using errcode = '23514', message = 'professional_application_delivery_mode_invalid';
  end if;

  update public.professional_applications
  set delivery_modes = v_modes,
      updated_at = case when delivery_modes is distinct from v_modes then now() else updated_at end
  where id = v_application.id;

  select exists (
    select 1 from public.provider_locations location
    where location.provider_account_id = p_provider_account_id
      and location.active = true
      and location.salon_id is null and location.branch_id is null
      and location.location_type in ('independent_studio','meeting_point')
  ) into v_has_studio;

  select exists (
    select 1 from public.provider_locations location
    where location.provider_account_id = p_provider_account_id
      and location.active = true
      and location.salon_id is null and location.branch_id is null
      and location.location_type = 'mobile_base'
  ) into v_has_mobile_base;

  select exists (
    select 1 from public.provider_service_areas area
    where area.provider_account_id = p_provider_account_id
      and area.active = true
  ) into v_has_mobile_area;

  v_location_ready := case
    when cardinality(v_modes) = 0 then v_has_studio or (v_has_mobile_base and v_has_mobile_area)
    else (not ('studio' = any(v_modes)) or v_has_studio)
      and (not ('mobile' = any(v_modes)) or (v_has_mobile_base and v_has_mobile_area))
  end;

  if v_profile.id is not null then
    select exists (
      select 1 from public.professional_booking_policies policy
      where policy.professional_profile_id = v_profile.id
    ) into v_policy_exists;

    select coalesce(bool_or(verification.status in ('submitted','under_review','verified')), false),
           coalesce(bool_or(verification.status in ('rejected','expired')), false)
      into v_verification_ready, v_verification_attention
    from public.professional_verifications verification
    where verification.professional_profile_id = v_profile.id;

    select coalesce(readiness.readiness_status, 'not_started')
      into v_payout_status
    from public.professional_payout_readiness readiness
    where readiness.professional_profile_id = v_profile.id;
  end if;

  v_calculated := jsonb_build_object(
    'professional_profile', case when v_profile.display_name is not null and btrim(v_profile.display_name) <> '' then 'completed' else 'not_started' end,
    'services', case when exists (
      select 1 from public.independent_services service
      where service.professional_profile_id = v_profile.id and service.active = true
    ) then 'completed' else 'not_started' end,
    'locations', case when v_location_ready then 'completed'
      when exists (
        select 1 from public.provider_locations location
        where location.provider_account_id = p_provider_account_id and location.active = true
          and location.salon_id is null and location.branch_id is null
      ) or v_has_mobile_area then 'in_progress'
      else 'not_started' end,
    'availability', case when exists (
      select 1 from public.professional_availability_rules availability
      where availability.professional_profile_id = v_profile.id and availability.active = true
    ) then 'completed' else 'not_started' end,
    'verification', case when v_verification_ready then 'completed'
      when v_verification_attention then 'needs_attention'
      when exists (
        select 1 from public.professional_verifications verification
        where verification.professional_profile_id = v_profile.id
      ) then 'in_progress'
      else 'not_started' end,
    'booking_policy', case when v_policy_exists then 'completed' else 'not_started' end,
    'payout_readiness', case when v_payout_status in ('pending','ready') then 'completed'
      when v_payout_status = 'blocked' then 'needs_attention'
      when v_profile.id is not null and exists (
        select 1 from public.professional_payout_readiness readiness
        where readiness.professional_profile_id = v_profile.id
      ) then 'in_progress'
      else 'not_started' end
  );

  with calculated as (
    select key as section_key, value #>> '{}' as section_status
    from jsonb_each(v_calculated)
  ),
  changed as (
    select calculated.section_key, calculated.section_status, prior.section_status as old_status
    from calculated
    left join public.professional_application_sections prior
      on prior.application_id = v_application.id
     and prior.section_key = calculated.section_key
    where prior.section_status is distinct from calculated.section_status
  )
  insert into public.professional_application_events (
    application_id, actor_user_id, event_type, event_data
  )
  select v_application.id, v_actor_id, 'section_progress_updated',
    jsonb_build_object(
      'section_key', changed.section_key,
      'section_status', changed.section_status,
      'previous_status', changed.old_status
    )
  from changed;

  get diagnostics v_changed_count = row_count;

  insert into public.professional_application_sections (
    application_id, section_key, section_status, completed_at, updated_at
  )
  select v_application.id,
         calculated.section_key,
         calculated.section_status,
         case when calculated.section_status = 'completed' then now() else null end,
         now()
  from (
    select key as section_key, value #>> '{}' as section_status
    from jsonb_each(v_calculated)
  ) calculated
  on conflict (application_id, section_key) do update
    set section_status = excluded.section_status,
        completed_at = case
          when excluded.section_status <> 'completed' then null
          when public.professional_application_sections.section_status <> 'completed' then now()
          else public.professional_application_sections.completed_at
        end,
        updated_at = now();

  v_next_section := case
    when v_application.application_status in ('submitted','under_review','approved','rejected','withdrawn') then 'review'
    when v_calculated->>'professional_profile' <> 'completed' then 'professional_profile'
    when v_calculated->>'services' <> 'completed' then 'services'
    when v_calculated->>'locations' <> 'completed' then 'locations'
    when v_calculated->>'availability' <> 'completed' then 'availability'
    when v_calculated->>'verification' <> 'completed' then 'verification'
    when v_calculated->>'booking_policy' <> 'completed' then 'booking_policy'
    when v_calculated->>'payout_readiness' <> 'completed' then 'payout_readiness'
    else 'review'
  end;

  update public.professional_applications
  set current_section = v_next_section,
      updated_at = case when current_section is distinct from v_next_section then now() else updated_at end
  where id = v_application.id;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'section_key', section.section_key,
      'section_status', section.section_status,
      'completed_at', section.completed_at
    ) order by section.section_key
  ), '[]'::jsonb)
  into v_sections
  from public.professional_application_sections section
  where section.application_id = v_application.id;

  return jsonb_build_object(
    'id', v_application.id,
    'application_status', v_application.application_status,
    'current_section', v_next_section,
    'sections', v_sections,
    'changed_sections', v_changed_count
  );
end;
$function$;

revoke all on function public.sync_professional_application_progress(uuid) from public, anon;
grant execute on function public.sync_professional_application_progress(uuid) to authenticated;

comment on function public.sync_professional_application_progress(uuid) is
  'Atomically derives independent professional application progress for the authenticated active provider owner; all section state and audit events commit or roll back together.';
