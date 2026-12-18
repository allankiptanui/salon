-- Platform-admin controls for the subscription catalog.
-- No plans, prices, features or subscriptions are seeded by this migration.

create table public.subscription_catalog_events (
  id uuid primary key default gen_random_uuid(),
  entity_type text not null check (entity_type in ('plan','plan_version','feature','plan_version_feature')),
  entity_id uuid not null,
  event_type text not null,
  actor_user_id uuid references public.profiles(id) on delete set null,
  event_data jsonb not null default '{}'::jsonb check (jsonb_typeof(event_data)='object'),
  created_at timestamptz not null default now()
);
create index subscription_catalog_events_entity_idx on public.subscription_catalog_events(entity_type,entity_id,created_at desc);
alter table public.subscription_catalog_events enable row level security;
revoke all on public.subscription_catalog_events from anon,authenticated;
grant all on public.subscription_catalog_events to service_role;

create or replace function private.prevent_subscription_catalog_event_mutation()
returns trigger language plpgsql set search_path=pg_catalog as $$
begin raise exception 'Subscription catalog events are append-only'; end; $$;
create trigger subscription_catalog_events_immutable before update or delete on public.subscription_catalog_events
for each row execute function private.prevent_subscription_catalog_event_mutation();
revoke all on function private.prevent_subscription_catalog_event_mutation() from public,anon,authenticated;

create or replace function public.admin_create_subscription_plan(p_plan_code text,p_plan_name text,p_audience text,p_description text default null)
returns uuid language plpgsql security definer set search_path=''
as $$
declare v_id uuid; v_actor uuid:=auth.uid();
begin
 if not coalesce(private.is_platform_admin(),false) then raise exception 'platform_admin_required'; end if;
 if p_plan_code !~ '^[a-z][a-z0-9_]{1,49}$' then raise exception 'invalid_plan_code'; end if;
 if length(btrim(coalesce(p_plan_name,''))) not between 1 and 120 then raise exception 'invalid_plan_name'; end if;
 if p_audience not in ('salon','independent','both') then raise exception 'invalid_plan_audience'; end if;
 if p_description is not null and length(p_description)>1000 then raise exception 'plan_description_too_long'; end if;
 insert into public.subscription_plans(plan_code,plan_name,audience,description,active)
 values(p_plan_code,btrim(p_plan_name),p_audience,nullif(btrim(p_description),''),true) returning id into v_id;
 insert into public.subscription_catalog_events(entity_type,entity_id,event_type,actor_user_id,event_data)
 values('plan',v_id,'plan.created',v_actor,jsonb_build_object('plan_code',p_plan_code,'audience',p_audience));
 return v_id;
end; $$;

create or replace function public.admin_create_subscription_plan_version(
 p_plan_id uuid,p_billing_interval text,p_currency_code text,p_amount_minor bigint,
 p_trial_days integer default 0,p_sales_starts_at timestamptz default now(),p_sales_ends_at timestamptz default null
) returns uuid language plpgsql security definer set search_path=''
as $$
declare v_id uuid; v_version integer; v_active boolean; v_actor uuid:=auth.uid();
begin
 if not coalesce(private.is_platform_admin(),false) then raise exception 'platform_admin_required'; end if;
 if p_billing_interval not in ('monthly','annual') then raise exception 'invalid_billing_interval'; end if;
 if p_currency_code !~ '^[A-Z]{3}$' then raise exception 'invalid_currency_code'; end if;
 if p_amount_minor<0 then raise exception 'invalid_plan_amount'; end if;
 if p_trial_days not between 0 and 90 then raise exception 'invalid_trial_days'; end if;
 if p_sales_starts_at is null or (p_sales_ends_at is not null and p_sales_ends_at<=p_sales_starts_at) then raise exception 'invalid_sales_window'; end if;
 select active into v_active from public.subscription_plans where id=p_plan_id for update;
 if not found or not v_active then raise exception 'active_plan_required'; end if;
 select coalesce(max(version_number),0)+1 into v_version from public.subscription_plan_versions
 where plan_id=p_plan_id and billing_interval=p_billing_interval;
 insert into public.subscription_plan_versions(plan_id,version_number,billing_interval,currency_code,amount_minor,trial_days,sales_starts_at,sales_ends_at,sales_enabled)
 values(p_plan_id,v_version,p_billing_interval,p_currency_code,p_amount_minor,p_trial_days,p_sales_starts_at,p_sales_ends_at,false)
 returning id into v_id;
 insert into public.subscription_catalog_events(entity_type,entity_id,event_type,actor_user_id,event_data)
 values('plan_version',v_id,'plan_version.created',v_actor,jsonb_build_object('plan_id',p_plan_id,'version_number',v_version,'billing_interval',p_billing_interval,'currency_code',p_currency_code,'amount_minor',p_amount_minor));
 return v_id;
