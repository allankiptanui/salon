-- Canonical reconstruction from the live Supabase catalog.
-- Applied live migration: 20261229161333
-- Original migration bytes were not recovered; this source records the
-- verified live table/function definition for repository reconciliation.

begin;

create table public.workforce_schedule_operations (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  actor_id uuid not null references public.profiles(id),
  idempotency_key text not null
    check (length(btrim(idempotency_key)) between 8 and 100),
  action text not null check (action in ('create','delete')),
  payload jsonb not null check (jsonb_typeof(payload) = 'object'),
  schedule_id uuid not null,
  created_at timestamptz not null default now(),
  unique (salon_id, actor_id, idempotency_key)
);

alter table public.workforce_schedule_operations enable row level security;

revoke all on table public.workforce_schedule_operations
  from public, anon, authenticated;

grant all on table public.workforce_schedule_operations to service_role;

create or replace function public.manage_workforce_schedule_for_salon(
  p_actor uuid,
  p_salon uuid,
  p_action text,
  p_idempotency_key text,
  p_user_id uuid default null,
  p_branch_id uuid default null,
  p_weekday integer default null,
  p_start_time time without time zone default null,
  p_end_time time without time zone default null,
  p_schedule_id uuid default null
) returns uuid
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_actor_role text;
  v_target_role text;
  v_locked_id uuid;
  v_schedule public.workforce_schedules%rowtype;
  v_existing public.workforce_schedule_operations%rowtype;
  v_payload jsonb;
  v_schedule_id uuid;
begin
  if p_actor is null or p_salon is null or p_action is null
    or p_action not in ('create','delete')
    or length(pg_catalog.btrim(coalesce(p_idempotency_key,''))) not between 8 and 100 then
    raise exception 'invalid_schedule_operation';
  end if;

  if p_action = 'create' then
    if p_user_id is null or p_branch_id is null or p_weekday is null
      or p_weekday not between 0 and 6 or p_start_time is null or p_end_time is null
      or p_end_time <= p_start_time or p_schedule_id is not null then
      raise exception 'invalid_schedule_details';
    end if;
    v_payload := pg_catalog.jsonb_build_object(
      'action',p_action,'user_id',p_user_id,'branch_id',p_branch_id,
      'weekday',p_weekday,'start_time',p_start_time,'end_time',p_end_time
    );
  else
    if p_schedule_id is null or p_user_id is not null or p_branch_id is not null
      or p_weekday is not null or p_start_time is not null or p_end_time is not null then
      raise exception 'invalid_schedule_details';
    end if;
    v_payload := pg_catalog.jsonb_build_object('action',p_action,'schedule_id',p_schedule_id);
  end if;

  -- Stable lock order: salon -> idempotency key -> actor profile -> actor membership.
  select s.id into v_locked_id
  from public.salons s
  where s.id = p_salon and s.active
  for share;
  if not found then raise exception 'salon_not_found'; end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    p_salon::text||':workforce-schedule:'||p_actor::text||':'||p_idempotency_key,0
  ));

  select p.id into v_locked_id
  from public.profiles p
  where p.id = p_actor and p.suspended_at is null and p.deleted_at is null
  for share;
  if not found then raise exception 'forbidden'; end if;

  select m.role into v_actor_role
  from public.salon_memberships m
  where m.salon_id = p_salon and m.user_id = p_actor and m.active
  for share;
  if not found or v_actor_role not in ('admin','owner') then
    raise exception 'forbidden';
  end if;

  select * into v_existing
  from public.workforce_schedule_operations o
  where o.salon_id=p_salon and o.actor_id=p_actor and o.idempotency_key=p_idempotency_key
  for update;

  if found then
    if v_existing.action is distinct from p_action or v_existing.payload is distinct from v_payload then
      raise exception 'schedule_idempotency_conflict';
    end if;
    return v_existing.schedule_id;
  end if;

  if p_action='create' then
    select b.id into v_locked_id
    from public.salon_branches b
    where b.id=p_branch_id and b.salon_id=p_salon and b.active
    for share;
    if not found then raise exception 'branch_not_found'; end if;

    select p.id into v_locked_id
    from public.profiles p
    where p.id=p_user_id and p.suspended_at is null and p.deleted_at is null
    for share;
    if not found then raise exception 'invalid_assignment'; end if;

    select m.role into v_target_role
    from public.salon_memberships m
    where m.salon_id=p_salon and m.user_id=p_user_id and m.active
    for share;
    if not found or v_target_role not in ('manager','receptionist') then
      raise exception 'invalid_assignment';
    end if;

    perform 1
    from public.salon_branch_assignments a
    where a.salon_id=p_salon and a.branch_id=p_branch_id
      and a.user_id=p_user_id and a.active
    for share;
    if not found then raise exception 'invalid_assignment'; end if;

    insert into public.workforce_schedules(
      salon_id,branch_id,user_id,weekday,start_time,end_time,assigned_by
    ) values (
      p_salon,p_branch_id,p_user_id,p_weekday,p_start_time,p_end_time,p_actor
    ) returning id into v_schedule_id;
  else
    select * into v_schedule
    from public.workforce_schedules s
    where s.id=p_schedule_id and s.salon_id=p_salon
    for update;
    if not found then raise exception 'schedule_not_found'; end if;
    v_schedule_id := v_schedule.id;
    delete from public.workforce_schedules
    where id=v_schedule.id and salon_id=p_salon;
  end if;

  insert into public.workforce_schedule_operations(
    salon_id,actor_id,idempotency_key,action,payload,schedule_id
  ) values (p_salon,p_actor,p_idempotency_key,p_action,v_payload,v_schedule_id);

  insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id,meta)
  values (
    p_actor,p_salon,
    case when p_action='create' then 'workforce.schedule_created' else 'workforce.schedule_deleted' end,
    'workforce_schedule',v_schedule_id::text,
    case when p_action='create' then v_payload else
      pg_catalog.jsonb_build_object('action','delete','schedule_id',v_schedule_id,
        'branch_id',v_schedule.branch_id,'user_id',v_schedule.user_id,
        'weekday',v_schedule.weekday,'start_time',v_schedule.start_time,'end_time',v_schedule.end_time)
    end || pg_catalog.jsonb_build_object('idempotency_key',p_idempotency_key)
  );

  return v_schedule_id;
end;
$function$;

revoke all on function public.manage_workforce_schedule_for_salon(
  uuid,uuid,text,text,uuid,uuid,integer,time without time zone,
  time without time zone,uuid
) from public, anon, authenticated;

grant execute on function public.manage_workforce_schedule_for_salon(
  uuid,uuid,text,text,uuid,uuid,integer,time without time zone,
  time without time zone,uuid
) to service_role;

comment on function public.manage_workforce_schedule_for_salon(
  uuid,uuid,text,text,uuid,uuid,integer,time without time zone,
  time without time zone,uuid
) is
  'Atomically creates or deletes tenant-scoped workforce schedules after active actor and target-assignment validation; records idempotency and audit in the same transaction.';

commit;
