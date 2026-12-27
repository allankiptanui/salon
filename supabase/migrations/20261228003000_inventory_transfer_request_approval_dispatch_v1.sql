-- Controlled inter-branch transfer request, dual approval and dispatch.
-- Source-only: no live database changes are made by this commit.
begin;

create or replace function private.inventory_request_transfer_v1(
  p_salon_id uuid,
  p_source_branch_id uuid,
  p_destination_branch_id uuid,
  p_transit_location_id uuid,
  p_transit_custody_account_id uuid,
  p_reason text,
  p_lines jsonb,
  p_idempotency_key text
) returns jsonb
language plpgsql security definer set search_path = ''
as $fn$
declare
  v_actor uuid := (select auth.uid());
  v_payload jsonb;
  v_digest bytea;
  v_existing public.inventory_idempotency%rowtype;
  v_header_id uuid;
  v_transit_custody_id uuid;
  v_transit_custodian_id uuid;
  v_line jsonb;
  v_variant uuid;
  v_batch uuid;
  v_source_location uuid;
  v_source_custody uuid;
  v_destination_location uuid;
  v_destination_custody uuid;
  v_quantity numeric(18,6);
  v_line_count integer := 0;
  v_result jsonb;
begin
  if v_actor is null or p_salon_id is null
     or p_source_branch_id is null or p_destination_branch_id is null
     or p_source_branch_id = p_destination_branch_id
     or p_transit_location_id is null or p_transit_custody_account_id is null
     or length(btrim(coalesce(p_reason,''))) not between 3 and 1000
     or p_lines is null or jsonb_typeof(p_lines) is distinct from 'array'
     or jsonb_array_length(p_lines) not between 1 and 100
     or p_idempotency_key is null
     or length(p_idempotency_key) not between 16 and 128 then
    raise exception using errcode='22023',message='inventory_transfer_request_invalid';
  end if;

  if not private.has_inventory_capability_v1(p_salon_id,p_source_branch_id,'request_transfer')
     or not private.has_inventory_capability_v1(p_salon_id,p_destination_branch_id,'receive_transfer') then
    raise exception using errcode='42501',message='inventory_transfer_request_forbidden';
  end if;

  if not exists (
    select 1 from public.inventory_locations l
    join public.inventory_custody_accounts ca
      on ca.salon_id=l.salon_id and ca.branch_id=l.branch_id and ca.location_id=l.id
    where l.salon_id=p_salon_id and l.branch_id=p_source_branch_id
      and l.id=p_transit_location_id and l.active
      and ca.id=p_transit_custody_account_id and ca.active
      and ca.account_type='in_transit'
      and ca.custodian_user_id is not null
      and nullif(btrim(ca.external_reference),'') is not null
  ) then
    raise exception using errcode='23503',message='inventory_transfer_transit_custody_unavailable';
  end if;

  v_payload := jsonb_build_object(
    'source_branch_id',p_source_branch_id,
    'destination_branch_id',p_destination_branch_id,
    'transit_location_id',p_transit_location_id,
    'transit_custody_account_id',p_transit_custody_account_id,
    'reason',btrim(p_reason),'lines',p_lines
  );
  v_digest := extensions.digest(convert_to(v_payload::text,'UTF8'),'sha256');

  insert into public.inventory_idempotency(
    salon_id,actor_id,operation,idempotency_key,request_sha256
  ) values(p_salon_id,v_actor,'request_transfer_v1',p_idempotency_key,v_digest)
  on conflict(salon_id,actor_id,operation,idempotency_key) do nothing;

  select * into v_existing
  from public.inventory_idempotency i
  where i.salon_id=p_salon_id and i.actor_id=v_actor
    and i.operation='request_transfer_v1'
    and i.idempotency_key=p_idempotency_key
  for update;

  if v_existing.request_sha256 is distinct from v_digest then
    raise exception using errcode='22000',message='inventory_idempotency_key_payload_mismatch';
  end if;
  if v_existing.state='completed' then return v_existing.result; end if;
  if v_existing.state='processing' and v_existing.created_at < now()-interval '1 second' then
    raise exception using errcode='55000',message='inventory_idempotency_processing';
  end if;

  for v_line in select value from jsonb_array_elements(p_lines) loop
    v_line_count := v_line_count + 1;
    if jsonb_typeof(v_line) is distinct from 'object'
       or not (v_line ?& array[
         'variant_id','quantity_base','source_location_id',
         'source_custody_account_id','destination_location_id',
         'destination_custody_account_id'
       ]) then
      raise exception using errcode='22023',message='inventory_transfer_line_invalid';
    end if;
    v_variant := (v_line->>'variant_id')::uuid;
    v_batch := nullif(v_line->>'batch_id','')::uuid;
    v_quantity := (v_line->>'quantity_base')::numeric;
    v_source_location := (v_line->>'source_location_id')::uuid;
    v_source_custody := (v_line->>'source_custody_account_id')::uuid;
    v_destination_location := (v_line->>'destination_location_id')::uuid;
    v_destination_custody := (v_line->>'destination_custody_account_id')::uuid;

    if v_quantity is null or v_quantity <= 0
       or v_quantity > 999999999999.999999 then
      raise exception using errcode='22023',message='inventory_transfer_quantity_invalid';
    end if;
    if not exists (
      select 1 from public.inventory_variants v
      where v.salon_id=p_salon_id and v.id=v_variant and v.active
        and v.tracking_mode <> 'serial'
    ) then
      raise exception using errcode='23503',message='inventory_transfer_variant_unavailable';
    end if;
    if not exists (
      select 1 from public.inventory_locations l
      join public.inventory_custody_accounts ca
        on ca.salon_id=l.salon_id and ca.branch_id=l.branch_id and ca.location_id=l.id
      where l.salon_id=p_salon_id and l.branch_id=p_source_branch_id
        and l.id=v_source_location and l.active
        and ca.id=v_source_custody and ca.active
        and ca.account_type in ('location','staff')
    ) or not exists (
      select 1 from public.inventory_locations l
      join public.inventory_custody_accounts ca
        on ca.salon_id=l.salon_id and ca.branch_id=l.branch_id and ca.location_id=l.id
      where l.salon_id=p_salon_id and l.branch_id=p_destination_branch_id
        and l.id=v_destination_location and l.active
        and ca.id=v_destination_custody and ca.active
        and ca.account_type in ('location','staff')
    ) then
      raise exception using errcode='23503',message='inventory_transfer_endpoint_unavailable';
    end if;
    if v_batch is not null and not exists (
      select 1 from public.inventory_batches b
      where b.salon_id=p_salon_id and b.variant_id=v_variant and b.id=v_batch
        and b.recalled_at is null
        and (b.expires_on is null or b.expires_on >= current_date)
    ) then
      raise exception using errcode='23503',message='inventory_transfer_batch_unavailable';
    end if;
    if exists (
      select 1 from public.inventory_variants v
      where v.salon_id=p_salon_id and v.id=v_variant and v.tracking_mode='batch'
    ) and v_batch is null then
      raise exception using errcode='22023',message='inventory_transfer_batch_required';
    end if;
  end loop;

  insert into public.inventory_movement_headers(
    salon_id,branch_id,movement_type,lifecycle_state,
    source_branch_id,destination_branch_id,reason,requested_by,requested_at
  ) values (
    p_salon_id,p_source_branch_id,'transfer','requested',
    p_source_branch_id,p_destination_branch_id,btrim(p_reason),v_actor,clock_timestamp()
  ) returning id into v_header_id;

  -- A shared in-transit account would pool quantities from unrelated
  -- transfers. Create a dedicated custody identity for this transfer while
  -- retaining the named transporter from the validated source account.
  select ca.custodian_user_id into v_transit_custodian_id
  from public.inventory_custody_accounts ca
  where ca.salon_id=p_salon_id and ca.branch_id=p_source_branch_id
    and ca.id=p_transit_custody_account_id and ca.active
    and ca.account_type='in_transit';
  if v_transit_custodian_id is null then
    raise exception using errcode='23503',message='inventory_transfer_transit_custodian_missing';
  end if;

  insert into public.inventory_custody_accounts(
    salon_id,branch_id,location_id,account_type,custodian_user_id,external_reference,active
  ) values(
    p_salon_id,p_source_branch_id,p_transit_location_id,'in_transit',
    v_transit_custodian_id,'transfer:'||v_header_id::text,true
  ) returning id into v_transit_custody_id;

  insert into public.inventory_control_events(
    salon_id,branch_id,actor_id,event_type,entity_type,entity_id,
    correlation_id,reason,metadata
  ) values (
    p_salon_id,p_source_branch_id,v_actor,'transfer.requested',
    'movement_header',v_header_id::text,v_header_id,btrim(p_reason),
    jsonb_build_object(
      'source_branch_id',p_source_branch_id,
      'destination_branch_id',p_destination_branch_id,
      'transit_location_id',p_transit_location_id,
      'transit_custody_account_id',v_transit_custody_id,
      'transit_custodian_user_id',v_transit_custodian_id,
      'transit_reference','transfer:'||v_header_id::text,
      'lines',p_lines
    )
  );

  v_result := jsonb_build_object(
    'movement_id',v_header_id,'state','requested',
    'source_branch_id',p_source_branch_id,
    'destination_branch_id',p_destination_branch_id,
    'transit_custody_account_id',v_transit_custody_id,
    'line_count',v_line_count
  );
  update public.inventory_idempotency
  set state='completed',result=v_result,completed_at=clock_timestamp()
  where id=v_existing.id;
  return v_result;