end; $$;

create or replace function public.admin_set_subscription_plan_active(p_plan_id uuid,p_active boolean)
returns boolean language plpgsql security definer set search_path=''
as $$
declare v_actor uuid:=auth.uid(); v_code text;
begin
 if not coalesce(private.is_platform_admin(),false) then raise exception 'platform_admin_required'; end if;
 update public.subscription_plans set active=p_active,updated_at=now() where id=p_plan_id returning plan_code into v_code;
 if not found then raise exception 'subscription_plan_not_found'; end if;
 insert into public.subscription_catalog_events(entity_type,entity_id,event_type,actor_user_id,event_data)
 values('plan',p_plan_id,case when p_active then 'plan.activated' else 'plan.deactivated' end,v_actor,jsonb_build_object('plan_code',v_code,'active',p_active));
 return true;
end; $$;

create or replace function public.admin_set_subscription_plan_version_sales(
 p_version_id uuid,p_sales_enabled boolean,p_sales_starts_at timestamptz default null,p_sales_ends_at timestamptz default null
) returns boolean language plpgsql security definer set search_path=''
as $$
declare v_plan_id uuid; v_start timestamptz; v_end timestamptz; v_actor uuid:=auth.uid();
begin
 if not coalesce(private.is_platform_admin(),false) then raise exception 'platform_admin_required'; end if;
 select pv.plan_id,coalesce(p_sales_starts_at,pv.sales_starts_at),coalesce(p_sales_ends_at,pv.sales_ends_at)
 into v_plan_id,v_start,v_end from public.subscription_plan_versions pv where pv.id=p_version_id for update;
 if not found then raise exception 'subscription_plan_version_not_found'; end if;
 if p_sales_enabled and not exists(select 1 from public.subscription_plans p where p.id=v_plan_id and p.active) then raise exception 'active_plan_required'; end if;
 if v_end is not null and v_end<=v_start then raise exception 'invalid_sales_window'; end if;
 update public.subscription_plan_versions set sales_enabled=p_sales_enabled,sales_starts_at=v_start,sales_ends_at=v_end where id=p_version_id;
 insert into public.subscription_catalog_events(entity_type,entity_id,event_type,actor_user_id,event_data)
 values('plan_version',p_version_id,case when p_sales_enabled then 'plan_version.sales_enabled' else 'plan_version.sales_disabled' end,v_actor,
 jsonb_build_object('plan_id',v_plan_id,'sales_starts_at',v_start,'sales_ends_at',v_end));
 return true;
end; $$;

