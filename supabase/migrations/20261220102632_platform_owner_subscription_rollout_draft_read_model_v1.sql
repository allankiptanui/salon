
create or replace function public.platform_owner_get_subscription_rollout_draft()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $function$
  select jsonb_build_object(
    'draft', (
      select jsonb_build_object(
        'proposed_stage', d.proposed_stage,
        'pilot_percentage', d.pilot_percentage,
        'monitoring_window_minutes', d.monitoring_window_minutes,
        'updated_at', d.updated_at,
        'updated_by', d.updated_by,
        'reason', d.reason
      )
      from private.subscription_enforcement_rollout_drafts d
      where d.singleton is true
    ),
    'cohort_count', (
      select count(*) from private.subscription_enforcement_rollout_cohorts
    ),
    'recent_events', coalesce((
      select jsonb_agg(jsonb_build_object(
        'event_type', e.event_type,
        'created_at', e.created_at,
        'reason', e.reason,
        'new_draft', e.new_draft
      ) order by e.created_at desc)
      from (
        select event_type, created_at, reason, new_draft
        from private.subscription_enforcement_rollout_events
        order by created_at desc
        limit 10
      ) e
    ), '[]'::jsonb),
    'active_enforcement_mode', 'compatibility',
    'activation_available', false
  );
$function$;

revoke all on function public.platform_owner_get_subscription_rollout_draft() from public, anon, authenticated;
grant execute on function public.platform_owner_get_subscription_rollout_draft() to service_role;
