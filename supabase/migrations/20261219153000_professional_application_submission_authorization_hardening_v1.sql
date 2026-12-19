-- Harden direct authenticated execution of professional application submission.
-- Forward-only: the existing RPC signature and lifecycle contract are preserved.

create or replace function public.submit_professional_application(p_professional_profile_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, auth, private
as $function$
declare
  v_user_id uuid := (select auth.uid());
  v_application public.professional_applications%rowtype;
  v_profile public.professional_profiles%rowtype;
  v_service_count integer;
  v_service_area_count integer;
  v_availability_count integer;
  v_verification_count integer;
  v_modes text[];
  v_service_modes text[];
begin
  if v_user_id is null then raise exception 'authentication_required'; end if;
  if not exists (
    select 1 from auth.users u
    where u.id=v_user_id and u.email_confirmed_at is not null
  ) then raise exception 'email_verification_required'; end if;

  -- Lock application first, matching the review RPC lock order.
  select * into v_application
  from public.professional_applications
  where user_id=v_user_id
  for update;
  if not found then raise exception 'professional_application_not_found'; end if;

  select * into v_profile
  from public.professional_profiles
  where id=p_professional_profile_id and user_id=v_user_id
  for update;
  if not found then raise exception 'professional_profile_not_owned'; end if;
  if v_application.provider_account_id is distinct from v_profile.provider_account_id
     or v_application.professional_profile_id is distinct from v_profile.id then
    raise exception 'professional_application_profile_link_mismatch';
  end if;

  -- Do not rely on the HTTP route's owner check: authenticated users can call this
  -- SECURITY DEFINER RPC directly. Revalidate the account and owner membership here.
  if not exists (
    select 1
    from public.provider_accounts pa
    join public.provider_account_memberships pam
      on pam.provider_account_id=pa.id
    join public.profiles owner_profile
      on owner_profile.id=pam.user_id
    where pa.id=v_profile.provider_account_id
      and pa.provider_type='independent'
      and pa.status='active'
      and pam.user_id=v_user_id
      and pam.role='owner'
      and pam.active=true
      and owner_profile.suspended_at is null
      and owner_profile.deleted_at is null
  ) then
    raise exception 'active_independent_provider_owner_required';
  end if;

  if v_application.application_status not in ('draft','changes_requested') then
    raise exception 'professional_application_not_resubmittable';
  end if;
  if v_profile.publication_status not in ('draft','rejected') then
    raise exception 'professional_profile_not_resubmittable';
  end if;

  select count(*) into v_service_count
  from public.independent_services s
  where s.professional_profile_id=v_profile.id
    and s.provider_account_id=v_profile.provider_account_id
    and s.active=true;
  if v_service_count=0 then raise exception 'professional_services_required'; end if;

  -- Readiness is derived from the active service records, not a potentially stale
  -- application-level cache maintained by the setup progress synchronizer.
  select coalesce(array_agg(distinct service_mode.delivery_mode order by service_mode.delivery_mode), '{}'::text[])
    into v_service_modes
  from public.independent_services s
  cross join lateral unnest(s.delivery_modes) as service_mode(delivery_mode)
  where s.professional_profile_id=v_profile.id
    and s.provider_account_id=v_profile.provider_account_id
    and s.active=true;

  v_modes := coalesce(v_application.delivery_modes,'{}'::text[]);
  if cardinality(v_service_modes)=0
     or cardinality(v_modes) <> cardinality(v_service_modes)
     or exists (
       select 1
       from public.independent_services s
       where s.professional_profile_id=v_profile.id
         and s.provider_account_id=v_profile.provider_account_id
         and s.active=true
         and cardinality(s.delivery_modes) <> (
           select count(distinct service_delivery.delivery_mode)
           from unnest(s.delivery_modes) as service_delivery(delivery_mode)
         )
     )
     or v_service_modes is distinct from (
       select coalesce(array_agg(distinct application_mode.delivery_mode order by application_mode.delivery_mode), '{}'::text[])
       from unnest(v_modes) as application_mode(delivery_mode)
     ) then
    raise exception 'professional_application_delivery_modes_out_of_sync';
  end if;
  v_modes := v_service_modes;

  select count(*) into v_service_area_count
  from public.provider_service_areas a
  where a.provider_account_id=v_profile.provider_account_id and a.active=true;

  if ('studio'=any(v_modes)) and not exists (
    select 1 from public.provider_locations l
    where l.provider_account_id=v_profile.provider_account_id and l.active=true
      and l.salon_id is null and l.branch_id is null
      and l.location_type in ('independent_studio','meeting_point')
  ) then raise exception 'professional_studio_location_required'; end if;

  if ('mobile'=any(v_modes)) and (
    not exists (
      select 1 from public.provider_locations l
      where l.provider_account_id=v_profile.provider_account_id and l.active=true
        and l.salon_id is null and l.branch_id is null and l.location_type='mobile_base'
    ) or v_service_area_count=0
  ) then raise exception 'professional_mobile_service_area_required'; end if;

  select count(*) into v_availability_count
  from public.professional_availability_rules a
  where a.professional_profile_id=v_profile.id and a.active=true;
  if v_availability_count=0 then raise exception 'professional_availability_required'; end if;

  select count(*) into v_verification_count
  from public.professional_verifications v
  where v.professional_profile_id=v_profile.id
    and v.status in ('submitted','under_review','verified');
  if v_verification_count=0 then raise exception 'professional_verification_submission_required'; end if;

  update public.professional_profiles
  set publication_status='pending_review'
  where id=v_profile.id;

  update public.professional_applications
  set application_status='submitted',
      submitted_at=now(),
      reviewed_at=null,
      reviewed_by=null,
      reviewer_note=null,
      current_section='review',
      updated_at=now()
  where id=v_application.id;

  insert into public.professional_application_events(
    application_id,actor_user_id,event_type,from_status,to_status,event_data
  ) values (
    v_application.id,v_user_id,
    case when v_application.application_status='changes_requested'
      then 'application_resubmitted' else 'application_submitted' end,
    v_application.application_status,'submitted',
    jsonb_build_object('professional_profile_id',v_profile.id)
  );

  return jsonb_build_object('application_id',v_application.id,'application_status','submitted');
end;
$function$;

revoke all on function public.submit_professional_application(uuid) from public, anon;
grant execute on function public.submit_professional_application(uuid) to authenticated;

comment on function public.submit_professional_application(uuid) is
  'Validates active independent provider ownership and service-derived delivery readiness, then atomically submits the application and appends lifecycle history.';
