
create table if not exists private.subscription_usage_events (
  id uuid primary key default gen_random_uuid(),
  provider_account_id uuid not null,
  subscription_id uuid not null,
  feature_key text not null,
  period_start timestamptz not null,
  period_end timestamptz not null,
  units numeric not null,
  idempotency_key text not null,
  source_reference text,
  actor_user_id uuid not null references auth.users(id) on delete restrict,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  constraint subscription_usage_events_subscription_fk
    foreign key (subscription_id, provider_account_id)
    references public.provider_subscriptions(id, provider_account_id)
    on delete restrict,
  constraint subscription_usage_events_period_check
    check (period_end > period_start),
  constraint subscription_usage_events_units_check
    check (units > 0 and units <= 1000000000),
  constraint subscription_usage_events_feature_key_check
    check (feature_key ~ '^[a-z][a-z0-9_.:-]{1,127}$'),
  constraint subscription_usage_events_idempotency_check
    check (length(idempotency_key) between 8 and 200),
  constraint subscription_usage_events_source_reference_check
    check (source_reference is null or length(source_reference) <= 255),
  constraint subscription_usage_events_metadata_check
    check (jsonb_typeof(metadata) = 'object' and pg_column_size(metadata) <= 4096),
  constraint subscription_usage_events_idempotency_unique
    unique (subscription_id, feature_key, period_start, idempotency_key)
);

alter table private.subscription_usage_events enable row level security;
revoke all on table private.subscription_usage_events from public, anon, authenticated, service_role;

create or replace function public.record_subscription_usage(
  p_subscription_id uuid,
  p_feature_key text,
  p_units numeric,
  p_idempotency_key text,
  p_source_reference text default null,
  p_metadata jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid;
  v_profile_ok boolean;
  v_provider_account_id uuid;
  v_provider_type text;
  v_salon_id uuid;
  v_subscription_status text;
  v_period_start timestamptz;
  v_period_end timestamptz;
  v_grace_ends_at timestamptz;
  v_member boolean := false;
  v_event_id uuid;
  v_existing_units numeric;
  v_existing_source text;
  v_existing_metadata jsonb;
  v_used_value numeric;
  v_duplicate boolean := false;
begin
  v_actor := auth.uid();
  if v_actor is null then
    raise exception 'subscription_usage_actor_required' using errcode = '42501';
  end if;

  if p_subscription_id is null
     or p_feature_key is null
     or p_feature_key !~ '^[a-z][a-z0-9_.:-]{1,127}$'
     or p_units is null
     or p_units <= 0
     or p_units > 1000000000
     or p_idempotency_key is null
     or length(p_idempotency_key) not between 8 and 200
     or (p_source_reference is not null and length(p_source_reference) > 255)
     or p_metadata is null
     or jsonb_typeof(p_metadata) <> 'object'
     or pg_column_size(p_metadata) > 4096 then
    raise exception 'subscription_usage_invalid_input' using errcode = '22023';
  end if;

  select exists (
    select 1
    from public.profiles p
    where p.id = v_actor
      and p.suspended_at is null
      and p.deleted_at is null
  ) into v_profile_ok;

  if not coalesce(v_profile_ok, false) then
    raise exception 'subscription_usage_actor_unavailable' using errcode = '42501';
  end if;

  select
    s.provider_account_id,
    s.status,
    s.current_period_start,
    s.current_period_end,
    s.grace_ends_at,
    pa.provider_type,
    pa.salon_id
  into
    v_provider_account_id,
    v_subscription_status,
    v_period_start,
    v_period_end,
    v_grace_ends_at,
    v_provider_type,
    v_salon_id
  from public.provider_subscriptions s
  join public.provider_accounts pa on pa.id = s.provider_account_id
  where s.id = p_subscription_id
    and pa.status = 'active'
  for share of s, pa;

  if not found then
    raise exception 'subscription_usage_subscription_unavailable' using errcode = '42501';
  end if;

  if v_subscription_status not in ('pending','trialing','active','past_due','grace_period','incomplete')
     or v_period_start is null
     or v_period_end is null then
    raise exception 'subscription_usage_period_unavailable' using errcode = '42501';
  end if;

  if v_provider_type = 'independent' then
    select exists (
      select 1
      from public.provider_account_memberships m
      where m.provider_account_id = v_provider_account_id
        and m.user_id = v_actor
        and m.active
    ) into v_member;
  elsif v_provider_type = 'salon' then
    select exists (
      select 1
      from public.salon_memberships m
      where m.salon_id = v_salon_id
        and m.user_id = v_actor
        and m.active
    ) into v_member;
  end if;

  if not coalesce(v_member, false) then
    raise exception 'subscription_usage_membership_required' using errcode = '42501';
  end if;

  insert into private.subscription_usage_events (
    provider_account_id,
    subscription_id,
    feature_key,
    period_start,
    period_end,
    units,
    idempotency_key,
    source_reference,
    actor_user_id,
    metadata
  ) values (
    v_provider_account_id,
    p_subscription_id,
    p_feature_key,
    v_period_start,
    v_period_end,
    p_units,
    p_idempotency_key,
    p_source_reference,
    v_actor,
    p_metadata
  )
  on conflict (subscription_id, feature_key, period_start, idempotency_key)
  do nothing
  returning id into v_event_id;

  if v_event_id is null then
    v_duplicate := true;
    select e.id, e.units, e.source_reference, e.metadata
      into v_event_id, v_existing_units, v_existing_source, v_existing_metadata
    from private.subscription_usage_events e
    where e.subscription_id = p_subscription_id
      and e.feature_key = p_feature_key
      and e.period_start = v_period_start
      and e.idempotency_key = p_idempotency_key;

    if v_existing_units is distinct from p_units
       or v_existing_source is distinct from p_source_reference
       or v_existing_metadata is distinct from p_metadata then
      raise exception 'subscription_usage_idempotency_conflict' using errcode = '23505';
    end if;

    select u.used_value into v_used_value
    from public.subscription_usage u
    where u.subscription_id = p_subscription_id
      and u.feature_key = p_feature_key
      and u.period_start = v_period_start;
  else
    insert into public.subscription_usage (
      provider_account_id,
      subscription_id,
      feature_key,
      period_start,
      period_end,
      used_value,
      limit_snapshot,
      updated_at
    ) values (
      v_provider_account_id,
      p_subscription_id,
      p_feature_key,
      v_period_start,
      v_period_end,
      p_units,
      null,
      now()
    )
    on conflict (subscription_id, feature_key, period_start)
    do update set
      used_value = public.subscription_usage.used_value + excluded.used_value,
      period_end = excluded.period_end,
      updated_at = now()
    returning used_value into v_used_value;
  end if;

  return jsonb_build_object(
    'event_id', v_event_id,
    'duplicate', v_duplicate,
    'provider_account_id', v_provider_account_id,
    'subscription_id', p_subscription_id,
    'feature_key', p_feature_key,
    'period_start', v_period_start,
    'period_end', v_period_end,
    'units_recorded', p_units,
    'used_value', coalesce(v_used_value, 0),
    'limit_enforced', false
  );
end;
$function$;

revoke all on function public.record_subscription_usage(uuid, text, numeric, text, text, jsonb) from public, anon, service_role;
grant execute on function public.record_subscription_usage(uuid, text, numeric, text, text, jsonb) to authenticated;
