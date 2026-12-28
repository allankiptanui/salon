
create or replace function public.platform_owner_save_subscription_rollout_draft(
  p_proposed_stage text,
  p_pilot_percentage smallint,
  p_monitoring_window_minutes integer,
  p_provider_account_ids uuid[],
  p_reason text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := auth.uid();
  v_ids uuid[] := coalesce(p_provider_account_ids, array[]::uuid[]);
  v_previous jsonb;
  v_new jsonb;
  v_count integer;
begin
  if v_actor is null
     or coalesce(auth.jwt() ->> 'aal', '') <> 'aal2'
     or not exists (
       select 1
       from private.platform_owner_principal owner_record
       join public.profiles profile_record
         on profile_record.id = owner_record.user_id
       where owner_record.singleton is true
         and owner_record.user_id = v_actor
         and profile_record.suspended_at is null
         and profile_record.deleted_at is null
     )
  then
    raise exception 'platform_owner_mfa_required' using errcode = '42501';
  end if;

  if p_proposed_stage is null
     or p_proposed_stage not in ('compatibility','pilot','monitoring')
     or p_pilot_percentage is null
     or p_pilot_percentage not between 0 and 100
     or p_monitoring_window_minutes is null
     or p_monitoring_window_minutes not between 60 and 10080
     or p_reason is null
     or length(btrim(p_reason)) not between 12 and 1000
     or cardinality(v_ids) > 100
     or exists (select 1 from unnest(v_ids) as u(provider_id) where u.provider_id is null)
  then
    raise exception 'invalid_subscription_rollout_draft' using errcode = '22023';
  end if;

  select count(distinct u.provider_id) into v_count
  from unnest(v_ids) as u(provider_id);
  if v_count <> cardinality(v_ids) then
    raise exception 'duplicate_rollout_cohort_provider' using errcode = '22023';
  end if;

  if p_proposed_stage = 'compatibility' then
    if p_pilot_percentage <> 0 or cardinality(v_ids) <> 0 then
      raise exception 'compatibility_draft_must_have_empty_cohort' using errcode = '22023';
    end if;
  else
    if p_pilot_percentage < 1 or cardinality(v_ids) = 0 then
      raise exception 'pilot_draft_requires_cohort_and_percentage' using errcode = '22023';
    end if;
    select count(*) into v_count
    from public.provider_accounts pa
    where pa.id = any(v_ids)
      and pa.status = 'active';
    if v_count <> cardinality(v_ids) then
      raise exception 'rollout_cohort_contains_inactive_or_unknown_provider' using errcode = '22023';
    end if;
  end if;

  select jsonb_build_object(
    'proposed_stage', d.proposed_stage,
    'pilot_percentage', d.pilot_percentage,
    'monitoring_window_minutes', d.monitoring_window_minutes,
    'provider_account_ids', coalesce((
      select jsonb_agg(c.provider_account_id order by c.provider_account_id)
      from private.subscription_enforcement_rollout_cohorts c
    ), '[]'::jsonb),
    'updated_at', d.updated_at
  )
  into v_previous
  from private.subscription_enforcement_rollout_drafts d
  where d.singleton is true
  for update;

  update private.subscription_enforcement_rollout_drafts
  set proposed_stage = p_proposed_stage,
      pilot_percentage = p_pilot_percentage,
      monitoring_window_minutes = p_monitoring_window_minutes,
      updated_by = v_actor,
      updated_at = now(),
      reason = btrim(p_reason)
  where singleton is true;

  delete from private.subscription_enforcement_rollout_cohorts;
  insert into private.subscription_enforcement_rollout_cohorts(provider_account_id)
  select u.provider_id from unnest(v_ids) as u(provider_id);

  select jsonb_build_object(
    'proposed_stage', p_proposed_stage,
    'pilot_percentage', p_pilot_percentage,
    'monitoring_window_minutes', p_monitoring_window_minutes,
    'provider_account_ids', to_jsonb(v_ids),
    'active_enforcement_mode', 'compatibility'
  ) into v_new;

  insert into private.subscription_enforcement_rollout_events(
    actor_user_id, event_type, previous_draft, new_draft, reason
  )
  values (
    v_actor, 'rollout.draft_saved',
    coalesce(v_previous, '{}'::jsonb), v_new, btrim(p_reason)
  );

  return true;
end;
$function$;

revoke all on function public.platform_owner_save_subscription_rollout_draft(text, smallint, integer, uuid[], text) from public, anon, service_role;
grant execute on function public.platform_owner_save_subscription_rollout_draft(text, smallint, integer, uuid[], text) to authenticated;
