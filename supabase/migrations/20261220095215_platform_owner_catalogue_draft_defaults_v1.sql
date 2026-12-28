
alter table public.subscription_plans
  alter column active set default false;

alter table public.subscription_plan_versions
  alter column sales_enabled set default false;

create or replace function public.admin_create_subscription_plan(
  p_plan_code text,
  p_plan_name text,
  p_audience text,
  p_description text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_id uuid;
  v_actor uuid := auth.uid();
begin
  if not coalesce(private.is_platform_admin(), false) then
    raise exception 'platform_admin_required';
  end if;

  if p_plan_code !~ '^[a-z][a-z0-9_]{1,49}$' then
    raise exception 'invalid_plan_code';
  end if;

  if length(btrim(coalesce(p_plan_name, ''))) not between 1 and 120 then
    raise exception 'invalid_plan_name';
  end if;

  if p_audience not in ('salon', 'independent', 'both') then
    raise exception 'invalid_plan_audience';
  end if;

  if p_description is not null and length(p_description) > 1000 then
    raise exception 'plan_description_too_long';
  end if;

  insert into public.subscription_plans(
    plan_code, plan_name, audience, description, active
  )
  values (
    p_plan_code, btrim(p_plan_name), p_audience,
    nullif(btrim(p_description), ''), false
  )
  returning id into v_id;

  insert into public.subscription_catalog_events(
    entity_type, entity_id, event_type, actor_user_id, event_data
  )
  values (
    'plan', v_id, 'plan.created', v_actor,
    jsonb_build_object('plan_code', p_plan_code, 'audience', p_audience, 'active', false)
  );

  return v_id;
end;
$function$;
