
create table private.subscription_usage_events (
  id uuid primary key default gen_random_uuid(),
  provider_account_id uuid not null,
  subscription_id uuid not null,
  usage_id uuid null references public.subscription_usage(id) on delete restrict,
  feature_key text not null,
  period_start timestamptz not null,
  period_end timestamptz not null,
  idempotency_key text not null,
  delta numeric not null,
  limit_snapshot numeric null,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  constraint subscription_usage_events_period_check check (period_end > period_start),
  constraint subscription_usage_events_delta_check check (delta > 0),
  constraint subscription_usage_events_limit_check check (limit_snapshot is null or limit_snapshot >= 0),
  constraint subscription_usage_events_feature_key_check check (length(btrim(feature_key)) between 1 and 128),
  constraint subscription_usage_events_idempotency_key_check check (length(btrim(idempotency_key)) between 8 and 200),
  constraint subscription_usage_events_provider_account_id_fkey
    foreign key (provider_account_id) references public.provider_accounts(id) on delete restrict,
  constraint subscription_usage_events_subscription_provider_fkey
    foreign key (subscription_id, provider_account_id)
    references public.provider_subscriptions(id, provider_account_id) on delete restrict,
  constraint subscription_usage_events_idempotency_unique
    unique (provider_account_id, idempotency_key)
);

alter table private.subscription_usage_events enable row level security;
revoke all on table private.subscription_usage_events from public, anon, authenticated, service_role;

create or replace function public.record_provider_subscription_usage_event(
  p_actor_id uuid,
  p_provider_account_id uuid,
  p_subscription_id uuid,
  p_feature_key text,
  p_period_start timestamptz,
  p_period_end timestamptz,
  p_delta numeric,
  p_idempotency_key text,
  p_limit_snapshot numeric default null
)
returns table (
  usage_id uuid,
  used_value numeric,
  was_duplicate boolean
)
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_event_id uuid;
  v_existing private.subscription_usage_events%rowtype;
  v_usage_id uuid;
  v_used_value numeric;
  v_provider_type text;
begin
  if p_actor_id is null
     or p_provider_account_id is null
     or p_subscription_id is null
     or p_period_start is null
     or p_period_end is null
     or p_delta is null
     or p_feature_key is null
     or p_idempotency_key is null then
    raise exception 'usage_event_invalid_arguments' using errcode = '22023';
  end if;

  if length(btrim(p_feature_key)) not between 1 and 128
     or length(btrim(p_idempotency_key)) not between 8 and 200
     or p_period_end <= p_period_start
     or p_delta <= 0
     or p_delta::text in ('NaN', 'Infinity', '-Infinity')
     or (p_limit_snapshot is not null and
         (p_limit_snapshot < 0 or p_limit_snapshot::text in ('NaN', 'Infinity', '-Infinity'))) then
    raise exception 'usage_event_invalid_values' using errcode = '22023';
  end if;

  if not exists (
    select 1
    from public.profiles p
    where p.id = p_actor_id
      and p.suspended_at is null
      and p.deleted_at is null
  ) then
    raise exception 'usage_event_actor_unavailable' using errcode = '42501';
  end if;

  select pa.provider_type
    into v_provider_type
  from public.provider_accounts pa
  where pa.id = p_provider_account_id
    and pa.status = 'active';

  if not found then
    raise exception 'usage_event_provider_unavailable' using errcode = '42501';
  end if;

  if v_provider_type = 'independent' then
    if not exists (
      select 1 from public.provider_account_memberships pam
      where pam.provider_account_id = p_provider_account_id
        and pam.user_id = p_actor_id
        and pam.active = true
    ) then
      raise exception 'usage_event_provider_membership_required' using errcode = '42501';
    end if;
  elsif v_provider_type = 'salon' then
    if not exists (
      select 1
      from public.provider_accounts pa
      join public.salon_memberships sm on sm.salon_id = pa.salon_id
      where pa.id = p_provider_account_id
        and sm.user_id = p_actor_id
        and sm.active = true
    ) then
      raise exception 'usage_event_provider_membership_required' using errcode = '42501';
    end if;
  else
    raise exception 'usage_event_provider_type_invalid' using errcode = '22023';
  end if;

  if not exists (
    select 1
    from public.provider_subscriptions ps
    where ps.id = p_subscription_id
      and ps.provider_account_id = p_provider_account_id
      and ps.status in ('trialing', 'active', 'past_due', 'grace_period')
      and ps.current_period_start = p_period_start
      and ps.current_period_end = p_period_end
  ) then
    raise exception 'usage_event_subscription_period_invalid' using errcode = '42501';
  end if;

  insert into private.subscription_usage_events (
    provider_account_id, subscription_id, feature_key,
    period_start, period_end, idempotency_key, delta,
    limit_snapshot, created_by
  )
  values (
    p_provider_account_id, p_subscription_id, btrim(p_feature_key),
    p_period_start, p_period_end, btrim(p_idempotency_key), p_delta,
    p_limit_snapshot, p_actor_id
  )
  on conflict (provider_account_id, idempotency_key) do nothing
  returning id into v_event_id;

  if v_event_id is null then
    select e.*
      into v_existing
    from private.subscription_usage_events e
    where e.provider_account_id = p_provider_account_id
      and e.idempotency_key = btrim(p_idempotency_key);

    if not found then
      raise exception 'usage_event_idempotency_resolution_failed' using errcode = '40001';
    end if;

    if v_existing.subscription_id is distinct from p_subscription_id
       or v_existing.feature_key is distinct from btrim(p_feature_key)
       or v_existing.period_start is distinct from p_period_start
       or v_existing.period_end is distinct from p_period_end
       or v_existing.delta is distinct from p_delta
       or v_existing.limit_snapshot is distinct from p_limit_snapshot then
      raise exception 'usage_event_idempotency_conflict' using errcode = '23505';
    end if;

    select u.id, u.used_value
      into v_usage_id, v_used_value
    from public.subscription_usage u
    where u.id = v_existing.usage_id;

    if not found then
      raise exception 'usage_event_usage_row_missing' using errcode = '40001';
    end if;

    return query select v_usage_id, v_used_value, true;
    return;
  end if;

  insert into public.subscription_usage (
    provider_account_id, subscription_id, feature_key,
    period_start, period_end, used_value, limit_snapshot, updated_at
  )
  values (
    p_provider_account_id, p_subscription_id, btrim(p_feature_key),
    p_period_start, p_period_end, p_delta, p_limit_snapshot, now()
  )
  on conflict (subscription_id, feature_key, period_start)
  do update set
    used_value = public.subscription_usage.used_value + excluded.used_value,
    updated_at = now()
  returning id, public.subscription_usage.used_value
    into v_usage_id, v_used_value;

  update private.subscription_usage_events
  set usage_id = v_usage_id
  where id = v_event_id;

  return query select v_usage_id, v_used_value, false;
end;
$function$;

revoke all on function public.record_provider_subscription_usage_event(
  uuid, uuid, uuid, text, timestamptz, timestamptz, numeric, text, numeric
) from public, anon, authenticated;
grant execute on function public.record_provider_subscription_usage_event(
  uuid, uuid, uuid, text, timestamptz, timestamptz, numeric, text, numeric
) to service_role;
