-- Forward-only hardening: source and destination transfer approvals
-- must be performed by two distinct authenticated actors.
begin;

create or replace function private.inventory_approve_transfer_v1(
  p_salon_id uuid,p_movement_id uuid,p_branch_side text,p_decision text,p_reason text default null
) returns jsonb
language plpgsql security definer set search_path = ''
as $fn$
declare
  v_actor uuid := (select auth.uid());
  v_header public.inventory_movement_headers%rowtype;
  v_branch uuid;
  v_capability text := 'approve_transfer';
  v_request_event public.inventory_control_events%rowtype;
  v_amount numeric(30,6) := 0;
  v_amount_minor bigint;
  v_source_approved boolean;
  v_destination_approved boolean;
begin
  if v_actor is null or p_salon_id is null or p_movement_id is null
     or p_branch_side is null or p_branch_side not in ('source','destination')
     or p_decision is null or p_decision not in ('approve','reject')
     or (p_decision='reject' and length(btrim(coalesce(p_reason,'')))<3)
     or (p_reason is not null and length(p_reason)>1000) then
    raise exception using errcode='22023',message='inventory_transfer_approval_invalid';
  end if;

  select * into v_header
  from public.inventory_movement_headers h
  where h.salon_id=p_salon_id and h.id=p_movement_id
    and h.movement_type='transfer'
  for update;
  if not found or v_header.lifecycle_state not in ('requested','approved') then
    raise exception using errcode='55000',message='inventory_transfer_not_reviewable';
  end if;

  v_branch := case when p_branch_side='source'
    then v_header.source_branch_id else v_header.destination_branch_id end;
  if not private.has_inventory_capability_v1(p_salon_id,v_branch,v_capability) then
    raise exception using errcode='42501',message='inventory_transfer_approval_forbidden';
  end if;
  if v_actor=v_header.requested_by then
    raise exception using errcode='42501',message='inventory_self_approval_forbidden';
  end if;

  -- The two branch approvals are independent controls. A single actor must
  -- never satisfy both sides, even when assigned to both branches.
  if p_decision='approve' and exists (
    select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text and e.actor_id=v_actor
      and e.event_type=case when p_branch_side='source'
        then 'transfer.destination_approved' else 'transfer.source_approved' end
  ) then
    raise exception using errcode='42501',message='inventory_transfer_dual_reviewers_must_be_distinct';
  end if;

  select * into v_request_event
  from public.inventory_control_events e
  where e.salon_id=p_salon_id and e.entity_type='movement_header'
    and e.entity_id=p_movement_id::text and e.event_type='transfer.requested'
  order by e.occurred_at asc limit 1;
  if not found then
    raise exception using errcode='55000',message='inventory_transfer_request_event_missing';
  end if;

  select coalesce(sum(
    (line->>'quantity_base')::numeric *
    coalesce((
      select c.average_unit_cost_minor
      from public.inventory_branch_costing c
      where c.salon_id=p_salon_id and c.branch_id=v_header.source_branch_id
        and c.variant_id=(line->>'variant_id')::uuid
    ),0)
  ),0) into v_amount
  from jsonb_array_elements(v_request_event.metadata->'lines') as x(line);
  v_amount_minor := ceil(v_amount)::bigint;

  if p_decision='approve' and not private.inventory_can_approve_v1(
    p_salon_id,v_branch,v_capability,v_header.requested_by,v_amount_minor
  ) then
    raise exception using errcode='42501',message='inventory_transfer_approval_limit_exceeded';
  end if;

  if exists (
    select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text
      and e.event_type=case when p_branch_side='source'
        then 'transfer.source_approved' else 'transfer.destination_approved' end
  ) then
    raise exception using errcode='55000',message='inventory_transfer_side_already_reviewed';
  end if;

  insert into public.inventory_control_events(
    salon_id,branch_id,actor_id,event_type,entity_type,entity_id,
    correlation_id,reason,metadata
  ) values (
    p_salon_id,v_branch,v_actor,
    case
      when p_decision='reject' then 'transfer.'||p_branch_side||'_rejected'
      when p_branch_side='source' then 'transfer.source_approved'
      else 'transfer.destination_approved'
    end,
    'movement_header',p_movement_id::text,p_movement_id,
    coalesce(nullif(btrim(p_reason),''), 'Transfer '||p_branch_side||' branch '||p_decision),
    jsonb_build_object('branch_side',p_branch_side,'decision',p_decision,
      'estimated_value_minor',v_amount_minor)
  );

  if p_decision='reject' then
    update public.inventory_movement_headers
    set lifecycle_state='rejected'
    where salon_id=p_salon_id and id=p_movement_id;
    return jsonb_build_object('movement_id',p_movement_id,'state','rejected','reviewed_by',v_actor);
  end if;

  select exists (
    select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text and e.event_type='transfer.source_approved'
  ) into v_source_approved;
  select exists (
    select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text and e.event_type='transfer.destination_approved'
  ) into v_destination_approved;

  if v_source_approved and v_destination_approved then
    update public.inventory_movement_headers
    set lifecycle_state='approved',approved_by=v_actor,approved_at=clock_timestamp()
    where salon_id=p_salon_id and id=p_movement_id;
  end if;

  return jsonb_build_object(
    'movement_id',p_movement_id,
    'state',case when v_source_approved and v_destination_approved then 'approved' else 'awaiting_other_branch' end,
    'source_approved',v_source_approved,
    'destination_approved',v_destination_approved
  );
end
$fn$;

commit;