end
$fn$;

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

create or replace function private.inventory_dispatch_transfer_v1(
  p_salon_id uuid,p_movement_id uuid
) returns jsonb
language plpgsql security definer set search_path = ''
as $fn$
declare
  v_actor uuid := (select auth.uid());
  v_header public.inventory_movement_headers%rowtype;
  v_request_event public.inventory_control_events%rowtype;
  v_line jsonb;
  v_variant uuid;
  v_batch uuid;
  v_source_location uuid;
  v_source_custody uuid;
  v_quantity numeric(18,6);
  v_transit_location uuid;
  v_transit_custody uuid;
  v_unit_cost numeric(20,6);
  v_rows integer;
  v_count integer := 0;
  v_total numeric(30,6) := 0;
begin
  if v_actor is null or p_salon_id is null or p_movement_id is null then
    raise exception using errcode='22023',message='inventory_transfer_dispatch_invalid';
  end if;

  select * into v_header
  from public.inventory_movement_headers h
  where h.salon_id=p_salon_id and h.id=p_movement_id
    and h.movement_type='transfer'
  for update;
  if not found then
    raise exception using errcode='P0002',message='inventory_transfer_not_found';
  end if;
  if not private.has_inventory_capability_v1(
    p_salon_id,v_header.source_branch_id,'dispatch_transfer'
  ) then
    raise exception using errcode='42501',message='inventory_transfer_dispatch_forbidden';
  end if;
  if v_header.lifecycle_state='dispatched' then
    return jsonb_build_object('movement_id',p_movement_id,'state','dispatched','already_dispatched',true);
  end if;
  if v_header.lifecycle_state<>'approved' then
    raise exception using errcode='55000',message='inventory_transfer_not_approved';
  end if;

  if not exists (
    select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text and e.event_type='transfer.source_approved'
  ) or not exists (
    select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text and e.event_type='transfer.destination_approved'
  ) then
    raise exception using errcode='55000',message='inventory_transfer_dual_approval_required';
  end if;

  select * into v_request_event
  from public.inventory_control_events e
  where e.salon_id=p_salon_id and e.entity_type='movement_header'
    and e.entity_id=p_movement_id::text and e.event_type='transfer.requested'
  order by e.occurred_at asc limit 1;
  if not found then
    raise exception using errcode='55000',message='inventory_transfer_request_event_missing';
  end if;

  v_transit_location := (v_request_event.metadata->>'transit_location_id')::uuid;
  v_transit_custody := (v_request_event.metadata->>'transit_custody_account_id')::uuid;

  -- Preserve request-array ordinality: line_number is the stable identity
  -- used by destination receipt to reconcile each requested line independently.
  for v_line in
    select x.value
    from jsonb_array_elements(v_request_event.metadata->'lines')
      with ordinality as x(value, ordinal)
    order by x.ordinal
  loop
    v_count := v_count + 1;
    v_variant := (v_line->>'variant_id')::uuid;
    v_batch := nullif(v_line->>'batch_id','')::uuid;
    v_quantity := (v_line->>'quantity_base')::numeric;
    v_source_location := (v_line->>'source_location_id')::uuid;
    v_source_custody := (v_line->>'source_custody_account_id')::uuid;

    if v_batch is not null and exists (
      select 1 from public.inventory_batches b
      where b.salon_id=p_salon_id and b.variant_id=v_variant and b.id=v_batch
        and (b.recalled_at is not null or (b.expires_on is not null and b.expires_on<current_date))
    ) then
      raise exception using errcode='23514',message='inventory_transfer_batch_not_usable';
    end if;

    update public.inventory_stock_balances b
    set quantity_on_hand=b.quantity_on_hand-v_quantity,updated_at=clock_timestamp()
    where b.salon_id=p_salon_id and b.branch_id=v_header.source_branch_id
      and b.location_id=v_source_location and b.custody_account_id=v_source_custody
      and b.variant_id=v_variant and b.batch_id is not distinct from v_batch
      and b.stock_condition='usable' and b.quantity_on_hand>=v_quantity;
    get diagnostics v_rows=row_count;
    if v_rows<>1 then
      raise exception using errcode='23514',message='inventory_transfer_insufficient_source_stock';
    end if;

    select coalesce((
      select c.average_unit_cost_minor
      from public.inventory_branch_costing c
      where c.salon_id=p_salon_id and c.branch_id=v_header.source_branch_id
        and c.variant_id=v_variant
    ),0) into v_unit_cost;

    insert into public.inventory_stock_balances(
      salon_id,branch_id,location_id,custody_account_id,variant_id,batch_id,
      stock_condition,quantity_on_hand,updated_at
    ) values (
      p_salon_id,v_header.source_branch_id,v_transit_location,v_transit_custody,
      v_variant,v_batch,'in_transit',v_quantity,clock_timestamp()
    )
    on conflict (
      salon_id,branch_id,location_id,custody_account_id,variant_id,
      (coalesce(batch_id,'00000000-0000-0000-0000-000000000000'::uuid)),
      stock_condition
    ) do update
    set quantity_on_hand=public.inventory_stock_balances.quantity_on_hand+excluded.quantity_on_hand,
        updated_at=clock_timestamp();

    insert into public.inventory_movement_lines(
      salon_id,header_id,line_number,variant_id,batch_id,
      source_branch_id,source_location_id,source_custody_account_id,
      destination_branch_id,destination_location_id,destination_custody_account_id,
      quantity,quantity_base,unit_cost_minor,line_action,source_reference,created_by
    ) values (
      p_salon_id,p_movement_id,v_count,v_variant,v_batch,
      v_header.source_branch_id,v_source_location,v_source_custody,
      v_header.source_branch_id,v_transit_location,v_transit_custody,
      v_quantity,v_quantity,v_unit_cost,'transfer_out',
      'transfer:'||p_movement_id::text,v_actor
    );

    v_total := v_total+(v_quantity*v_unit_cost);
  end loop;

  update public.inventory_movement_headers
  set lifecycle_state='dispatched',dispatched_by=v_actor,dispatched_at=clock_timestamp()
  where salon_id=p_salon_id and id=p_movement_id and lifecycle_state='approved';
  get diagnostics v_rows=row_count;
  if v_rows<>1 then
    raise exception using errcode='55000',message='inventory_transfer_dispatch_race';
  end if;

  insert into public.inventory_control_events(
    salon_id,branch_id,actor_id,event_type,entity_type,entity_id,
    correlation_id,reason,metadata
  ) values (
    p_salon_id,v_header.source_branch_id,v_actor,'transfer.dispatched',
    'movement_header',p_movement_id::text,p_movement_id,
    'Transfer dispatched from source branch',
    jsonb_build_object('line_count',v_count,'transit_location_id',v_transit_location,
      'transit_custody_account_id',v_transit_custody,'estimated_value_minor',ceil(v_total))
  );

  return jsonb_build_object(
    'movement_id',p_movement_id,'state','dispatched',
    'line_count',v_count,'dispatched_by',v_actor
  );
