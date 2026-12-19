-- Atomic professional application submission and administrator review.
-- Uses the existing professional profile moderation trigger/audit trail.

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
  v_location_count integer;
  v_service_area_count integer;
  v_availability_count integer;
  v_verification_count integer;
  v_modes text[];
begin
  if v_user_id is null then raise exception 'authentication_required'; end if;
  if not exists (
    select 1 from auth.users u
    where u.id=v_user_id and u.email_confirmed_at is not null
  ) then raise exception 'email_verification_required'; end if;

  -- Lock application first, matching the review RPC lock order to avoid
  -- application/profile deadlocks during concurrent submit and review requests.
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

  v_modes := coalesce(v_application.delivery_modes,'{}'::text[]);
  select count(*) into v_location_count
  from public.provider_locations l
  where l.provider_account_id=v_profile.provider_account_id
    and l.active=true and l.salon_id is null and l.branch_id is null
    and (
      (('studio'=any(v_modes)) and l.location_type in ('independent_studio','meeting_point'))
      or (('mobile'=any(v_modes)) and l.location_type='mobile_base')
    );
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
  if cardinality(v_modes)=0 and v_location_count=0 then
    raise exception 'professional_location_required';
  end if;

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

create or replace function public.review_professional_application(
  p_application_id uuid,
  p_decision text,
  p_reviewer_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, auth, private
as $function$
declare
  v_actor_id uuid := (select auth.uid());
  v_application public.professional_applications%rowtype;
  v_profile public.professional_profiles%rowtype;
  v_next_status text;
  v_profile_status text;
  v_note text := nullif(btrim(p_reviewer_note),'');
begin
  if v_actor_id is null or not coalesce(private.is_platform_admin(),false) then
    raise exception 'platform_admin_required';
  end if;
  if p_decision is null or p_decision not in ('approve','request_changes','reject') then
    raise exception 'invalid_professional_application_decision';
  end if;
  if p_decision in ('request_changes','reject') and (v_note is null or length(v_note)<5 or length(v_note)>2000) then
    raise exception 'professional_application_reviewer_note_required';
  end if;

  select * into v_application
  from public.professional_applications
  where id=p_application_id
  for update;
  if not found then raise exception 'professional_application_not_found'; end if;
  if v_application.application_status not in ('submitted','under_review') then
    raise exception 'professional_application_not_awaiting_review';
  end if;
  if v_application.professional_profile_id is null then
    raise exception 'professional_application_profile_missing';
  end if;

  select * into v_profile
  from public.professional_profiles
  where id=v_application.professional_profile_id
    and provider_account_id=v_application.provider_account_id
    and user_id=v_application.user_id
  for update;
  if not found or v_profile.publication_status<>'pending_review' then
    raise exception 'professional_profile_not_pending_review';
  end if;

  if p_decision='approve' then
    v_next_status:='approved';
    v_profile_status:='published';
  elsif p_decision='request_changes' then
    v_next_status:='changes_requested';
    v_profile_status:='rejected';
  else
    v_next_status:='rejected';
    v_profile_status:='rejected';
  end if;

  update public.professional_profiles
  set publication_status=v_profile_status,
      discoverable=(p_decision='approve'),
      rejection_reason=case when p_decision='approve' then null else v_note end
  where id=v_profile.id;

  update public.professional_applications
  set application_status=v_next_status,
      reviewed_at=now(),
      reviewed_by=v_actor_id,
      reviewer_note=v_note,
      updated_at=now()
  where id=v_application.id;

  insert into public.professional_application_events(
    application_id,actor_user_id,event_type,from_status,to_status,event_data
  ) values (
    v_application.id,v_actor_id,'administrator_decision',
    v_application.application_status,v_next_status,
    jsonb_build_object('decision',p_decision,'reviewer_note',v_note,'professional_profile_id',v_profile.id)
  );

  return jsonb_build_object(
    'application_id',v_application.id,
    'application_status',v_next_status,
    'professional_profile_id',v_profile.id,
    'publication_status',v_profile_status
  );
end;
$function$;

revoke all on function public.review_professional_application(uuid,text,text) from public, anon;
grant execute on function public.review_professional_application(uuid,text,text) to authenticated;

comment on function public.submit_professional_application(uuid) is
  'Validates saved professional setup, submits profile and application atomically, and appends lifecycle history.';
comment on function public.review_professional_application(uuid,text,text) is
  'Platform-admin-only atomic approval, changes-request, or rejection of an independent professional application.';
