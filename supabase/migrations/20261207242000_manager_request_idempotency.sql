begin;

create table if not exists public.manager_request_idempotency (
  id bigserial primary key,
  salon_id uuid not null references public.salons(id) on delete cascade,
  submitted_by uuid not null references auth.users(id) on delete cascade,
  idempotency_key uuid not null,
  request_payload jsonb not null,
  request_id uuid references public.manager_requests(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (salon_id, submitted_by, idempotency_key)
);

create index if not exists manager_request_idempotency_created_at_idx
  on public.manager_request_idempotency(created_at);

alter table public.manager_request_idempotency enable row level security;
revoke all on public.manager_request_idempotency from public, anon, authenticated;
grant select, insert, update, delete on public.manager_request_idempotency to service_role;
grant usage, select on sequence public.manager_request_idempotency_id_seq to service_role;

create or replace function public.submit_manager_request_for_salon(
  p_actor uuid,
  p_salon uuid,
  p_branch uuid,
  p_request_type text,
  p_priority text,
  p_title text,
  p_description text,
  p_incident_category text,
  p_incident_occurred_at timestamptz,
  p_idempotency_key uuid
) returns jsonb
language plpgsql
security definer
set search_path=public
as $function$
declare
  v_request public.manager_requests%rowtype;
  v_payload jsonb;
  v_key_row public.manager_request_idempotency%rowtype;
  v_replayed boolean := false;
begin
  if p_idempotency_key is null then raise exception 'idempotency_key_required'; end if;
  if not public.has_salon_membership(p_actor,p_salon,array['manager']) then
    raise exception 'forbidden';
  end if;
  if p_request_type is null or p_request_type not in (
    'staffing','cross_branch_support','permanent_transfer','branch_resources',
    'policy_change','incident_escalation','service_improvement','pricing_concern','other'
  ) then raise exception 'invalid_request_type'; end if;
  if p_priority is null or p_priority not in ('low','normal','high','urgent') then
    raise exception 'invalid_priority';
  end if;
  if p_title is null or char_length(trim(p_title)) not between 3 and 160 then
    raise exception 'invalid_title';
  end if;
  if p_description is null or char_length(trim(p_description)) not between 1 and 5000 then
    raise exception 'invalid_description';
  end if;
  if not exists (
    select 1 from public.salon_branch_assignments a
    where a.salon_id=p_salon and a.user_id=p_actor and a.branch_id=p_branch and a.active
  ) then raise exception 'branch_forbidden'; end if;
  if not exists(select 1 from public.salon_branches where id=p_branch and salon_id=p_salon and active) then
    raise exception 'invalid_branch';
  end if;
  if p_request_type='incident_escalation' and (
    p_incident_category is null or p_incident_category not in (
      'customer_safety','staff_safety','property_damage','cash_discrepancy',
      'service_quality','data_privacy','system_outage','harassment','security','other'
    )
  ) then raise exception 'incident_category_required'; end if;

  v_payload := jsonb_build_object(
    'branch_id',p_branch,'request_type',p_request_type,'priority',p_priority,
    'title',trim(p_title),'description',trim(p_description),
    'incident_category',case when p_request_type='incident_escalation' then p_incident_category else null end,
    'incident_occurred_at',case when p_request_type='incident_escalation' then p_incident_occurred_at else null end
  );

  insert into public.manager_request_idempotency(
    salon_id,submitted_by,idempotency_key,request_payload
  ) values(p_salon,p_actor,p_idempotency_key,v_payload)
  on conflict(salon_id,submitted_by,idempotency_key) do nothing;

  select * into v_key_row from public.manager_request_idempotency
  where salon_id=p_salon and submitted_by=p_actor and idempotency_key=p_idempotency_key
  for update;

  if v_key_row.request_payload is distinct from v_payload then
    raise exception 'idempotency_key_reused';
  end if;

  if v_key_row.request_id is not null then
    select * into v_request from public.manager_requests
    where id=v_key_row.request_id and salon_id=p_salon;
    if not found then raise exception 'idempotency_record_inconsistent'; end if;
    v_replayed := true;
  else
    insert into public.manager_requests(
      salon_id,origin_branch_id,submitted_by,request_type,priority,title,description,
      incident_category,incident_occurred_at
    ) values (
      p_salon,p_branch,p_actor,p_request_type,p_priority,trim(p_title),trim(p_description),
      case when p_request_type='incident_escalation' then p_incident_category else null end,
      case when p_request_type='incident_escalation' then p_incident_occurred_at else null end
    ) returning * into v_request;

    update public.manager_request_idempotency set request_id=v_request.id
    where id=v_key_row.id;

    insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id,meta)
    values(
      p_actor,p_salon,'manager_request.submit','manager_request',v_request.id::text,
      jsonb_build_object('request_type',p_request_type,'priority',p_priority,
        'branch_id',p_branch,'incident_category',v_request.incident_category,
        'idempotency_key',p_idempotency_key)
    );

    insert into public.notifications(user_id,salon_id,title,body)
    select m.user_id,p_salon,
      case when p_request_type='incident_escalation' then 'New incident escalation' else 'New manager request' end,
      case when p_request_type='incident_escalation'
        then 'A branch manager submitted an incident escalation for admin triage.'
        else 'A branch manager submitted an operational request for admin review.'
      end
    from public.salon_memberships m
    where m.salon_id=p_salon and m.active and m.role in ('admin','owner');
  end if;

  return jsonb_build_object(
    'id',v_request.id,'status',v_request.status,'created_at',v_request.created_at,
    'replayed',v_replayed
  );
end;
$function$;

revoke all on function public.submit_manager_request_for_salon(uuid,uuid,uuid,text,text,text,text,text,timestamptz,uuid) from public,anon,authenticated;
grant execute on function public.submit_manager_request_for_salon(uuid,uuid,uuid,text,text,text,text,text,timestamptz,uuid) to service_role;

commit;