end
$fn$;

create or replace function public.inventory_request_transfer_v1(
  p_salon_id uuid,p_source_branch_id uuid,p_destination_branch_id uuid,
  p_transit_location_id uuid,p_transit_custody_account_id uuid,
  p_reason text,p_lines jsonb,p_idempotency_key text
) returns jsonb language sql security invoker set search_path = ''
as $fn$
  select private.inventory_request_transfer_v1(
    p_salon_id,p_source_branch_id,p_destination_branch_id,
    p_transit_location_id,p_transit_custody_account_id,
    p_reason,p_lines,p_idempotency_key
  );
$fn$;

create or replace function public.inventory_approve_transfer_v1(
  p_salon_id uuid,p_movement_id uuid,p_branch_side text,p_decision text,p_reason text default null
) returns jsonb language sql security invoker set search_path = ''
as $fn$
  select private.inventory_approve_transfer_v1(
    p_salon_id,p_movement_id,p_branch_side,p_decision,p_reason
  );
$fn$;

create or replace function public.inventory_dispatch_transfer_v1(
  p_salon_id uuid,p_movement_id uuid
) returns jsonb language sql security invoker set search_path = ''
as $fn$
  select private.inventory_dispatch_transfer_v1(p_salon_id,p_movement_id);
$fn$;

