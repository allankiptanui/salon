
create or replace function public.admin_set_subscription_plan_active(
  p_plan_id uuid,
  p_active boolean
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := auth.uid();
  v_code text;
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
    raise exception 'platform_owner_mfa_required'
      using errcode = '42501';
  end if;

  update public.subscription_plans
     set active = p_active,
         updated_at = now()
   where id = p_plan_id
   returning plan_code into v_code;

  if not found then
    raise exception 'subscription_plan_not_found';
  end if;

  insert into public.subscription_catalog_events(
    entity_type, entity_id, event_type, actor_user_id, event_data
  )
  values (
    'plan',
    p_plan_id,
    case when p_active then 'plan.activated' else 'plan.deactivated' end,
    v_actor,
    jsonb_build_object('plan_code', v_code, 'active', p_active)
  );

  return true;
end;
$function$;

create or replace function public.admin_set_subscription_plan_version_sales(
  p_version_id uuid,
  p_sales_enabled boolean,
  p_sales_starts_at timestamptz default null,
  p_sales_ends_at timestamptz default null
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_plan_id uuid;
  v_start timestamptz;
  v_end timestamptz;
  v_actor uuid := auth.uid();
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
    raise exception 'platform_owner_mfa_required'
      using errcode = '42501';
  end if;

  select
    pv.plan_id,
    coalesce(p_sales_starts_at, pv.sales_starts_at),
    coalesce(p_sales_ends_at, pv.sales_ends_at)
  into v_plan_id, v_start, v_end
  from public.subscription_plan_versions pv
  where pv.id = p_version_id
  for update;

  if not found then
    raise exception 'subscription_plan_version_not_found';
  end if;

  if p_sales_enabled and not exists (
    select 1
    from public.subscription_plans p
    where p.id = v_plan_id
      and p.active
  ) then
    raise exception 'active_plan_required';
  end if;

  if v_end is not null and v_end <= v_start then
    raise exception 'invalid_sales_window';
  end if;

  update public.subscription_plan_versions
     set sales_enabled = p_sales_enabled,
         sales_starts_at = v_start,
         sales_ends_at = v_end
   where id = p_version_id;

  insert into public.subscription_catalog_events(
    entity_type, entity_id, event_type, actor_user_id, event_data
  )
  values (
    'plan_version',
    p_version_id,
    case when p_sales_enabled
      then 'plan_version.sales_enabled'
      else 'plan_version.sales_disabled'
    end,
    v_actor,
    jsonb_build_object(
      'plan_id', v_plan_id,
      'sales_starts_at', v_start,
      'sales_ends_at', v_end
    )
  );

  return true;
end;
$function$;

revoke all on function public.admin_set_subscription_plan_active(uuid, boolean)
  from public, anon, service_role;
grant execute on function public.admin_set_subscription_plan_active(uuid, boolean)
  to authenticated;

revoke all on function public.admin_set_subscription_plan_version_sales(uuid, boolean, timestamptz, timestamptz)
  from public, anon, service_role;
grant execute on function public.admin_set_subscription_plan_version_sales(uuid, boolean, timestamptz, timestamptz)
  to authenticated;