create or replace function public.admin_create_subscription_feature(p_feature_key text,p_feature_name text,p_value_type text,p_description text default null)
returns uuid language plpgsql security definer set search_path=''
as $$
declare v_id uuid; v_actor uuid:=auth.uid();
begin
 if not coalesce(private.is_platform_admin(),false) then raise exception 'platform_admin_required'; end if;
 if p_feature_key !~ '^[a-z][a-z0-9_.]{1,99}$' then raise exception 'invalid_feature_key'; end if;
 if length(btrim(coalesce(p_feature_name,''))) not between 1 and 120 then raise exception 'invalid_feature_name'; end if;
 if p_value_type not in ('boolean','integer','number','text') then raise exception 'invalid_feature_value_type'; end if;
 if p_description is not null and length(p_description)>1000 then raise exception 'feature_description_too_long'; end if;
 insert into public.subscription_features(feature_key,feature_name,value_type,description,active)
 values(p_feature_key,btrim(p_feature_name),p_value_type,nullif(btrim(p_description),''),true) returning id into v_id;
 insert into public.subscription_catalog_events(entity_type,entity_id,event_type,actor_user_id,event_data)
 values('feature',v_id,'feature.created',v_actor,jsonb_build_object('feature_key',p_feature_key,'value_type',p_value_type));
 return v_id;
end; $$;

create or replace function public.admin_set_subscription_plan_version_feature(p_plan_version_id uuid,p_feature_id uuid,p_feature_value jsonb)
returns uuid language plpgsql security definer set search_path=''
as $$
declare v_id uuid; v_type text; v_enabled boolean; v_actor uuid:=auth.uid();
begin
 if not coalesce(private.is_platform_admin(),false) then raise exception 'platform_admin_required'; end if;
 select f.value_type,f.active into v_type,v_enabled from public.subscription_features f where f.id=p_feature_id;
 if not found or not v_enabled then raise exception 'active_subscription_feature_required'; end if;
 if not exists(select 1 from public.subscription_plan_versions pv where pv.id=p_plan_version_id and not pv.sales_enabled) then
   raise exception 'plan_version_must_be_unpublished_to_edit_features';
 end if;
 if (v_type='boolean' and jsonb_typeof(p_feature_value)<>'boolean')
 or (v_type='integer' and (jsonb_typeof(p_feature_value)<>'number' or p_feature_value::text !~ '^-?[0-9]+$'))
 or (v_type='number' and jsonb_typeof(p_feature_value)<>'number')
 or (v_type='text' and jsonb_typeof(p_feature_value)<>'string') then
   raise exception 'subscription_feature_value_type_mismatch';
 end if;
 insert into public.subscription_plan_version_features(plan_version_id,feature_id,feature_value)
 values(p_plan_version_id,p_feature_id,p_feature_value)
 on conflict(plan_version_id,feature_id) do update set feature_value=excluded.feature_value returning id into v_id;
 insert into public.subscription_catalog_events(entity_type,entity_id,event_type,actor_user_id,event_data)
 values('plan_version_feature',v_id,'plan_version_feature.saved',v_actor,jsonb_build_object('plan_version_id',p_plan_version_id,'feature_id',p_feature_id));
 return v_id;
end; $$;

revoke all on function public.admin_create_subscription_plan(text,text,text,text) from public,anon;
revoke all on function public.admin_create_subscription_plan_version(uuid,text,text,bigint,integer,timestamptz,timestamptz) from public,anon;
revoke all on function public.admin_set_subscription_plan_active(uuid,boolean) from public,anon;
revoke all on function public.admin_set_subscription_plan_version_sales(uuid,boolean,timestamptz,timestamptz) from public,anon;
revoke all on function public.admin_create_subscription_feature(text,text,text,text) from public,anon;
revoke all on function public.admin_set_subscription_plan_version_feature(uuid,uuid,jsonb) from public,anon;
grant execute on function public.admin_create_subscription_plan(text,text,text,text) to authenticated;
grant execute on function public.admin_create_subscription_plan_version(uuid,text,text,bigint,integer,timestamptz,timestamptz) to authenticated;
grant execute on function public.admin_set_subscription_plan_active(uuid,boolean) to authenticated;
grant execute on function public.admin_set_subscription_plan_version_sales(uuid,boolean,timestamptz,timestamptz) to authenticated;
grant execute on function public.admin_create_subscription_feature(text,text,text,text) to authenticated;
grant execute on function public.admin_set_subscription_plan_version_feature(uuid,uuid,jsonb) to authenticated;