revoke all on function private.inventory_request_transfer_v1(uuid,uuid,uuid,uuid,uuid,text,jsonb,text)
  from public,anon,authenticated,service_role;
grant execute on function private.inventory_request_transfer_v1(uuid,uuid,uuid,uuid,uuid,text,jsonb,text)
  to authenticated;
revoke all on function public.inventory_request_transfer_v1(uuid,uuid,uuid,uuid,uuid,text,jsonb,text)
  from public,anon,service_role;
grant execute on function public.inventory_request_transfer_v1(uuid,uuid,uuid,uuid,uuid,text,jsonb,text)
  to authenticated;

revoke all on function private.inventory_approve_transfer_v1(uuid,uuid,text,text,text)
  from public,anon,authenticated,service_role;
grant execute on function private.inventory_approve_transfer_v1(uuid,uuid,text,text,text)
  to authenticated;
revoke all on function public.inventory_approve_transfer_v1(uuid,uuid,text,text,text)
  from public,anon,service_role;
grant execute on function public.inventory_approve_transfer_v1(uuid,uuid,text,text,text)
  to authenticated;

revoke all on function private.inventory_dispatch_transfer_v1(uuid,uuid)
  from public,anon,authenticated,service_role;
grant execute on function private.inventory_dispatch_transfer_v1(uuid,uuid)
  to authenticated;
revoke all on function public.inventory_dispatch_transfer_v1(uuid,uuid)
  from public,anon,service_role;
grant execute on function public.inventory_dispatch_transfer_v1(uuid,uuid)
  to authenticated;

comment on function private.inventory_request_transfer_v1(uuid,uuid,uuid,uuid,uuid,text,jsonb,text) is
  'Creates an idempotent cross-branch transfer request after independently checking source request and destination receipt capabilities. Request facts are retained in an immutable control event.';
comment on function private.inventory_approve_transfer_v1(uuid,uuid,text,text,text) is
  'Requires distinct source and destination branch approvals, branch-scoped approve_transfer capability, no requester self-approval and owner-configured monetary approval policy.';
comment on function private.inventory_dispatch_transfer_v1(uuid,uuid) is
  'Atomically moves usable source stock into source-branch in-transit custody after both branch approvals. Row locks serialize dispatch and failures roll back all balance and movement-line writes.';

commit;
