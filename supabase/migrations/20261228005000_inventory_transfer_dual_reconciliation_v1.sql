-- Independent, dual-branch reconciliation for dispatched inter-branch transfers.
-- Shortage write-offs are applied only after distinct source and destination approvals.
-- Quarantined quality exceptions remain quarantined; wrong-item observations remain audit-only.
begin;

create or replace function private.inventory_submit_transfer_reconciliation_v1(
  p_salon_id uuid,
  p_movement_id uuid,
  p_lines jsonb,
  p_reason text,
  p_idempotency_key text
) returns jsonb
language plpgsql security definer set search_path = ''
as $fn$
declare
  v_actor uuid := (select auth.uid());
  v_header public.inventory_movement_headers%rowtype;
  v_request public.inventory_control_events%rowtype;
  v_item jsonb;
  v_line_number integer;
  v_writeoff numeric(18,6);
  v_dispatched numeric(18,6);
  v_received numeric(18,6);
  v_prior_writeoff numeric(18,6);
  v_transit_location uuid;
  v_transit_custody uuid;
  v_payload jsonb;
  v_digest bytea;
  v_existing public.inventory_idempotency%rowtype;
  v_event_id uuid;
  v_count integer := 0;
  v_result jsonb;
begin
  if v_actor is null or p_salon_id is null or p_movement_id is null
     or p_lines is null or jsonb_typeof(p_lines) is distinct from 'array'
     or jsonb_array_length(p_lines) not between 1 and 100
     or length(btrim(coalesce(p_reason,''))) not between 3 and 1000
     or p_idempotency_key is null or length(p_idempotency_key) not between 16 and 128 then
    raise exception using errcode='22023',message='inventory_transfer_reconciliation_invalid';
  end if;

  select * into v_header from public.inventory_movement_headers h
  where h.salon_id=p_salon_id and h.id=p_movement_id and h.movement_type='transfer'
  for update;
  if not found or v_header.lifecycle_state not in ('partially_received','reconciling') then
    raise exception using errcode='55000',message='inventory_transfer_not_reconcilable';
  end if;
  if not private.has_inventory_capability_v1(p_salon_id,v_header.source_branch_id,'approve_transfer')
     or not private.has_inventory_capability_v1(p_salon_id,v_header.destination_branch_id,'approve_transfer') then
    raise exception using errcode='42501',message='inventory_transfer_reconciliation_forbidden';
  end if;

  select * into v_request from public.inventory_control_events e
  where e.salon_id=p_salon_id and e.entity_type='movement_header'
    and e.entity_id=p_movement_id::text and e.event_type='transfer.requested'
  order by e.occurred_at limit 1;
  if not found then
    raise exception using errcode='55000',message='inventory_transfer_request_event_missing';
  end if;
  v_transit_location := (v_request.metadata->>'transit_location_id')::uuid;
  v_transit_custody := (v_request.metadata->>'transit_custody_account_id')::uuid;

  v_payload:=jsonb_build_object('movement_id',p_movement_id,'lines',p_lines,'reason',btrim(p_reason));
  v_digest:=extensions.digest(convert_to(v_payload::text,'UTF8'),'sha256');
  insert into public.inventory_idempotency(salon_id,actor_id,operation,idempotency_key,request_sha256)
  values(p_salon_id,v_actor,'submit_transfer_reconciliation_v1',p_idempotency_key,v_digest)
  on conflict(salon_id,actor_id,operation,idempotency_key) do nothing;
  select * into v_existing from public.inventory_idempotency i
  where i.salon_id=p_salon_id and i.actor_id=v_actor
    and i.operation='submit_transfer_reconciliation_v1'
    and i.idempotency_key=p_idempotency_key for update;
  if v_existing.request_sha256 is distinct from v_digest then
    raise exception using errcode='22000',message='inventory_idempotency_key_payload_mismatch';
  end if;
  if v_existing.state='completed' then return v_existing.result; end if;

  if exists(select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text
      and e.event_type in ('transfer.reconciliation_submitted','transfer.reconciliation_source_approved',
                           'transfer.reconciliation_destination_approved')) then
    raise exception using errcode='55000',message='inventory_transfer_reconciliation_already_started';
  end if;

  for v_item in select x.value from jsonb_array_elements(p_lines) x(value) loop
    v_count:=v_count+1;
    if jsonb_typeof(v_item) is distinct from 'object'
       or coalesce(v_item->>'line_number','') !~ '^[1-9][0-9]{0,8}$'
       or coalesce(v_item->>'shortage_writeoff_quantity','') !~ '^(0|[1-9][0-9]*)([.][0-9]{1,6})?$'
       or length(btrim(coalesce(v_item->>'reason',''))) not between 3 and 1000 then
      raise exception using errcode='22023',message='inventory_transfer_reconciliation_line_invalid';
    end if;
    v_line_number:=(v_item->>'line_number')::integer;
    v_writeoff:=(v_item->>'shortage_writeoff_quantity')::numeric;
    select ml.quantity_base into v_dispatched
    from public.inventory_movement_lines ml
    where ml.salon_id=p_salon_id and ml.header_id=p_movement_id
      and ml.line_number=v_line_number and ml.line_action='transfer_out';
    if not found then raise exception using errcode='23503',message='inventory_transfer_dispatch_line_missing'; end if;
    select coalesce(sum(
      coalesce(nullif(x.value->>'accepted_quantity','')::numeric,0)
      +coalesce(nullif(x.value->>'damaged_quantity','')::numeric,0)
      +coalesce(nullif(x.value->>'expired_quantity','')::numeric,0)
      +coalesce(nullif(x.value->>'recalled_quantity','')::numeric,0)
    ),0) into v_received
    from public.inventory_control_events e
    cross join lateral jsonb_array_elements(e.metadata->'lines') x(value)
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text and e.event_type='transfer.receipt_recorded'
      and x.value->>'line_number'=v_line_number::text;
    if v_writeoff<>v_dispatched-v_received then
      raise exception using errcode='23514',message='inventory_transfer_writeoff_must_match_full_shortage';
    end if;
    if v_writeoff=0 then
      raise exception using errcode='22023',message='inventory_transfer_writeoff_must_be_positive';
    end if;
    if exists(select 1 from public.inventory_control_events e
      cross join lateral jsonb_array_elements(e.metadata->'lines') x(value)
      where e.salon_id=p_salon_id and e.entity_type='movement_header'
        and e.entity_id=p_movement_id::text and e.event_type='transfer.reconciliation_submitted'
        and x.value->>'line_number'=v_line_number::text) then
      raise exception using errcode='55000',message='inventory_transfer_line_already_reconciled';
    end if;
  end loop;
  if exists(select 1 from jsonb_array_elements(p_lines) x(value)
    group by x.value->>'line_number' having count(*)>1) then
    raise exception using errcode='22023',message='inventory_transfer_duplicate_reconciliation_line';
  end if;
  if (select count(*) from public.inventory_movement_lines ml
      where ml.salon_id=p_salon_id and ml.header_id=p_movement_id and ml.line_action='transfer_out'
        and ml.quantity_base > coalesce((
          select sum(coalesce(nullif(rx.value->>'accepted_quantity','')::numeric,0)
            +coalesce(nullif(rx.value->>'damaged_quantity','')::numeric,0)
            +coalesce(nullif(rx.value->>'expired_quantity','')::numeric,0)
            +coalesce(nullif(rx.value->>'recalled_quantity','')::numeric,0))
          from public.inventory_control_events re
          cross join lateral jsonb_array_elements(re.metadata->'lines') rx(value)
          where re.salon_id=p_salon_id and re.entity_type='movement_header'
            and re.entity_id=p_movement_id::text and re.event_type='transfer.receipt_recorded'
            and rx.value->>'line_number'=ml.line_number::text
        ),0)) <> jsonb_array_length(p_lines) then
    raise exception using errcode='23514',message='inventory_transfer_all_shortages_must_be_reconciled';
  end if;

  insert into public.inventory_control_events(
    salon_id,branch_id,actor_id,event_type,entity_type,entity_id,correlation_id,reason,metadata
  ) values(p_salon_id,v_header.source_branch_id,v_actor,'transfer.reconciliation_submitted',
    'movement_header',p_movement_id::text,p_movement_id,btrim(p_reason),
    jsonb_build_object('lines',p_lines,'transit_location_id',v_transit_location,
      'transit_custody_account_id',v_transit_custody,'source_branch_id',v_header.source_branch_id,
      'destination_branch_id',v_header.destination_branch_id))
  returning id into v_event_id;

  v_result:=jsonb_build_object('movement_id',p_movement_id,'state','awaiting_dual_reconciliation_approval',
    'submission_event_id',v_event_id,'line_count',v_count);
  update public.inventory_idempotency set state='completed',result=v_result,completed_at=clock_timestamp()
  where id=v_existing.id;
  return v_result;
end
$fn$;

create or replace function private.inventory_approve_transfer_reconciliation_v1(
  p_salon_id uuid,p_movement_id uuid,p_branch_side text,p_decision text,p_reason text default null
) returns jsonb
language plpgsql security definer set search_path = ''
as $fn$
declare
  v_actor uuid := (select auth.uid());
  v_header public.inventory_movement_headers%rowtype;
  v_submission public.inventory_control_events%rowtype;
  v_branch uuid;
  v_source_approved boolean;
  v_destination_approved boolean;
  v_forbidden_actor boolean;
  v_item jsonb;
  v_line_number integer;
  v_writeoff numeric(18,6);
  v_dispatch public.inventory_movement_lines%rowtype;
  v_transit_location uuid;
  v_transit_custody uuid;
  v_rows integer;
  v_seq integer:=0;
begin
  if v_actor is null or p_salon_id is null or p_movement_id is null
     or p_branch_side is null or p_branch_side not in ('source','destination')
     or p_decision is null or p_decision not in ('approve','reject')
     or (p_decision='reject' and length(btrim(coalesce(p_reason,'')))<3)
     or (p_reason is not null and length(p_reason)>1000) then
    raise exception using errcode='22023',message='inventory_transfer_reconciliation_review_invalid';
  end if;

  select * into v_header from public.inventory_movement_headers h
  where h.salon_id=p_salon_id and h.id=p_movement_id and h.movement_type='transfer'
  for update;
  if not found or v_header.lifecycle_state not in ('partially_received','reconciling') then
    raise exception using errcode='55000',message='inventory_transfer_not_reconcilable';
  end if;
  v_branch:=case when p_branch_side='source' then v_header.source_branch_id else v_header.destination_branch_id end;
  if not private.has_inventory_capability_v1(p_salon_id,v_branch,'approve_transfer') then
    raise exception using errcode='42501',message='inventory_transfer_reconciliation_forbidden';
  end if;

  select * into v_submission from public.inventory_control_events e
  where e.salon_id=p_salon_id and e.entity_type='movement_header'
    and e.entity_id=p_movement_id::text and e.event_type='transfer.reconciliation_submitted'
  order by e.occurred_at desc limit 1;
  if not found then raise exception using errcode='55000',message='inventory_transfer_reconciliation_not_submitted'; end if;

  select exists(select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text and e.actor_id=v_actor
      and e.event_type in ('transfer.requested','transfer.dispatched','transfer.receipt_recorded',
        'transfer.reconciliation_submitted')) into v_forbidden_actor;
  if v_forbidden_actor then
    raise exception using errcode='42501',message='inventory_transfer_operational_actor_cannot_reconcile';
  end if;

  if exists(select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text
      and e.event_type in ('transfer.reconciliation_source_rejected','transfer.reconciliation_destination_rejected')) then
    raise exception using errcode='55000',message='inventory_transfer_reconciliation_previously_rejected';
  end if;
  if exists(select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text
      and e.event_type=case when p_branch_side='source'
        then 'transfer.reconciliation_source_approved' else 'transfer.reconciliation_destination_approved' end) then
    raise exception using errcode='55000',message='inventory_transfer_reconciliation_side_already_reviewed';
  end if;

  if exists(select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text and e.actor_id=v_actor
      and e.event_type=case when p_branch_side='source'
        then 'transfer.reconciliation_destination_approved' else 'transfer.reconciliation_source_approved' end) then
    raise exception using errcode='42501',message='inventory_transfer_dual_reviewers_must_be_distinct';
  end if;

  insert into public.inventory_control_events(
    salon_id,branch_id,actor_id,event_type,entity_type,entity_id,correlation_id,reason,metadata
  ) values(p_salon_id,v_branch,v_actor,
    case when p_decision='approve' then 'transfer.reconciliation_'||p_branch_side||'_approved'
         else 'transfer.reconciliation_'||p_branch_side||'_rejected' end,
    'movement_header',p_movement_id::text,p_movement_id,
    coalesce(nullif(btrim(p_reason),''),'Transfer reconciliation '||p_branch_side||' '||p_decision),
    jsonb_build_object('submission_event_id',v_submission.id,'decision',p_decision));

  if p_decision='reject' then
    update public.inventory_movement_headers set lifecycle_state='reconciling'
    where salon_id=p_salon_id and id=p_movement_id;
    return jsonb_build_object('movement_id',p_movement_id,'state','reconciliation_rejected',
      'rejected_by_branch',p_branch_side);
  end if;

  select exists(select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text and e.event_type='transfer.reconciliation_source_approved')
    into v_source_approved;
  select exists(select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text and e.event_type='transfer.reconciliation_destination_approved')
    into v_destination_approved;

  if v_source_approved and v_destination_approved then
    v_transit_location:=(v_submission.metadata->>'transit_location_id')::uuid;
    v_transit_custody:=(v_submission.metadata->>'transit_custody_account_id')::uuid;
    for v_item in select x.value from jsonb_array_elements(v_submission.metadata->'lines') x(value) loop
      v_line_number:=(v_item->>'line_number')::integer;
      v_writeoff:=(v_item->>'shortage_writeoff_quantity')::numeric;
      select * into v_dispatch from public.inventory_movement_lines ml
      where ml.salon_id=p_salon_id and ml.header_id=p_movement_id
        and ml.line_number=v_line_number and ml.line_action='transfer_out';
      if not found then raise exception using errcode='23503',message='inventory_transfer_dispatch_line_missing'; end if;

      update public.inventory_stock_balances b
      set quantity_on_hand=b.quantity_on_hand-v_writeoff,updated_at=clock_timestamp()
      where b.salon_id=p_salon_id and b.branch_id=v_header.source_branch_id
        and b.location_id=v_transit_location and b.custody_account_id=v_transit_custody
        and b.variant_id=v_dispatch.variant_id and b.batch_id is not distinct from v_dispatch.batch_id
        and b.stock_condition='in_transit' and b.quantity_on_hand>=v_writeoff;
      get diagnostics v_rows=row_count;
      if v_rows<>1 then raise exception using errcode='23514',message='inventory_transfer_transit_writeoff_stock_insufficient'; end if;

      v_seq:=v_seq+1;
      insert into public.inventory_movement_lines(
        salon_id,header_id,line_number,variant_id,batch_id,
        source_branch_id,source_location_id,source_custody_account_id,
        quantity,quantity_base,unit_cost_minor,line_action,source_reference,created_by
      ) values(p_salon_id,p_movement_id,100000000+v_seq,v_dispatch.variant_id,v_dispatch.batch_id,
        v_header.source_branch_id,v_transit_location,v_transit_custody,
        v_writeoff,v_writeoff,v_dispatch.unit_cost_minor,'writeoff',
        'transfer-reconciliation:'||p_movement_id::text||':line:'||v_line_number::text,v_actor);

      insert into public.inventory_quality_events(
        salon_id,branch_id,variant_id,batch_id,location_id,event_type,outcome,quantity,reason,actor_id,metadata
      ) values(p_salon_id,v_header.source_branch_id,v_dispatch.variant_id,v_dispatch.batch_id,
        v_transit_location,'inspection','fail',v_writeoff,
        btrim(v_item->>'reason'),v_actor,
        jsonb_build_object('transfer_id',p_movement_id,'line_number',v_line_number,'disposition','approved_shortage_writeoff'));
    end loop;

    insert into public.inventory_control_events(
      salon_id,branch_id,actor_id,event_type,entity_type,entity_id,correlation_id,reason,metadata
    ) values(p_salon_id,v_header.source_branch_id,v_actor,'transfer.reconciliation_posted',
      'movement_header',p_movement_id::text,p_movement_id,
      'Shortage quantities written off after dual-branch approval',
      jsonb_build_object('source_approval',true,'destination_approval',true,
        'submission_event_id',v_submission.id,'lines',v_submission.metadata->'lines'));

    update public.inventory_movement_headers
    set lifecycle_state='completed',completed_by=v_actor,completed_at=clock_timestamp()
    where salon_id=p_salon_id and id=p_movement_id;
  end if;

  return jsonb_build_object('movement_id',p_movement_id,
    'state',case when v_source_approved and v_destination_approved then 'completed' else 'awaiting_other_branch' end,
    'source_approved',v_source_approved,'destination_approved',v_destination_approved);
end
$fn$;

create or replace function public.inventory_submit_transfer_reconciliation_v1(
  p_salon_id uuid,p_movement_id uuid,p_lines jsonb,p_reason text,p_idempotency_key text
) returns jsonb language sql security invoker set search_path=''
as $fn$ select private.inventory_submit_transfer_reconciliation_v1(p_salon_id,p_movement_id,p_lines,p_reason,p_idempotency_key); $fn$;

create or replace function public.inventory_approve_transfer_reconciliation_v1(
  p_salon_id uuid,p_movement_id uuid,p_branch_side text,p_decision text,p_reason text default null
) returns jsonb language sql security invoker set search_path=''
as $fn$ select private.inventory_approve_transfer_reconciliation_v1(p_salon_id,p_movement_id,p_branch_side,p_decision,p_reason); $fn$;

revoke all on function private.inventory_submit_transfer_reconciliation_v1(uuid,uuid,jsonb,text,text)
  from public,anon,authenticated,service_role;
grant execute on function private.inventory_submit_transfer_reconciliation_v1(uuid,uuid,jsonb,text,text) to authenticated;
revoke all on function private.inventory_approve_transfer_reconciliation_v1(uuid,uuid,text,text,text)
  from public,anon,authenticated,service_role;
grant execute on function private.inventory_approve_transfer_reconciliation_v1(uuid,uuid,text,text,text) to authenticated;
revoke all on function public.inventory_submit_transfer_reconciliation_v1(uuid,uuid,jsonb,text,text)
  from public,anon,service_role;
grant execute on function public.inventory_submit_transfer_reconciliation_v1(uuid,uuid,jsonb,text,text) to authenticated;
revoke all on function public.inventory_approve_transfer_reconciliation_v1(uuid,uuid,text,text,text)
  from public,anon,service_role;
grant execute on function public.inventory_approve_transfer_reconciliation_v1(uuid,uuid,text,text,text) to authenticated;

commit;

       or length(btrim(coalesce(v_item->>'reason',''))) not between 3 and 1000 then
      raise exception using errcode='22023',message='inventory_transfer_reconciliation_line_invalid';
    end if;
    v_line_number:=(v_item->>'line_number')::integer;
    v_writeoff:=(v_item->>'shortage_writeoff_quantity')::numeric;
    select ml.quantity_base into v_dispatched
    from public.inventory_movement_lines ml
    where ml.salon_id=p_salon_id and ml.header_id=p_movement_id
      and ml.line_number=v_line_number and ml.line_action='transfer_out';
    if not found then raise exception using errcode='23503',message='inventory_transfer_dispatch_line_missing'; end if;
    select coalesce(sum(
      coalesce(nullif(x.value->>'accepted_quantity','')::numeric,0)
      +coalesce(nullif(x.value->>'damaged_quantity','')::numeric,0)
      +coalesce(nullif(x.value->>'expired_quantity','')::numeric,0)
      +coalesce(nullif(x.value->>'recalled_quantity','')::numeric,0)
    ),0) into v_received
    from public.inventory_control_events e
    cross join lateral jsonb_array_elements(e.metadata->'lines') x(value)
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text and e.event_type='transfer.receipt_recorded'
      and x.value->>'line_number'=v_line_number::text;
    if v_writeoff<>v_dispatched-v_received then
      raise exception using errcode='23514',message='inventory_transfer_writeoff_must_match_full_shortage';
    end if;
    if v_writeoff=0 then
      raise exception using errcode='22023',message='inventory_transfer_writeoff_must_be_positive';
    end if;
    if exists(select 1 from public.inventory_control_events e
      cross join lateral jsonb_array_elements(e.metadata->'lines') x(value)
      where e.salon_id=p_salon_id and e.entity_type='movement_header'
        and e.entity_id=p_movement_id::text and e.event_type='transfer.reconciliation_submitted'
        and x.value->>'line_number'=v_line_number::text) then
      raise exception using errcode='55000',message='inventory_transfer_line_already_reconciled';
    end if;
  end loop;
  if exists(select 1 from jsonb_array_elements(p_lines) x(value)
    group by x.value->>'line_number' having count(*)>1) then
    raise exception using errcode='22023',message='inventory_transfer_duplicate_reconciliation_line';
  end if;
  if (select count(*) from public.inventory_movement_lines ml
      where ml.salon_id=p_salon_id and ml.header_id=p_movement_id and ml.line_action='transfer_out'
        and ml.quantity_base > coalesce((
          select sum(coalesce(nullif(rx.value->>'accepted_quantity','')::numeric,0)
            +coalesce(nullif(rx.value->>'damaged_quantity','')::numeric,0)
            +coalesce(nullif(rx.value->>'expired_quantity','')::numeric,0)
            +coalesce(nullif(rx.value->>'recalled_quantity','')::numeric,0))
          from public.inventory_control_events re
          cross join lateral jsonb_array_elements(re.metadata->'lines') rx(value)
          where re.salon_id=p_salon_id and re.entity_type='movement_header'
            and re.entity_id=p_movement_id::text and re.event_type='transfer.receipt_recorded'
            and rx.value->>'line_number'=ml.line_number::text
        ),0)) <> jsonb_array_length(p_lines) then
    raise exception using errcode='23514',message='inventory_transfer_all_shortages_must_be_reconciled';
  end if;

  insert into public.inventory_control_events(
    salon_id,branch_id,actor_id,event_type,entity_type,entity_id,correlation_id,reason,metadata
  ) values(p_salon_id,v_header.source_branch_id,v_actor,'transfer.reconciliation_submitted',
    'movement_header',p_movement_id::text,p_movement_id,btrim(p_reason),
    jsonb_build_object('lines',p_lines,'transit_location_id',v_transit_location,
      'transit_custody_account_id',v_transit_custody,'source_branch_id',v_header.source_branch_id,
      'destination_branch_id',v_header.destination_branch_id))
  returning id into v_event_id;

  v_result:=jsonb_build_object('movement_id',p_movement_id,'state','awaiting_dual_reconciliation_approval',
    'submission_event_id',v_event_id,'line_count',v_count);
  update public.inventory_idempotency set state='completed',result=v_result,completed_at=clock_timestamp()
  where id=v_existing.id;
  return v_result;
end
$fn$;

create or replace function private.inventory_approve_transfer_reconciliation_v1(
  p_salon_id uuid,p_movement_id uuid,p_branch_side text,p_decision text,p_reason text default null
) returns jsonb
language plpgsql security definer set search_path = ''
as $fn$
declare
  v_actor uuid := (select auth.uid());
  v_header public.inventory_movement_headers%rowtype;
  v_submission public.inventory_control_events%rowtype;
  v_branch uuid;
  v_source_approved boolean;
  v_destination_approved boolean;
  v_forbidden_actor boolean;
  v_item jsonb;
  v_line_number integer;
  v_writeoff numeric(18,6);
  v_dispatch public.inventory_movement_lines%rowtype;
  v_transit_location uuid;
  v_transit_custody uuid;
  v_rows integer;
  v_seq integer:=0;
begin
  if v_actor is null or p_salon_id is null or p_movement_id is null
     or p_branch_side is null or p_branch_side not in ('source','destination')
     or p_decision is null or p_decision not in ('approve','reject')
     or (p_decision='reject' and length(btrim(coalesce(p_reason,'')))<3)
     or (p_reason is not null and length(p_reason)>1000) then
    raise exception using errcode='22023',message='inventory_transfer_reconciliation_review_invalid';
  end if;

  select * into v_header from public.inventory_movement_headers h
  where h.salon_id=p_salon_id and h.id=p_movement_id and h.movement_type='transfer'
  for update;
  if not found or v_header.lifecycle_state not in ('partially_received','reconciling') then
    raise exception using errcode='55000',message='inventory_transfer_not_reconcilable';
  end if;
  v_branch:=case when p_branch_side='source' then v_header.source_branch_id else v_header.destination_branch_id end;
  if not private.has_inventory_capability_v1(p_salon_id,v_branch,'approve_transfer') then
    raise exception using errcode='42501',message='inventory_transfer_reconciliation_forbidden';
  end if;

  select * into v_submission from public.inventory_control_events e
  where e.salon_id=p_salon_id and e.entity_type='movement_header'
    and e.entity_id=p_movement_id::text and e.event_type='transfer.reconciliation_submitted'
  order by e.occurred_at desc limit 1;
  if not found then raise exception using errcode='55000',message='inventory_transfer_reconciliation_not_submitted'; end if;

  select exists(select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text and e.actor_id=v_actor
      and e.event_type in ('transfer.requested','transfer.dispatched','transfer.receipt_recorded',
        'transfer.reconciliation_submitted')) into v_forbidden_actor;
  if v_forbidden_actor then
    raise exception using errcode='42501',message='inventory_transfer_operational_actor_cannot_reconcile';
  end if;

  if exists(select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text
      and e.event_type in ('transfer.reconciliation_source_rejected','transfer.reconciliation_destination_rejected')) then
    raise exception using errcode='55000',message='inventory_transfer_reconciliation_previously_rejected';
  end if;
  if exists(select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text
      and e.event_type=case when p_branch_side='source'
        then 'transfer.reconciliation_source_approved' else 'transfer.reconciliation_destination_approved' end) then
    raise exception using errcode='55000',message='inventory_transfer_reconciliation_side_already_reviewed';
  end if;

  if exists(select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text and e.actor_id=v_actor
      and e.event_type=case when p_branch_side='source'
        then 'transfer.reconciliation_destination_approved' else 'transfer.reconciliation_source_approved' end) then
    raise exception using errcode='42501',message='inventory_transfer_dual_reviewers_must_be_distinct';
  end if;

  insert into public.inventory_control_events(
    salon_id,branch_id,actor_id,event_type,entity_type,entity_id,correlation_id,reason,metadata
  ) values(p_salon_id,v_branch,v_actor,
    case when p_decision='approve' then 'transfer.reconciliation_'||p_branch_side||'_approved'
         else 'transfer.reconciliation_'||p_branch_side||'_rejected' end,
    'movement_header',p_movement_id::text,p_movement_id,
    coalesce(nullif(btrim(p_reason),''),'Transfer reconciliation '||p_branch_side||' '||p_decision),
    jsonb_build_object('submission_event_id',v_submission.id,'decision',p_decision));

  if p_decision='reject' then
    update public.inventory_movement_headers set lifecycle_state='reconciling'
    where salon_id=p_salon_id and id=p_movement_id;
    return jsonb_build_object('movement_id',p_movement_id,'state','reconciliation_rejected',
      'rejected_by_branch',p_branch_side);
  end if;

  select exists(select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text and e.event_type='transfer.reconciliation_source_approved')
    into v_source_approved;
  select exists(select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text and e.event_type='transfer.reconciliation_destination_approved')
    into v_destination_approved;

  if v_source_approved and v_destination_approved then
    v_transit_location:=(v_submission.metadata->>'transit_location_id')::uuid;
    v_transit_custody:=(v_submission.metadata->>'transit_custody_account_id')::uuid;
    for v_item in select x.value from jsonb_array_elements(v_submission.metadata->'lines') x(value) loop
      v_line_number:=(v_item->>'line_number')::integer;
      v_writeoff:=(v_item->>'shortage_writeoff_quantity')::numeric;
      select * into v_dispatch from public.inventory_movement_lines ml
      where ml.salon_id=p_salon_id and ml.header_id=p_movement_id
        and ml.line_number=v_line_number and ml.line_action='transfer_out';
      if not found then raise exception using errcode='23503',message='inventory_transfer_dispatch_line_missing'; end if;

      update public.inventory_stock_balances b
      set quantity_on_hand=b.quantity_on_hand-v_writeoff,updated_at=clock_timestamp()
      where b.salon_id=p_salon_id and b.branch_id=v_header.source_branch_id
        and b.location_id=v_transit_location and b.custody_account_id=v_transit_custody
        and b.variant_id=v_dispatch.variant_id and b.batch_id is not distinct from v_dispatch.batch_id
        and b.stock_condition='in_transit' and b.quantity_on_hand>=v_writeoff;
      get diagnostics v_rows=row_count;
      if v_rows<>1 then raise exception using errcode='23514',message='inventory_transfer_transit_writeoff_stock_insufficient'; end if;

      v_seq:=v_seq+1;
      insert into public.inventory_movement_lines(
        salon_id,header_id,line_number,variant_id,batch_id,
        source_branch_id,source_location_id,source_custody_account_id,
        quantity,quantity_base,unit_cost_minor,line_action,source_reference,created_by
      ) values(p_salon_id,p_movement_id,100000000+v_seq,v_dispatch.variant_id,v_dispatch.batch_id,
        v_header.source_branch_id,v_transit_location,v_transit_custody,
        v_writeoff,v_writeoff,v_dispatch.unit_cost_minor,'writeoff',
        'transfer-reconciliation:'||p_movement_id::text||':line:'||v_line_number::text,v_actor);

      insert into public.inventory_quality_events(
        salon_id,branch_id,variant_id,batch_id,location_id,event_type,outcome,quantity,reason,actor_id,metadata
      ) values(p_salon_id,v_header.source_branch_id,v_dispatch.variant_id,v_dispatch.batch_id,
        v_transit_location,'inspection','fail',v_writeoff,
        btrim(v_item->>'reason'),v_actor,
        jsonb_build_object('transfer_id',p_movement_id,'line_number',v_line_number,'disposition','approved_shortage_writeoff'));
    end loop;

    insert into public.inventory_control_events(
      salon_id,branch_id,actor_id,event_type,entity_type,entity_id,correlation_id,reason,metadata
    ) values(p_salon_id,v_header.source_branch_id,v_actor,'transfer.reconciliation_posted',
      'movement_header',p_movement_id::text,p_movement_id,
      'Shortage quantities written off after dual-branch approval',
      jsonb_build_object('source_approval',true,'destination_approval',true,
        'submission_event_id',v_submission.id,'lines',v_submission.metadata->'lines'));

    update public.inventory_movement_headers
    set lifecycle_state='completed',completed_by=v_actor,completed_at=clock_timestamp()
    where salon_id=p_salon_id and id=p_movement_id;
  end if;

  return jsonb_build_object('movement_id',p_movement_id,
    'state',case when v_source_approved and v_destination_approved then 'completed' else 'awaiting_other_branch' end,
    'source_approved',v_source_approved,'destination_approved',v_destination_approved);
end
$fn$;

create or replace function public.inventory_submit_transfer_reconciliation_v1(
  p_salon_id uuid,p_movement_id uuid,p_lines jsonb,p_reason text,p_idempotency_key text
) returns jsonb language sql security invoker set search_path=''
as $fn$ select private.inventory_submit_transfer_reconciliation_v1(p_salon_id,p_movement_id,p_lines,p_reason,p_idempotency_key); $fn$;

create or replace function public.inventory_approve_transfer_reconciliation_v1(
  p_salon_id uuid,p_movement_id uuid,p_branch_side text,p_decision text,p_reason text default null
) returns jsonb language sql security invoker set search_path=''
as $fn$ select private.inventory_approve_transfer_reconciliation_v1(p_salon_id,p_movement_id,p_branch_side,p_decision,p_reason); $fn$;

revoke all on function private.inventory_submit_transfer_reconciliation_v1(uuid,uuid,jsonb,text,text)
  from public,anon,authenticated,service_role;
grant execute on function private.inventory_submit_transfer_reconciliation_v1(uuid,uuid,jsonb,text,text) to authenticated;
revoke all on function private.inventory_approve_transfer_reconciliation_v1(uuid,uuid,text,text,text)
  from public,anon,authenticated,service_role;
grant execute on function private.inventory_approve_transfer_reconciliation_v1(uuid,uuid,text,text,text) to authenticated;
revoke all on function public.inventory_submit_transfer_reconciliation_v1(uuid,uuid,jsonb,text,text)
  from public,anon,service_role;
grant execute on function public.inventory_submit_transfer_reconciliation_v1(uuid,uuid,jsonb,text,text) to authenticated;
revoke all on function public.inventory_approve_transfer_reconciliation_v1(uuid,uuid,text,text,text)
  from public,anon,service_role;
grant execute on function public.inventory_approve_transfer_reconciliation_v1(uuid,uuid,text,text,text) to authenticated;

commit;

       or length(btrim(coalesce(v_item->>'reason',''))) not between 3 and 1000 then
      raise exception using errcode='22023',message='inventory_transfer_reconciliation_line_invalid';
    end if;
    v_line_number:=(v_item->>'line_number')::integer;
    v_writeoff:=(v_item->>'shortage_writeoff_quantity')::numeric;
    select ml.quantity_base into v_dispatched
    from public.inventory_movement_lines ml
    where ml.salon_id=p_salon_id and ml.header_id=p_movement_id
      and ml.line_number=v_line_number and ml.line_action='transfer_out';
    if not found then raise exception using errcode='23503',message='inventory_transfer_dispatch_line_missing'; end if;
    select coalesce(sum(
      coalesce(nullif(x.value->>'accepted_quantity','')::numeric,0)
      +coalesce(nullif(x.value->>'damaged_quantity','')::numeric,0)
      +coalesce(nullif(x.value->>'expired_quantity','')::numeric,0)
      +coalesce(nullif(x.value->>'recalled_quantity','')::numeric,0)
    ),0) into v_received
    from public.inventory_control_events e
    cross join lateral jsonb_array_elements(e.metadata->'lines') x(value)
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text and e.event_type='transfer.receipt_recorded'
      and x.value->>'line_number'=v_line_number::text;
    if v_writeoff<>v_dispatched-v_received then
      raise exception using errcode='23514',message='inventory_transfer_writeoff_must_match_full_shortage';
    end if;
    if v_writeoff=0 then
      raise exception using errcode='22023',message='inventory_transfer_writeoff_must_be_positive';
    end if;
    if exists(select 1 from public.inventory_control_events e
      cross join lateral jsonb_array_elements(e.metadata->'lines') x(value)
      where e.salon_id=p_salon_id and e.entity_type='movement_header'
        and e.entity_id=p_movement_id::text and e.event_type='transfer.reconciliation_submitted'
        and x.value->>'line_number'=v_line_number::text) then
      raise exception using errcode='55000',message='inventory_transfer_line_already_reconciled';
    end if;
  end loop;
  if exists(select 1 from jsonb_array_elements(p_lines) x(value)
    group by x.value->>'line_number' having count(*)>1) then
    raise exception using errcode='22023',message='inventory_transfer_duplicate_reconciliation_line';
  end if;
  if (select count(*) from public.inventory_movement_lines ml
      where ml.salon_id=p_salon_id and ml.header_id=p_movement_id and ml.line_action='transfer_out'
        and ml.quantity_base > coalesce((
          select sum(coalesce(nullif(rx.value->>'accepted_quantity','')::numeric,0)
            +coalesce(nullif(rx.value->>'damaged_quantity','')::numeric,0)
            +coalesce(nullif(rx.value->>'expired_quantity','')::numeric,0)
            +coalesce(nullif(rx.value->>'recalled_quantity','')::numeric,0))
          from public.inventory_control_events re
          cross join lateral jsonb_array_elements(re.metadata->'lines') rx(value)
          where re.salon_id=p_salon_id and re.entity_type='movement_header'
            and re.entity_id=p_movement_id::text and re.event_type='transfer.receipt_recorded'
            and rx.value->>'line_number'=ml.line_number::text
        ),0)) <> jsonb_array_length(p_lines) then
    raise exception using errcode='23514',message='inventory_transfer_all_shortages_must_be_reconciled';
  end if;

  insert into public.inventory_control_events(
    salon_id,branch_id,actor_id,event_type,entity_type,entity_id,correlation_id,reason,metadata
  ) values(p_salon_id,v_header.source_branch_id,v_actor,'transfer.reconciliation_submitted',
    'movement_header',p_movement_id::text,p_movement_id,btrim(p_reason),
    jsonb_build_object('lines',p_lines,'transit_location_id',v_transit_location,
      'transit_custody_account_id',v_transit_custody,'source_branch_id',v_header.source_branch_id,
      'destination_branch_id',v_header.destination_branch_id))
  returning id into v_event_id;

  v_result:=jsonb_build_object('movement_id',p_movement_id,'state','awaiting_dual_reconciliation_approval',
    'submission_event_id',v_event_id,'line_count',v_count);
  update public.inventory_idempotency set state='completed',result=v_result,completed_at=clock_timestamp()
  where id=v_existing.id;
  return v_result;
end
$fn$;

create or replace function private.inventory_approve_transfer_reconciliation_v1(
  p_salon_id uuid,p_movement_id uuid,p_branch_side text,p_decision text,p_reason text default null
) returns jsonb
language plpgsql security definer set search_path = ''
as $fn$
declare
  v_actor uuid := (select auth.uid());
  v_header public.inventory_movement_headers%rowtype;
  v_submission public.inventory_control_events%rowtype;
  v_branch uuid;
  v_source_approved boolean;
  v_destination_approved boolean;
  v_forbidden_actor boolean;
  v_item jsonb;
  v_line_number integer;
  v_writeoff numeric(18,6);
  v_dispatch public.inventory_movement_lines%rowtype;
  v_transit_location uuid;
  v_transit_custody uuid;
  v_rows integer;
  v_seq integer:=0;
begin
  if v_actor is null or p_salon_id is null or p_movement_id is null
     or p_branch_side is null or p_branch_side not in ('source','destination')
     or p_decision is null or p_decision not in ('approve','reject')
     or (p_decision='reject' and length(btrim(coalesce(p_reason,'')))<3)
     or (p_reason is not null and length(p_reason)>1000) then
    raise exception using errcode='22023',message='inventory_transfer_reconciliation_review_invalid';
  end if;

  select * into v_header from public.inventory_movement_headers h
  where h.salon_id=p_salon_id and h.id=p_movement_id and h.movement_type='transfer'
  for update;
  if not found or v_header.lifecycle_state not in ('partially_received','reconciling') then
    raise exception using errcode='55000',message='inventory_transfer_not_reconcilable';
  end if;
  v_branch:=case when p_branch_side='source' then v_header.source_branch_id else v_header.destination_branch_id end;
  if not private.has_inventory_capability_v1(p_salon_id,v_branch,'approve_transfer') then
    raise exception using errcode='42501',message='inventory_transfer_reconciliation_forbidden';
  end if;

  select * into v_submission from public.inventory_control_events e
  where e.salon_id=p_salon_id and e.entity_type='movement_header'
    and e.entity_id=p_movement_id::text and e.event_type='transfer.reconciliation_submitted'
  order by e.occurred_at desc limit 1;
  if not found then raise exception using errcode='55000',message='inventory_transfer_reconciliation_not_submitted'; end if;

  select exists(select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text and e.actor_id=v_actor
      and e.event_type in ('transfer.requested','transfer.dispatched','transfer.receipt_recorded',
        'transfer.reconciliation_submitted')) into v_forbidden_actor;
  if v_forbidden_actor then
    raise exception using errcode='42501',message='inventory_transfer_operational_actor_cannot_reconcile';
  end if;

  if exists(select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text
      and e.event_type in ('transfer.reconciliation_source_rejected','transfer.reconciliation_destination_rejected')) then
    raise exception using errcode='55000',message='inventory_transfer_reconciliation_previously_rejected';
  end if;
  if exists(select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text
      and e.event_type=case when p_branch_side='source'
        then 'transfer.reconciliation_source_approved' else 'transfer.reconciliation_destination_approved' end) then
    raise exception using errcode='55000',message='inventory_transfer_reconciliation_side_already_reviewed';
  end if;

  if exists(select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text and e.actor_id=v_actor
      and e.event_type=case when p_branch_side='source'
        then 'transfer.reconciliation_destination_approved' else 'transfer.reconciliation_source_approved' end) then
    raise exception using errcode='42501',message='inventory_transfer_dual_reviewers_must_be_distinct';
  end if;

  insert into public.inventory_control_events(
    salon_id,branch_id,actor_id,event_type,entity_type,entity_id,correlation_id,reason,metadata
  ) values(p_salon_id,v_branch,v_actor,
    case when p_decision='approve' then 'transfer.reconciliation_'||p_branch_side||'_approved'
         else 'transfer.reconciliation_'||p_branch_side||'_rejected' end,
    'movement_header',p_movement_id::text,p_movement_id,
    coalesce(nullif(btrim(p_reason),''),'Transfer reconciliation '||p_branch_side||' '||p_decision),
    jsonb_build_object('submission_event_id',v_submission.id,'decision',p_decision));

  if p_decision='reject' then
    update public.inventory_movement_headers set lifecycle_state='reconciling'
    where salon_id=p_salon_id and id=p_movement_id;
    return jsonb_build_object('movement_id',p_movement_id,'state','reconciliation_rejected',
      'rejected_by_branch',p_branch_side);
  end if;

  select exists(select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text and e.event_type='transfer.reconciliation_source_approved')
    into v_source_approved;
  select exists(select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text and e.event_type='transfer.reconciliation_destination_approved')
    into v_destination_approved;

  if v_source_approved and v_destination_approved then
    v_transit_location:=(v_submission.metadata->>'transit_location_id')::uuid;
    v_transit_custody:=(v_submission.metadata->>'transit_custody_account_id')::uuid;
    for v_item in select x.value from jsonb_array_elements(v_submission.metadata->'lines') x(value) loop
      v_line_number:=(v_item->>'line_number')::integer;
      v_writeoff:=(v_item->>'shortage_writeoff_quantity')::numeric;
      select * into v_dispatch from public.inventory_movement_lines ml
      where ml.salon_id=p_salon_id and ml.header_id=p_movement_id
        and ml.line_number=v_line_number and ml.line_action='transfer_out';
      if not found then raise exception using errcode='23503',message='inventory_transfer_dispatch_line_missing'; end if;

      update public.inventory_stock_balances b
      set quantity_on_hand=b.quantity_on_hand-v_writeoff,updated_at=clock_timestamp()
      where b.salon_id=p_salon_id and b.branch_id=v_header.source_branch_id
        and b.location_id=v_transit_location and b.custody_account_id=v_transit_custody
        and b.variant_id=v_dispatch.variant_id and b.batch_id is not distinct from v_dispatch.batch_id
        and b.stock_condition='in_transit' and b.quantity_on_hand>=v_writeoff;
      get diagnostics v_rows=row_count;
      if v_rows<>1 then raise exception using errcode='23514',message='inventory_transfer_transit_writeoff_stock_insufficient'; end if;

      v_seq:=v_seq+1;
      insert into public.inventory_movement_lines(
        salon_id,header_id,line_number,variant_id,batch_id,
        source_branch_id,source_location_id,source_custody_account_id,
        quantity,quantity_base,unit_cost_minor,line_action,source_reference,created_by
      ) values(p_salon_id,p_movement_id,100000000+v_seq,v_dispatch.variant_id,v_dispatch.batch_id,
        v_header.source_branch_id,v_transit_location,v_transit_custody,
        v_writeoff,v_writeoff,v_dispatch.unit_cost_minor,'writeoff',
        'transfer-reconciliation:'||p_movement_id::text||':line:'||v_line_number::text,v_actor);

      insert into public.inventory_quality_events(
        salon_id,branch_id,variant_id,batch_id,location_id,event_type,outcome,quantity,reason,actor_id,metadata
      ) values(p_salon_id,v_header.source_branch_id,v_dispatch.variant_id,v_dispatch.batch_id,
        v_transit_location,'inspection','fail',v_writeoff,
        btrim(v_item->>'reason'),v_actor,
        jsonb_build_object('transfer_id',p_movement_id,'line_number',v_line_number,'disposition','approved_shortage_writeoff'));
    end loop;

    insert into public.inventory_control_events(
      salon_id,branch_id,actor_id,event_type,entity_type,entity_id,correlation_id,reason,metadata
    ) values(p_salon_id,v_header.source_branch_id,v_actor,'transfer.reconciliation_posted',
      'movement_header',p_movement_id::text,p_movement_id,
      'Shortage quantities written off after dual-branch approval',
      jsonb_build_object('source_approval',true,'destination_approval',true,
        'submission_event_id',v_submission.id,'lines',v_submission.metadata->'lines'));

    update public.inventory_movement_headers
    set lifecycle_state='completed',completed_by=v_actor,completed_at=clock_timestamp()
    where salon_id=p_salon_id and id=p_movement_id;
  end if;

  return jsonb_build_object('movement_id',p_movement_id,
    'state',case when v_source_approved and v_destination_approved then 'completed' else 'awaiting_other_branch' end,
    'source_approved',v_source_approved,'destination_approved',v_destination_approved);
end
$fn$;

create or replace function public.inventory_submit_transfer_reconciliation_v1(
  p_salon_id uuid,p_movement_id uuid,p_lines jsonb,p_reason text,p_idempotency_key text
) returns jsonb language sql security invoker set search_path=''
as $fn$ select private.inventory_submit_transfer_reconciliation_v1(p_salon_id,p_movement_id,p_lines,p_reason,p_idempotency_key); $fn$;

create or replace function public.inventory_approve_transfer_reconciliation_v1(
  p_salon_id uuid,p_movement_id uuid,p_branch_side text,p_decision text,p_reason text default null
) returns jsonb language sql security invoker set search_path=''
as $fn$ select private.inventory_approve_transfer_reconciliation_v1(p_salon_id,p_movement_id,p_branch_side,p_decision,p_reason); $fn$;

revoke all on function private.inventory_submit_transfer_reconciliation_v1(uuid,uuid,jsonb,text,text)
  from public,anon,authenticated,service_role;
grant execute on function private.inventory_submit_transfer_reconciliation_v1(uuid,uuid,jsonb,text,text) to authenticated;
revoke all on function private.inventory_approve_transfer_reconciliation_v1(uuid,uuid,text,text,text)
  from public,anon,authenticated,service_role;
grant execute on function private.inventory_approve_transfer_reconciliation_v1(uuid,uuid,text,text,text) to authenticated;
revoke all on function public.inventory_submit_transfer_reconciliation_v1(uuid,uuid,jsonb,text,text)
  from public,anon,service_role;
grant execute on function public.inventory_submit_transfer_reconciliation_v1(uuid,uuid,jsonb,text,text) to authenticated;
revoke all on function public.inventory_approve_transfer_reconciliation_v1(uuid,uuid,text,text,text)
  from public,anon,service_role;
grant execute on function public.inventory_approve_transfer_reconciliation_v1(uuid,uuid,text,text,text) to authenticated;

commit;

       or length(btrim(coalesce(v_item->>'reason',''))) not between 3 and 1000 then
      raise exception using errcode='22023',message='inventory_transfer_reconciliation_line_invalid';
    end if;
    v_line_number:=(v_item->>'line_number')::integer;
    v_writeoff:=(v_item->>'shortage_writeoff_quantity')::numeric;
    select ml.quantity_base into v_dispatched
    from public.inventory_movement_lines ml
    where ml.salon_id=p_salon_id and ml.header_id=p_movement_id
      and ml.line_number=v_line_number and ml.line_action='transfer_out';
    if not found then raise exception using errcode='23503',message='inventory_transfer_dispatch_line_missing'; end if;
    select coalesce(sum(
      coalesce(nullif(x.value->>'accepted_quantity','')::numeric,0)
      +coalesce(nullif(x.value->>'damaged_quantity','')::numeric,0)
      +coalesce(nullif(x.value->>'expired_quantity','')::numeric,0)
      +coalesce(nullif(x.value->>'recalled_quantity','')::numeric,0)
    ),0) into v_received
    from public.inventory_control_events e
    cross join lateral jsonb_array_elements(e.metadata->'lines') x(value)
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text and e.event_type='transfer.receipt_recorded'
      and x.value->>'line_number'=v_line_number::text;
    if v_writeoff<>v_dispatched-v_received then
      raise exception using errcode='23514',message='inventory_transfer_writeoff_must_match_full_shortage';
    end if;
    if v_writeoff=0 then
      raise exception using errcode='22023',message='inventory_transfer_writeoff_must_be_positive';
    end if;
    if exists(select 1 from public.inventory_control_events e
      cross join lateral jsonb_array_elements(e.metadata->'lines') x(value)
      where e.salon_id=p_salon_id and e.entity_type='movement_header'
        and e.entity_id=p_movement_id::text and e.event_type='transfer.reconciliation_submitted'
        and x.value->>'line_number'=v_line_number::text) then
      raise exception using errcode='55000',message='inventory_transfer_line_already_reconciled';
    end if;
  end loop;
  if exists(select 1 from jsonb_array_elements(p_lines) x(value)
    group by x.value->>'line_number' having count(*)>1) then
    raise exception using errcode='22023',message='inventory_transfer_duplicate_reconciliation_line';
  end if;
  if (select count(*) from public.inventory_movement_lines ml
      where ml.salon_id=p_salon_id and ml.header_id=p_movement_id and ml.line_action='transfer_out'
        and ml.quantity_base > coalesce((
          select sum(coalesce(nullif(rx.value->>'accepted_quantity','')::numeric,0)
            +coalesce(nullif(rx.value->>'damaged_quantity','')::numeric,0)
            +coalesce(nullif(rx.value->>'expired_quantity','')::numeric,0)
            +coalesce(nullif(rx.value->>'recalled_quantity','')::numeric,0))
          from public.inventory_control_events re
          cross join lateral jsonb_array_elements(re.metadata->'lines') rx(value)
          where re.salon_id=p_salon_id and re.entity_type='movement_header'
            and re.entity_id=p_movement_id::text and re.event_type='transfer.receipt_recorded'
            and rx.value->>'line_number'=ml.line_number::text
        ),0)) <> jsonb_array_length(p_lines) then
    raise exception using errcode='23514',message='inventory_transfer_all_shortages_must_be_reconciled';
  end if;

  insert into public.inventory_control_events(
    salon_id,branch_id,actor_id,event_type,entity_type,entity_id,correlation_id,reason,metadata
  ) values(p_salon_id,v_header.source_branch_id,v_actor,'transfer.reconciliation_submitted',
    'movement_header',p_movement_id::text,p_movement_id,btrim(p_reason),
    jsonb_build_object('lines',p_lines,'transit_location_id',v_transit_location,
      'transit_custody_account_id',v_transit_custody,'source_branch_id',v_header.source_branch_id,
      'destination_branch_id',v_header.destination_branch_id))
  returning id into v_event_id;

  v_result:=jsonb_build_object('movement_id',p_movement_id,'state','awaiting_dual_reconciliation_approval',
    'submission_event_id',v_event_id,'line_count',v_count);
  update public.inventory_idempotency set state='completed',result=v_result,completed_at=clock_timestamp()
  where id=v_existing.id;
  return v_result;
end
$fn$;

create or replace function private.inventory_approve_transfer_reconciliation_v1(
  p_salon_id uuid,p_movement_id uuid,p_branch_side text,p_decision text,p_reason text default null
) returns jsonb
language plpgsql security definer set search_path = ''
as $fn$
declare
  v_actor uuid := (select auth.uid());
  v_header public.inventory_movement_headers%rowtype;
  v_submission public.inventory_control_events%rowtype;
  v_branch uuid;
  v_source_approved boolean;
  v_destination_approved boolean;
  v_forbidden_actor boolean;
  v_item jsonb;
  v_line_number integer;
  v_writeoff numeric(18,6);
  v_dispatch public.inventory_movement_lines%rowtype;
  v_transit_location uuid;
  v_transit_custody uuid;
  v_rows integer;
  v_seq integer:=0;
begin
  if v_actor is null or p_salon_id is null or p_movement_id is null
     or p_branch_side is null or p_branch_side not in ('source','destination')
     or p_decision is null or p_decision not in ('approve','reject')
     or (p_decision='reject' and length(btrim(coalesce(p_reason,'')))<3)
     or (p_reason is not null and length(p_reason)>1000) then
    raise exception using errcode='22023',message='inventory_transfer_reconciliation_review_invalid';
  end if;

  select * into v_header from public.inventory_movement_headers h
  where h.salon_id=p_salon_id and h.id=p_movement_id and h.movement_type='transfer'
  for update;
  if not found or v_header.lifecycle_state not in ('partially_received','reconciling') then
    raise exception using errcode='55000',message='inventory_transfer_not_reconcilable';
  end if;
  v_branch:=case when p_branch_side='source' then v_header.source_branch_id else v_header.destination_branch_id end;
  if not private.has_inventory_capability_v1(p_salon_id,v_branch,'approve_transfer') then
    raise exception using errcode='42501',message='inventory_transfer_reconciliation_forbidden';
  end if;

  select * into v_submission from public.inventory_control_events e
  where e.salon_id=p_salon_id and e.entity_type='movement_header'
    and e.entity_id=p_movement_id::text and e.event_type='transfer.reconciliation_submitted'
  order by e.occurred_at desc limit 1;
  if not found then raise exception using errcode='55000',message='inventory_transfer_reconciliation_not_submitted'; end if;

  select exists(select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text and e.actor_id=v_actor
      and e.event_type in ('transfer.requested','transfer.dispatched','transfer.receipt_recorded',
        'transfer.reconciliation_submitted')) into v_forbidden_actor;
  if v_forbidden_actor then
    raise exception using errcode='42501',message='inventory_transfer_operational_actor_cannot_reconcile';
  end if;

  if exists(select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text
      and e.event_type in ('transfer.reconciliation_source_rejected','transfer.reconciliation_destination_rejected')) then
    raise exception using errcode='55000',message='inventory_transfer_reconciliation_previously_rejected';
  end if;
  if exists(select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text
      and e.event_type=case when p_branch_side='source'
        then 'transfer.reconciliation_source_approved' else 'transfer.reconciliation_destination_approved' end) then
    raise exception using errcode='55000',message='inventory_transfer_reconciliation_side_already_reviewed';
  end if;

  if exists(select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text and e.actor_id=v_actor
      and e.event_type=case when p_branch_side='source'
        then 'transfer.reconciliation_destination_approved' else 'transfer.reconciliation_source_approved' end) then
    raise exception using errcode='42501',message='inventory_transfer_dual_reviewers_must_be_distinct';
  end if;

  insert into public.inventory_control_events(
    salon_id,branch_id,actor_id,event_type,entity_type,entity_id,correlation_id,reason,metadata
  ) values(p_salon_id,v_branch,v_actor,
    case when p_decision='approve' then 'transfer.reconciliation_'||p_branch_side||'_approved'
         else 'transfer.reconciliation_'||p_branch_side||'_rejected' end,
    'movement_header',p_movement_id::text,p_movement_id,
    coalesce(nullif(btrim(p_reason),''),'Transfer reconciliation '||p_branch_side||' '||p_decision),
    jsonb_build_object('submission_event_id',v_submission.id,'decision',p_decision));

  if p_decision='reject' then
    update public.inventory_movement_headers set lifecycle_state='reconciling'
    where salon_id=p_salon_id and id=p_movement_id;
    return jsonb_build_object('movement_id',p_movement_id,'state','reconciliation_rejected',
      'rejected_by_branch',p_branch_side);
  end if;

  select exists(select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text and e.event_type='transfer.reconciliation_source_approved')
    into v_source_approved;
  select exists(select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text and e.event_type='transfer.reconciliation_destination_approved')
    into v_destination_approved;

  if v_source_approved and v_destination_approved then
    v_transit_location:=(v_submission.metadata->>'transit_location_id')::uuid;
    v_transit_custody:=(v_submission.metadata->>'transit_custody_account_id')::uuid;
    for v_item in select x.value from jsonb_array_elements(v_submission.metadata->'lines') x(value) loop
      v_line_number:=(v_item->>'line_number')::integer;
      v_writeoff:=(v_item->>'shortage_writeoff_quantity')::numeric;
      select * into v_dispatch from public.inventory_movement_lines ml
      where ml.salon_id=p_salon_id and ml.header_id=p_movement_id
        and ml.line_number=v_line_number and ml.line_action='transfer_out';
      if not found then raise exception using errcode='23503',message='inventory_transfer_dispatch_line_missing'; end if;

      update public.inventory_stock_balances b
      set quantity_on_hand=b.quantity_on_hand-v_writeoff,updated_at=clock_timestamp()
      where b.salon_id=p_salon_id and b.branch_id=v_header.source_branch_id
        and b.location_id=v_transit_location and b.custody_account_id=v_transit_custody
        and b.variant_id=v_dispatch.variant_id and b.batch_id is not distinct from v_dispatch.batch_id
        and b.stock_condition='in_transit' and b.quantity_on_hand>=v_writeoff;
      get diagnostics v_rows=row_count;
      if v_rows<>1 then raise exception using errcode='23514',message='inventory_transfer_transit_writeoff_stock_insufficient'; end if;

      v_seq:=v_seq+1;
      insert into public.inventory_movement_lines(
        salon_id,header_id,line_number,variant_id,batch_id,
        source_branch_id,source_location_id,source_custody_account_id,
        quantity,quantity_base,unit_cost_minor,line_action,source_reference,created_by
      ) values(p_salon_id,p_movement_id,100000000+v_seq,v_dispatch.variant_id,v_dispatch.batch_id,
        v_header.source_branch_id,v_transit_location,v_transit_custody,
        v_writeoff,v_writeoff,v_dispatch.unit_cost_minor,'writeoff',
        'transfer-reconciliation:'||p_movement_id::text||':line:'||v_line_number::text,v_actor);

      insert into public.inventory_quality_events(
        salon_id,branch_id,variant_id,batch_id,location_id,event_type,outcome,quantity,reason,actor_id,metadata
      ) values(p_salon_id,v_header.source_branch_id,v_dispatch.variant_id,v_dispatch.batch_id,
        v_transit_location,'inspection','fail',v_writeoff,
        btrim(v_item->>'reason'),v_actor,
        jsonb_build_object('transfer_id',p_movement_id,'line_number',v_line_number,'disposition','approved_shortage_writeoff'));
    end loop;

    insert into public.inventory_control_events(
      salon_id,branch_id,actor_id,event_type,entity_type,entity_id,correlation_id,reason,metadata
    ) values(p_salon_id,v_header.source_branch_id,v_actor,'transfer.reconciliation_posted',
      'movement_header',p_movement_id::text,p_movement_id,
      'Shortage quantities written off after dual-branch approval',
      jsonb_build_object('source_approval',true,'destination_approval',true,
        'submission_event_id',v_submission.id,'lines',v_submission.metadata->'lines'));

    update public.inventory_movement_headers
    set lifecycle_state='completed',completed_by=v_actor,completed_at=clock_timestamp()
    where salon_id=p_salon_id and id=p_movement_id;
  end if;

  return jsonb_build_object('movement_id',p_movement_id,
    'state',case when v_source_approved and v_destination_approved then 'completed' else 'awaiting_other_branch' end,
    'source_approved',v_source_approved,'destination_approved',v_destination_approved);
end
$fn$;

create or replace function public.inventory_submit_transfer_reconciliation_v1(
  p_salon_id uuid,p_movement_id uuid,p_lines jsonb,p_reason text,p_idempotency_key text
) returns jsonb language sql security invoker set search_path=''
as $fn$ select private.inventory_submit_transfer_reconciliation_v1(p_salon_id,p_movement_id,p_lines,p_reason,p_idempotency_key); $fn$;

create or replace function public.inventory_approve_transfer_reconciliation_v1(
  p_salon_id uuid,p_movement_id uuid,p_branch_side text,p_decision text,p_reason text default null
) returns jsonb language sql security invoker set search_path=''
as $fn$ select private.inventory_approve_transfer_reconciliation_v1(p_salon_id,p_movement_id,p_branch_side,p_decision,p_reason); $fn$;

revoke all on function private.inventory_submit_transfer_reconciliation_v1(uuid,uuid,jsonb,text,text)
  from public,anon,authenticated,service_role;
grant execute on function private.inventory_submit_transfer_reconciliation_v1(uuid,uuid,jsonb,text,text) to authenticated;
revoke all on function private.inventory_approve_transfer_reconciliation_v1(uuid,uuid,text,text,text)
  from public,anon,authenticated,service_role;
grant execute on function private.inventory_approve_transfer_reconciliation_v1(uuid,uuid,text,text,text) to authenticated;
revoke all on function public.inventory_submit_transfer_reconciliation_v1(uuid,uuid,jsonb,text,text)
  from public,anon,service_role;
grant execute on function public.inventory_submit_transfer_reconciliation_v1(uuid,uuid,jsonb,text,text) to authenticated;
revoke all on function public.inventory_approve_transfer_reconciliation_v1(uuid,uuid,text,text,text)
  from public,anon,service_role;
grant execute on function public.inventory_approve_transfer_reconciliation_v1(uuid,uuid,text,text,text) to authenticated;

commit;

       or length(btrim(coalesce(v_item->>'reason',''))) not between 3 and 1000 then
      raise exception using errcode='22023',message='inventory_transfer_reconciliation_line_invalid';
    end if;
    v_line_number:=(v_item->>'line_number')::integer;
    v_writeoff:=(v_item->>'shortage_writeoff_quantity')::numeric;
    select ml.quantity_base into v_dispatched
    from public.inventory_movement_lines ml
    where ml.salon_id=p_salon_id and ml.header_id=p_movement_id
      and ml.line_number=v_line_number and ml.line_action='transfer_out';
    if not found then raise exception using errcode='23503',message='inventory_transfer_dispatch_line_missing'; end if;
    select coalesce(sum(
      coalesce(nullif(x.value->>'accepted_quantity','')::numeric,0)
      +coalesce(nullif(x.value->>'damaged_quantity','')::numeric,0)
      +coalesce(nullif(x.value->>'expired_quantity','')::numeric,0)
      +coalesce(nullif(x.value->>'recalled_quantity','')::numeric,0)
    ),0) into v_received
    from public.inventory_control_events e
    cross join lateral jsonb_array_elements(e.metadata->'lines') x(value)
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text and e.event_type='transfer.receipt_recorded'
      and x.value->>'line_number'=v_line_number::text;
    if v_writeoff<>v_dispatched-v_received then
      raise exception using errcode='23514',message='inventory_transfer_writeoff_must_match_full_shortage';
    end if;
    if v_writeoff=0 then
      raise exception using errcode='22023',message='inventory_transfer_writeoff_must_be_positive';
    end if;
    if exists(select 1 from public.inventory_control_events e
      cross join lateral jsonb_array_elements(e.metadata->'lines') x(value)
      where e.salon_id=p_salon_id and e.entity_type='movement_header'
        and e.entity_id=p_movement_id::text and e.event_type='transfer.reconciliation_submitted'
        and x.value->>'line_number'=v_line_number::text) then
      raise exception using errcode='55000',message='inventory_transfer_line_already_reconciled';
    end if;
  end loop;
  if exists(select 1 from jsonb_array_elements(p_lines) x(value)
    group by x.value->>'line_number' having count(*)>1) then
    raise exception using errcode='22023',message='inventory_transfer_duplicate_reconciliation_line';
  end if;
  if (select count(*) from public.inventory_movement_lines ml
      where ml.salon_id=p_salon_id and ml.header_id=p_movement_id and ml.line_action='transfer_out'
        and ml.quantity_base > coalesce((
          select sum(coalesce(nullif(rx.value->>'accepted_quantity','')::numeric,0)
            +coalesce(nullif(rx.value->>'damaged_quantity','')::numeric,0)
            +coalesce(nullif(rx.value->>'expired_quantity','')::numeric,0)
            +coalesce(nullif(rx.value->>'recalled_quantity','')::numeric,0))
          from public.inventory_control_events re
          cross join lateral jsonb_array_elements(re.metadata->'lines') rx(value)
          where re.salon_id=p_salon_id and re.entity_type='movement_header'
            and re.entity_id=p_movement_id::text and re.event_type='transfer.receipt_recorded'
            and rx.value->>'line_number'=ml.line_number::text
        ),0)) <> jsonb_array_length(p_lines) then
    raise exception using errcode='23514',message='inventory_transfer_all_shortages_must_be_reconciled';
  end if;

  insert into public.inventory_control_events(
    salon_id,branch_id,actor_id,event_type,entity_type,entity_id,correlation_id,reason,metadata
  ) values(p_salon_id,v_header.source_branch_id,v_actor,'transfer.reconciliation_submitted',
    'movement_header',p_movement_id::text,p_movement_id,btrim(p_reason),
    jsonb_build_object('lines',p_lines,'transit_location_id',v_transit_location,
      'transit_custody_account_id',v_transit_custody,'source_branch_id',v_header.source_branch_id,
      'destination_branch_id',v_header.destination_branch_id))
  returning id into v_event_id;

  v_result:=jsonb_build_object('movement_id',p_movement_id,'state','awaiting_dual_reconciliation_approval',
    'submission_event_id',v_event_id,'line_count',v_count);
  update public.inventory_idempotency set state='completed',result=v_result,completed_at=clock_timestamp()
  where id=v_existing.id;
  return v_result;
end
$fn$;

create or replace function private.inventory_approve_transfer_reconciliation_v1(
  p_salon_id uuid,p_movement_id uuid,p_branch_side text,p_decision text,p_reason text default null
) returns jsonb
language plpgsql security definer set search_path = ''
as $fn$
declare
  v_actor uuid := (select auth.uid());
  v_header public.inventory_movement_headers%rowtype;
  v_submission public.inventory_control_events%rowtype;
  v_branch uuid;
  v_source_approved boolean;
  v_destination_approved boolean;
  v_forbidden_actor boolean;
  v_item jsonb;
  v_line_number integer;
  v_writeoff numeric(18,6);
  v_dispatch public.inventory_movement_lines%rowtype;
  v_transit_location uuid;
  v_transit_custody uuid;
  v_rows integer;
  v_seq integer:=0;
begin
  if v_actor is null or p_salon_id is null or p_movement_id is null
     or p_branch_side is null or p_branch_side not in ('source','destination')
     or p_decision is null or p_decision not in ('approve','reject')
     or (p_decision='reject' and length(btrim(coalesce(p_reason,'')))<3)
     or (p_reason is not null and length(p_reason)>1000) then
    raise exception using errcode='22023',message='inventory_transfer_reconciliation_review_invalid';
  end if;

  select * into v_header from public.inventory_movement_headers h
  where h.salon_id=p_salon_id and h.id=p_movement_id and h.movement_type='transfer'
  for update;
  if not found or v_header.lifecycle_state not in ('partially_received','reconciling') then
    raise exception using errcode='55000',message='inventory_transfer_not_reconcilable';
  end if;
  v_branch:=case when p_branch_side='source' then v_header.source_branch_id else v_header.destination_branch_id end;
  if not private.has_inventory_capability_v1(p_salon_id,v_branch,'approve_transfer') then
    raise exception using errcode='42501',message='inventory_transfer_reconciliation_forbidden';
  end if;

  select * into v_submission from public.inventory_control_events e
  where e.salon_id=p_salon_id and e.entity_type='movement_header'
    and e.entity_id=p_movement_id::text and e.event_type='transfer.reconciliation_submitted'
  order by e.occurred_at desc limit 1;
  if not found then raise exception using errcode='55000',message='inventory_transfer_reconciliation_not_submitted'; end if;

  select exists(select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text and e.actor_id=v_actor
      and e.event_type in ('transfer.requested','transfer.dispatched','transfer.receipt_recorded',
        'transfer.reconciliation_submitted')) into v_forbidden_actor;
  if v_forbidden_actor then
    raise exception using errcode='42501',message='inventory_transfer_operational_actor_cannot_reconcile';
  end if;

  if exists(select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text
      and e.event_type in ('transfer.reconciliation_source_rejected','transfer.reconciliation_destination_rejected')) then
    raise exception using errcode='55000',message='inventory_transfer_reconciliation_previously_rejected';
  end if;
  if exists(select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text
      and e.event_type=case when p_branch_side='source'
        then 'transfer.reconciliation_source_approved' else 'transfer.reconciliation_destination_approved' end) then
    raise exception using errcode='55000',message='inventory_transfer_reconciliation_side_already_reviewed';
  end if;

  if exists(select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text and e.actor_id=v_actor
      and e.event_type=case when p_branch_side='source'
        then 'transfer.reconciliation_destination_approved' else 'transfer.reconciliation_source_approved' end) then
    raise exception using errcode='42501',message='inventory_transfer_dual_reviewers_must_be_distinct';
  end if;

  insert into public.inventory_control_events(
    salon_id,branch_id,actor_id,event_type,entity_type,entity_id,correlation_id,reason,metadata
  ) values(p_salon_id,v_branch,v_actor,
    case when p_decision='approve' then 'transfer.reconciliation_'||p_branch_side||'_approved'
         else 'transfer.reconciliation_'||p_branch_side||'_rejected' end,
    'movement_header',p_movement_id::text,p_movement_id,
    coalesce(nullif(btrim(p_reason),''),'Transfer reconciliation '||p_branch_side||' '||p_decision),
    jsonb_build_object('submission_event_id',v_submission.id,'decision',p_decision));

  if p_decision='reject' then
    update public.inventory_movement_headers set lifecycle_state='reconciling'
    where salon_id=p_salon_id and id=p_movement_id;
    return jsonb_build_object('movement_id',p_movement_id,'state','reconciliation_rejected',
      'rejected_by_branch',p_branch_side);
  end if;

  select exists(select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text and e.event_type='transfer.reconciliation_source_approved')
    into v_source_approved;
  select exists(select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text and e.event_type='transfer.reconciliation_destination_approved')
    into v_destination_approved;

  if v_source_approved and v_destination_approved then
    v_transit_location:=(v_submission.metadata->>'transit_location_id')::uuid;
    v_transit_custody:=(v_submission.metadata->>'transit_custody_account_id')::uuid;
    for v_item in select x.value from jsonb_array_elements(v_submission.metadata->'lines') x(value) loop
      v_line_number:=(v_item->>'line_number')::integer;
      v_writeoff:=(v_item->>'shortage_writeoff_quantity')::numeric;
      select * into v_dispatch from public.inventory_movement_lines ml
      where ml.salon_id=p_salon_id and ml.header_id=p_movement_id
        and ml.line_number=v_line_number and ml.line_action='transfer_out';
      if not found then raise exception using errcode='23503',message='inventory_transfer_dispatch_line_missing'; end if;

      update public.inventory_stock_balances b
      set quantity_on_hand=b.quantity_on_hand-v_writeoff,updated_at=clock_timestamp()
      where b.salon_id=p_salon_id and b.branch_id=v_header.source_branch_id
        and b.location_id=v_transit_location and b.custody_account_id=v_transit_custody
        and b.variant_id=v_dispatch.variant_id and b.batch_id is not distinct from v_dispatch.batch_id
        and b.stock_condition='in_transit' and b.quantity_on_hand>=v_writeoff;
      get diagnostics v_rows=row_count;
      if v_rows<>1 then raise exception using errcode='23514',message='inventory_transfer_transit_writeoff_stock_insufficient'; end if;

      v_seq:=v_seq+1;
      insert into public.inventory_movement_lines(
        salon_id,header_id,line_number,variant_id,batch_id,
        source_branch_id,source_location_id,source_custody_account_id,
        quantity,quantity_base,unit_cost_minor,line_action,source_reference,created_by
      ) values(p_salon_id,p_movement_id,100000000+v_seq,v_dispatch.variant_id,v_dispatch.batch_id,
        v_header.source_branch_id,v_transit_location,v_transit_custody,
        v_writeoff,v_writeoff,v_dispatch.unit_cost_minor,'writeoff',
        'transfer-reconciliation:'||p_movement_id::text||':line:'||v_line_number::text,v_actor);

      insert into public.inventory_quality_events(
        salon_id,branch_id,variant_id,batch_id,location_id,event_type,outcome,quantity,reason,actor_id,metadata
      ) values(p_salon_id,v_header.source_branch_id,v_dispatch.variant_id,v_dispatch.batch_id,
        v_transit_location,'inspection','fail',v_writeoff,
        btrim(v_item->>'reason'),v_actor,
        jsonb_build_object('transfer_id',p_movement_id,'line_number',v_line_number,'disposition','approved_shortage_writeoff'));
    end loop;

    insert into public.inventory_control_events(
      salon_id,branch_id,actor_id,event_type,entity_type,entity_id,correlation_id,reason,metadata
    ) values(p_salon_id,v_header.source_branch_id,v_actor,'transfer.reconciliation_posted',
      'movement_header',p_movement_id::text,p_movement_id,
      'Shortage quantities written off after dual-branch approval',
      jsonb_build_object('source_approval',true,'destination_approval',true,
        'submission_event_id',v_submission.id,'lines',v_submission.metadata->'lines'));

    update public.inventory_movement_headers
    set lifecycle_state='completed',completed_by=v_actor,completed_at=clock_timestamp()
    where salon_id=p_salon_id and id=p_movement_id;
  end if;

  return jsonb_build_object('movement_id',p_movement_id,
    'state',case when v_source_approved and v_destination_approved then 'completed' else 'awaiting_other_branch' end,
    'source_approved',v_source_approved,'destination_approved',v_destination_approved);
end
$fn$;

create or replace function public.inventory_submit_transfer_reconciliation_v1(
  p_salon_id uuid,p_movement_id uuid,p_lines jsonb,p_reason text,p_idempotency_key text
) returns jsonb language sql security invoker set search_path=''
as $fn$ select private.inventory_submit_transfer_reconciliation_v1(p_salon_id,p_movement_id,p_lines,p_reason,p_idempotency_key); $fn$;

create or replace function public.inventory_approve_transfer_reconciliation_v1(
  p_salon_id uuid,p_movement_id uuid,p_branch_side text,p_decision text,p_reason text default null
) returns jsonb language sql security invoker set search_path=''
as $fn$ select private.inventory_approve_transfer_reconciliation_v1(p_salon_id,p_movement_id,p_branch_side,p_decision,p_reason); $fn$;

revoke all on function private.inventory_submit_transfer_reconciliation_v1(uuid,uuid,jsonb,text,text)
  from public,anon,authenticated,service_role;
grant execute on function private.inventory_submit_transfer_reconciliation_v1(uuid,uuid,jsonb,text,text) to authenticated;
revoke all on function private.inventory_approve_transfer_reconciliation_v1(uuid,uuid,text,text,text)
  from public,anon,authenticated,service_role;
grant execute on function private.inventory_approve_transfer_reconciliation_v1(uuid,uuid,text,text,text) to authenticated;
revoke all on function public.inventory_submit_transfer_reconciliation_v1(uuid,uuid,jsonb,text,text)
  from public,anon,service_role;
grant execute on function public.inventory_submit_transfer_reconciliation_v1(uuid,uuid,jsonb,text,text) to authenticated;
revoke all on function public.inventory_approve_transfer_reconciliation_v1(uuid,uuid,text,text,text)
  from public,anon,service_role;
grant execute on function public.inventory_approve_transfer_reconciliation_v1(uuid,uuid,text,text,text) to authenticated;

commit;

       or length(btrim(coalesce(v_item->>'reason',''))) not between 3 and 1000 then
      raise exception using errcode='22023',message='inventory_transfer_reconciliation_line_invalid';
    end if;
    v_line_number:=(v_item->>'line_number')::integer;
    v_writeoff:=(v_item->>'shortage_writeoff_quantity')::numeric;
    select ml.quantity_base into v_dispatched
    from public.inventory_movement_lines ml
    where ml.salon_id=p_salon_id and ml.header_id=p_movement_id
      and ml.line_number=v_line_number and ml.line_action='transfer_out';
    if not found then raise exception using errcode='23503',message='inventory_transfer_dispatch_line_missing'; end if;
    select coalesce(sum(
      coalesce(nullif(x.value->>'accepted_quantity','')::numeric,0)
      +coalesce(nullif(x.value->>'damaged_quantity','')::numeric,0)
      +coalesce(nullif(x.value->>'expired_quantity','')::numeric,0)
      +coalesce(nullif(x.value->>'recalled_quantity','')::numeric,0)
    ),0) into v_received
    from public.inventory_control_events e
    cross join lateral jsonb_array_elements(e.metadata->'lines') x(value)
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text and e.event_type='transfer.receipt_recorded'
      and x.value->>'line_number'=v_line_number::text;
    if v_writeoff<>v_dispatched-v_received then
      raise exception using errcode='23514',message='inventory_transfer_writeoff_must_match_full_shortage';
    end if;
    if v_writeoff=0 then
      raise exception using errcode='22023',message='inventory_transfer_writeoff_must_be_positive';
    end if;
    if exists(select 1 from public.inventory_control_events e
      cross join lateral jsonb_array_elements(e.metadata->'lines') x(value)
      where e.salon_id=p_salon_id and e.entity_type='movement_header'
        and e.entity_id=p_movement_id::text and e.event_type='transfer.reconciliation_submitted'
        and x.value->>'line_number'=v_line_number::text) then
      raise exception using errcode='55000',message='inventory_transfer_line_already_reconciled';
    end if;
  end loop;
  if exists(select 1 from jsonb_array_elements(p_lines) x(value)
    group by x.value->>'line_number' having count(*)>1) then
    raise exception using errcode='22023',message='inventory_transfer_duplicate_reconciliation_line';
  end if;
  if (select count(*) from public.inventory_movement_lines ml
      where ml.salon_id=p_salon_id and ml.header_id=p_movement_id and ml.line_action='transfer_out'
        and ml.quantity_base > coalesce((
          select sum(coalesce(nullif(rx.value->>'accepted_quantity','')::numeric,0)
            +coalesce(nullif(rx.value->>'damaged_quantity','')::numeric,0)
            +coalesce(nullif(rx.value->>'expired_quantity','')::numeric,0)
            +coalesce(nullif(rx.value->>'recalled_quantity','')::numeric,0))
          from public.inventory_control_events re
          cross join lateral jsonb_array_elements(re.metadata->'lines') rx(value)
          where re.salon_id=p_salon_id and re.entity_type='movement_header'
            and re.entity_id=p_movement_id::text and re.event_type='transfer.receipt_recorded'
            and rx.value->>'line_number'=ml.line_number::text
        ),0)) <> jsonb_array_length(p_lines) then
    raise exception using errcode='23514',message='inventory_transfer_all_shortages_must_be_reconciled';
  end if;

  insert into public.inventory_control_events(
    salon_id,branch_id,actor_id,event_type,entity_type,entity_id,correlation_id,reason,metadata
  ) values(p_salon_id,v_header.source_branch_id,v_actor,'transfer.reconciliation_submitted',
    'movement_header',p_movement_id::text,p_movement_id,btrim(p_reason),
    jsonb_build_object('lines',p_lines,'transit_location_id',v_transit_location,
      'transit_custody_account_id',v_transit_custody,'source_branch_id',v_header.source_branch_id,
      'destination_branch_id',v_header.destination_branch_id))
  returning id into v_event_id;

  v_result:=jsonb_build_object('movement_id',p_movement_id,'state','awaiting_dual_reconciliation_approval',
    'submission_event_id',v_event_id,'line_count',v_count);
  update public.inventory_idempotency set state='completed',result=v_result,completed_at=clock_timestamp()
  where id=v_existing.id;
  return v_result;
end
$fn$;

create or replace function private.inventory_approve_transfer_reconciliation_v1(
  p_salon_id uuid,p_movement_id uuid,p_branch_side text,p_decision text,p_reason text default null
) returns jsonb
language plpgsql security definer set search_path = ''
as $fn$
declare
  v_actor uuid := (select auth.uid());
  v_header public.inventory_movement_headers%rowtype;
  v_submission public.inventory_control_events%rowtype;
  v_branch uuid;
  v_source_approved boolean;
  v_destination_approved boolean;
  v_forbidden_actor boolean;
  v_item jsonb;
  v_line_number integer;
  v_writeoff numeric(18,6);
  v_dispatch public.inventory_movement_lines%rowtype;
  v_transit_location uuid;
  v_transit_custody uuid;
  v_rows integer;
  v_seq integer:=0;
begin
  if v_actor is null or p_salon_id is null or p_movement_id is null
     or p_branch_side is null or p_branch_side not in ('source','destination')
     or p_decision is null or p_decision not in ('approve','reject')
     or (p_decision='reject' and length(btrim(coalesce(p_reason,'')))<3)
     or (p_reason is not null and length(p_reason)>1000) then
    raise exception using errcode='22023',message='inventory_transfer_reconciliation_review_invalid';
  end if;

  select * into v_header from public.inventory_movement_headers h
  where h.salon_id=p_salon_id and h.id=p_movement_id and h.movement_type='transfer'
  for update;
  if not found or v_header.lifecycle_state not in ('partially_received','reconciling') then
    raise exception using errcode='55000',message='inventory_transfer_not_reconcilable';
  end if;
  v_branch:=case when p_branch_side='source' then v_header.source_branch_id else v_header.destination_branch_id end;
  if not private.has_inventory_capability_v1(p_salon_id,v_branch,'approve_transfer') then
    raise exception using errcode='42501',message='inventory_transfer_reconciliation_forbidden';
  end if;

  select * into v_submission from public.inventory_control_events e
  where e.salon_id=p_salon_id and e.entity_type='movement_header'
    and e.entity_id=p_movement_id::text and e.event_type='transfer.reconciliation_submitted'
  order by e.occurred_at desc limit 1;
  if not found then raise exception using errcode='55000',message='inventory_transfer_reconciliation_not_submitted'; end if;

  select exists(select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text and e.actor_id=v_actor
      and e.event_type in ('transfer.requested','transfer.dispatched','transfer.receipt_recorded',
        'transfer.reconciliation_submitted')) into v_forbidden_actor;
  if v_forbidden_actor then
    raise exception using errcode='42501',message='inventory_transfer_operational_actor_cannot_reconcile';
  end if;

  if exists(select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text
      and e.event_type in ('transfer.reconciliation_source_rejected','transfer.reconciliation_destination_rejected')) then
    raise exception using errcode='55000',message='inventory_transfer_reconciliation_previously_rejected';
  end if;
  if exists(select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text
      and e.event_type=case when p_branch_side='source'
        then 'transfer.reconciliation_source_approved' else 'transfer.reconciliation_destination_approved' end) then
    raise exception using errcode='55000',message='inventory_transfer_reconciliation_side_already_reviewed';
  end if;

  if exists(select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text and e.actor_id=v_actor
      and e.event_type=case when p_branch_side='source'
        then 'transfer.reconciliation_destination_approved' else 'transfer.reconciliation_source_approved' end) then
    raise exception using errcode='42501',message='inventory_transfer_dual_reviewers_must_be_distinct';
  end if;

  insert into public.inventory_control_events(
    salon_id,branch_id,actor_id,event_type,entity_type,entity_id,correlation_id,reason,metadata
  ) values(p_salon_id,v_branch,v_actor,
    case when p_decision='approve' then 'transfer.reconciliation_'||p_branch_side||'_approved'
         else 'transfer.reconciliation_'||p_branch_side||'_rejected' end,
    'movement_header',p_movement_id::text,p_movement_id,
    coalesce(nullif(btrim(p_reason),''),'Transfer reconciliation '||p_branch_side||' '||p_decision),
    jsonb_build_object('submission_event_id',v_submission.id,'decision',p_decision));

  if p_decision='reject' then
    update public.inventory_movement_headers set lifecycle_state='reconciling'
    where salon_id=p_salon_id and id=p_movement_id;
    return jsonb_build_object('movement_id',p_movement_id,'state','reconciliation_rejected',
      'rejected_by_branch',p_branch_side);
  end if;

  select exists(select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text and e.event_type='transfer.reconciliation_source_approved')
    into v_source_approved;
  select exists(select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text and e.event_type='transfer.reconciliation_destination_approved')
    into v_destination_approved;

  if v_source_approved and v_destination_approved then
    v_transit_location:=(v_submission.metadata->>'transit_location_id')::uuid;
    v_transit_custody:=(v_submission.metadata->>'transit_custody_account_id')::uuid;
    for v_item in select x.value from jsonb_array_elements(v_submission.metadata->'lines') x(value) loop
      v_line_number:=(v_item->>'line_number')::integer;
      v_writeoff:=(v_item->>'shortage_writeoff_quantity')::numeric;
      select * into v_dispatch from public.inventory_movement_lines ml
      where ml.salon_id=p_salon_id and ml.header_id=p_movement_id
        and ml.line_number=v_line_number and ml.line_action='transfer_out';
      if not found then raise exception using errcode='23503',message='inventory_transfer_dispatch_line_missing'; end if;

      update public.inventory_stock_balances b
      set quantity_on_hand=b.quantity_on_hand-v_writeoff,updated_at=clock_timestamp()
      where b.salon_id=p_salon_id and b.branch_id=v_header.source_branch_id
        and b.location_id=v_transit_location and b.custody_account_id=v_transit_custody
        and b.variant_id=v_dispatch.variant_id and b.batch_id is not distinct from v_dispatch.batch_id
        and b.stock_condition='in_transit' and b.quantity_on_hand>=v_writeoff;
      get diagnostics v_rows=row_count;
      if v_rows<>1 then raise exception using errcode='23514',message='inventory_transfer_transit_writeoff_stock_insufficient'; end if;

      v_seq:=v_seq+1;
      insert into public.inventory_movement_lines(
        salon_id,header_id,line_number,variant_id,batch_id,
        source_branch_id,source_location_id,source_custody_account_id,
        quantity,quantity_base,unit_cost_minor,line_action,source_reference,created_by
      ) values(p_salon_id,p_movement_id,100000000+v_seq,v_dispatch.variant_id,v_dispatch.batch_id,
        v_header.source_branch_id,v_transit_location,v_transit_custody,
        v_writeoff,v_writeoff,v_dispatch.unit_cost_minor,'writeoff',
        'transfer-reconciliation:'||p_movement_id::text||':line:'||v_line_number::text,v_actor);

      insert into public.inventory_quality_events(
        salon_id,branch_id,variant_id,batch_id,location_id,event_type,outcome,quantity,reason,actor_id,metadata
      ) values(p_salon_id,v_header.source_branch_id,v_dispatch.variant_id,v_dispatch.batch_id,
        v_transit_location,'inspection','fail',v_writeoff,
        btrim(v_item->>'reason'),v_actor,
        jsonb_build_object('transfer_id',p_movement_id,'line_number',v_line_number,'disposition','approved_shortage_writeoff'));
    end loop;

    insert into public.inventory_control_events(
      salon_id,branch_id,actor_id,event_type,entity_type,entity_id,correlation_id,reason,metadata
    ) values(p_salon_id,v_header.source_branch_id,v_actor,'transfer.reconciliation_posted',
      'movement_header',p_movement_id::text,p_movement_id,
      'Shortage quantities written off after dual-branch approval',
      jsonb_build_object('source_approval',true,'destination_approval',true,
        'submission_event_id',v_submission.id,'lines',v_submission.metadata->'lines'));

    update public.inventory_movement_headers
    set lifecycle_state='completed',completed_by=v_actor,completed_at=clock_timestamp()
    where salon_id=p_salon_id and id=p_movement_id;
  end if;

  return jsonb_build_object('movement_id',p_movement_id,
    'state',case when v_source_approved and v_destination_approved then 'completed' else 'awaiting_other_branch' end,
    'source_approved',v_source_approved,'destination_approved',v_destination_approved);
end
$fn$;

create or replace function public.inventory_submit_transfer_reconciliation_v1(
  p_salon_id uuid,p_movement_id uuid,p_lines jsonb,p_reason text,p_idempotency_key text
) returns jsonb language sql security invoker set search_path=''
as $fn$ select private.inventory_submit_transfer_reconciliation_v1(p_salon_id,p_movement_id,p_lines,p_reason,p_idempotency_key); $fn$;

create or replace function public.inventory_approve_transfer_reconciliation_v1(
  p_salon_id uuid,p_movement_id uuid,p_branch_side text,p_decision text,p_reason text default null
) returns jsonb language sql security invoker set search_path=''
as $fn$ select private.inventory_approve_transfer_reconciliation_v1(p_salon_id,p_movement_id,p_branch_side,p_decision,p_reason); $fn$;

revoke all on function private.inventory_submit_transfer_reconciliation_v1(uuid,uuid,jsonb,text,text)
  from public,anon,authenticated,service_role;
grant execute on function private.inventory_submit_transfer_reconciliation_v1(uuid,uuid,jsonb,text,text) to authenticated;
revoke all on function private.inventory_approve_transfer_reconciliation_v1(uuid,uuid,text,text,text)
  from public,anon,authenticated,service_role;
grant execute on function private.inventory_approve_transfer_reconciliation_v1(uuid,uuid,text,text,text) to authenticated;
revoke all on function public.inventory_submit_transfer_reconciliation_v1(uuid,uuid,jsonb,text,text)
  from public,anon,service_role;
grant execute on function public.inventory_submit_transfer_reconciliation_v1(uuid,uuid,jsonb,text,text) to authenticated;
revoke all on function public.inventory_approve_transfer_reconciliation_v1(uuid,uuid,text,text,text)
  from public,anon,service_role;
grant execute on function public.inventory_approve_transfer_reconciliation_v1(uuid,uuid,text,text,text) to authenticated;

commit;

       or length(btrim(coalesce(v_item->>'reason',''))) not between 3 and 1000 then
      raise exception using errcode='22023',message='inventory_transfer_reconciliation_line_invalid';
    end if;
    v_line_number:=(v_item->>'line_number')::integer;
    v_writeoff:=(v_item->>'shortage_writeoff_quantity')::numeric;
    select ml.quantity_base into v_dispatched
    from public.inventory_movement_lines ml
    where ml.salon_id=p_salon_id and ml.header_id=p_movement_id
      and ml.line_number=v_line_number and ml.line_action='transfer_out';
    if not found then raise exception using errcode='23503',message='inventory_transfer_dispatch_line_missing'; end if;
    select coalesce(sum(
      coalesce(nullif(x.value->>'accepted_quantity','')::numeric,0)
      +coalesce(nullif(x.value->>'damaged_quantity','')::numeric,0)
      +coalesce(nullif(x.value->>'expired_quantity','')::numeric,0)
      +coalesce(nullif(x.value->>'recalled_quantity','')::numeric,0)
    ),0) into v_received
    from public.inventory_control_events e
    cross join lateral jsonb_array_elements(e.metadata->'lines') x(value)
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text and e.event_type='transfer.receipt_recorded'
      and x.value->>'line_number'=v_line_number::text;
    if v_writeoff<>v_dispatched-v_received then
      raise exception using errcode='23514',message='inventory_transfer_writeoff_must_match_full_shortage';
    end if;
    if v_writeoff=0 then
      raise exception using errcode='22023',message='inventory_transfer_writeoff_must_be_positive';
    end if;
    if exists(select 1 from public.inventory_control_events e
      cross join lateral jsonb_array_elements(e.metadata->'lines') x(value)
      where e.salon_id=p_salon_id and e.entity_type='movement_header'
        and e.entity_id=p_movement_id::text and e.event_type='transfer.reconciliation_submitted'
        and x.value->>'line_number'=v_line_number::text) then
      raise exception using errcode='55000',message='inventory_transfer_line_already_reconciled';
    end if;
  end loop;
  if exists(select 1 from jsonb_array_elements(p_lines) x(value)
    group by x.value->>'line_number' having count(*)>1) then
    raise exception using errcode='22023',message='inventory_transfer_duplicate_reconciliation_line';
  end if;
  if (select count(*) from public.inventory_movement_lines ml
      where ml.salon_id=p_salon_id and ml.header_id=p_movement_id and ml.line_action='transfer_out'
        and ml.quantity_base > coalesce((
          select sum(coalesce(nullif(rx.value->>'accepted_quantity','')::numeric,0)
            +coalesce(nullif(rx.value->>'damaged_quantity','')::numeric,0)
            +coalesce(nullif(rx.value->>'expired_quantity','')::numeric,0)
            +coalesce(nullif(rx.value->>'recalled_quantity','')::numeric,0))
          from public.inventory_control_events re
          cross join lateral jsonb_array_elements(re.metadata->'lines') rx(value)
          where re.salon_id=p_salon_id and re.entity_type='movement_header'
            and re.entity_id=p_movement_id::text and re.event_type='transfer.receipt_recorded'
            and rx.value->>'line_number'=ml.line_number::text
        ),0)) <> jsonb_array_length(p_lines) then
    raise exception using errcode='23514',message='inventory_transfer_all_shortages_must_be_reconciled';
  end if;

  insert into public.inventory_control_events(
    salon_id,branch_id,actor_id,event_type,entity_type,entity_id,correlation_id,reason,metadata
  ) values(p_salon_id,v_header.source_branch_id,v_actor,'transfer.reconciliation_submitted',
    'movement_header',p_movement_id::text,p_movement_id,btrim(p_reason),
    jsonb_build_object('lines',p_lines,'transit_location_id',v_transit_location,
      'transit_custody_account_id',v_transit_custody,'source_branch_id',v_header.source_branch_id,
      'destination_branch_id',v_header.destination_branch_id))
  returning id into v_event_id;

  v_result:=jsonb_build_object('movement_id',p_movement_id,'state','awaiting_dual_reconciliation_approval',
    'submission_event_id',v_event_id,'line_count',v_count);
  update public.inventory_idempotency set state='completed',result=v_result,completed_at=clock_timestamp()
  where id=v_existing.id;
  return v_result;
end
$fn$;

create or replace function private.inventory_approve_transfer_reconciliation_v1(
  p_salon_id uuid,p_movement_id uuid,p_branch_side text,p_decision text,p_reason text default null
) returns jsonb
language plpgsql security definer set search_path = ''
as $fn$
declare
  v_actor uuid := (select auth.uid());
  v_header public.inventory_movement_headers%rowtype;
  v_submission public.inventory_control_events%rowtype;
  v_branch uuid;
  v_source_approved boolean;
  v_destination_approved boolean;
  v_forbidden_actor boolean;
  v_item jsonb;
  v_line_number integer;
  v_writeoff numeric(18,6);
  v_dispatch public.inventory_movement_lines%rowtype;
  v_transit_location uuid;
  v_transit_custody uuid;
  v_rows integer;
  v_seq integer:=0;
begin
  if v_actor is null or p_salon_id is null or p_movement_id is null
     or p_branch_side is null or p_branch_side not in ('source','destination')
     or p_decision is null or p_decision not in ('approve','reject')
     or (p_decision='reject' and length(btrim(coalesce(p_reason,'')))<3)
     or (p_reason is not null and length(p_reason)>1000) then
    raise exception using errcode='22023',message='inventory_transfer_reconciliation_review_invalid';
  end if;

  select * into v_header from public.inventory_movement_headers h
  where h.salon_id=p_salon_id and h.id=p_movement_id and h.movement_type='transfer'
  for update;
  if not found or v_header.lifecycle_state not in ('partially_received','reconciling') then
    raise exception using errcode='55000',message='inventory_transfer_not_reconcilable';
  end if;
  v_branch:=case when p_branch_side='source' then v_header.source_branch_id else v_header.destination_branch_id end;
  if not private.has_inventory_capability_v1(p_salon_id,v_branch,'approve_transfer') then
    raise exception using errcode='42501',message='inventory_transfer_reconciliation_forbidden';
  end if;

  select * into v_submission from public.inventory_control_events e
  where e.salon_id=p_salon_id and e.entity_type='movement_header'
    and e.entity_id=p_movement_id::text and e.event_type='transfer.reconciliation_submitted'
  order by e.occurred_at desc limit 1;
  if not found then raise exception using errcode='55000',message='inventory_transfer_reconciliation_not_submitted'; end if;

  select exists(select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text and e.actor_id=v_actor
      and e.event_type in ('transfer.requested','transfer.dispatched','transfer.receipt_recorded',
        'transfer.reconciliation_submitted')) into v_forbidden_actor;
  if v_forbidden_actor then
    raise exception using errcode='42501',message='inventory_transfer_operational_actor_cannot_reconcile';
  end if;

  if exists(select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text
      and e.event_type in ('transfer.reconciliation_source_rejected','transfer.reconciliation_destination_rejected')) then
    raise exception using errcode='55000',message='inventory_transfer_reconciliation_previously_rejected';
  end if;
  if exists(select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text
      and e.event_type=case when p_branch_side='source'
        then 'transfer.reconciliation_source_approved' else 'transfer.reconciliation_destination_approved' end) then
    raise exception using errcode='55000',message='inventory_transfer_reconciliation_side_already_reviewed';
  end if;

  if exists(select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text and e.actor_id=v_actor
      and e.event_type=case when p_branch_side='source'
        then 'transfer.reconciliation_destination_approved' else 'transfer.reconciliation_source_approved' end) then
    raise exception using errcode='42501',message='inventory_transfer_dual_reviewers_must_be_distinct';
  end if;

  insert into public.inventory_control_events(
    salon_id,branch_id,actor_id,event_type,entity_type,entity_id,correlation_id,reason,metadata
  ) values(p_salon_id,v_branch,v_actor,
    case when p_decision='approve' then 'transfer.reconciliation_'||p_branch_side||'_approved'
         else 'transfer.reconciliation_'||p_branch_side||'_rejected' end,
    'movement_header',p_movement_id::text,p_movement_id,
    coalesce(nullif(btrim(p_reason),''),'Transfer reconciliation '||p_branch_side||' '||p_decision),
    jsonb_build_object('submission_event_id',v_submission.id,'decision',p_decision));

  if p_decision='reject' then
    update public.inventory_movement_headers set lifecycle_state='reconciling'
    where salon_id=p_salon_id and id=p_movement_id;
    return jsonb_build_object('movement_id',p_movement_id,'state','reconciliation_rejected',
      'rejected_by_branch',p_branch_side);
  end if;

  select exists(select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text and e.event_type='transfer.reconciliation_source_approved')
    into v_source_approved;
  select exists(select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text and e.event_type='transfer.reconciliation_destination_approved')
    into v_destination_approved;

  if v_source_approved and v_destination_approved then
    v_transit_location:=(v_submission.metadata->>'transit_location_id')::uuid;
    v_transit_custody:=(v_submission.metadata->>'transit_custody_account_id')::uuid;
    for v_item in select x.value from jsonb_array_elements(v_submission.metadata->'lines') x(value) loop
      v_line_number:=(v_item->>'line_number')::integer;
      v_writeoff:=(v_item->>'shortage_writeoff_quantity')::numeric;
      select * into v_dispatch from public.inventory_movement_lines ml
      where ml.salon_id=p_salon_id and ml.header_id=p_movement_id
        and ml.line_number=v_line_number and ml.line_action='transfer_out';
      if not found then raise exception using errcode='23503',message='inventory_transfer_dispatch_line_missing'; end if;

      update public.inventory_stock_balances b
      set quantity_on_hand=b.quantity_on_hand-v_writeoff,updated_at=clock_timestamp()
      where b.salon_id=p_salon_id and b.branch_id=v_header.source_branch_id
        and b.location_id=v_transit_location and b.custody_account_id=v_transit_custody
        and b.variant_id=v_dispatch.variant_id and b.batch_id is not distinct from v_dispatch.batch_id
        and b.stock_condition='in_transit' and b.quantity_on_hand>=v_writeoff;
      get diagnostics v_rows=row_count;
      if v_rows<>1 then raise exception using errcode='23514',message='inventory_transfer_transit_writeoff_stock_insufficient'; end if;

      v_seq:=v_seq+1;
      insert into public.inventory_movement_lines(
        salon_id,header_id,line_number,variant_id,batch_id,
        source_branch_id,source_location_id,source_custody_account_id,
        quantity,quantity_base,unit_cost_minor,line_action,source_reference,created_by
      ) values(p_salon_id,p_movement_id,100000000+v_seq,v_dispatch.variant_id,v_dispatch.batch_id,
        v_header.source_branch_id,v_transit_location,v_transit_custody,
        v_writeoff,v_writeoff,v_dispatch.unit_cost_minor,'writeoff',
        'transfer-reconciliation:'||p_movement_id::text||':line:'||v_line_number::text,v_actor);

      insert into public.inventory_quality_events(
        salon_id,branch_id,variant_id,batch_id,location_id,event_type,outcome,quantity,reason,actor_id,metadata
      ) values(p_salon_id,v_header.source_branch_id,v_dispatch.variant_id,v_dispatch.batch_id,
        v_transit_location,'inspection','fail',v_writeoff,
        btrim(v_item->>'reason'),v_actor,
        jsonb_build_object('transfer_id',p_movement_id,'line_number',v_line_number,'disposition','approved_shortage_writeoff'));
    end loop;

    insert into public.inventory_control_events(
      salon_id,branch_id,actor_id,event_type,entity_type,entity_id,correlation_id,reason,metadata
    ) values(p_salon_id,v_header.source_branch_id,v_actor,'transfer.reconciliation_posted',
      'movement_header',p_movement_id::text,p_movement_id,
      'Shortage quantities written off after dual-branch approval',
      jsonb_build_object('source_approval',true,'destination_approval',true,
        'submission_event_id',v_submission.id,'lines',v_submission.metadata->'lines'));

    update public.inventory_movement_headers
    set lifecycle_state='completed',completed_by=v_actor,completed_at=clock_timestamp()
    where salon_id=p_salon_id and id=p_movement_id;
  end if;

  return jsonb_build_object('movement_id',p_movement_id,
    'state',case when v_source_approved and v_destination_approved then 'completed' else 'awaiting_other_branch' end,
    'source_approved',v_source_approved,'destination_approved',v_destination_approved);
end
$fn$;

create or replace function public.inventory_submit_transfer_reconciliation_v1(
  p_salon_id uuid,p_movement_id uuid,p_lines jsonb,p_reason text,p_idempotency_key text
) returns jsonb language sql security invoker set search_path=''
as $fn$ select private.inventory_submit_transfer_reconciliation_v1(p_salon_id,p_movement_id,p_lines,p_reason,p_idempotency_key); $fn$;

create or replace function public.inventory_approve_transfer_reconciliation_v1(
  p_salon_id uuid,p_movement_id uuid,p_branch_side text,p_decision text,p_reason text default null
) returns jsonb language sql security invoker set search_path=''
as $fn$ select private.inventory_approve_transfer_reconciliation_v1(p_salon_id,p_movement_id,p_branch_side,p_decision,p_reason); $fn$;

revoke all on function private.inventory_submit_transfer_reconciliation_v1(uuid,uuid,jsonb,text,text)
  from public,anon,authenticated,service_role;
grant execute on function private.inventory_submit_transfer_reconciliation_v1(uuid,uuid,jsonb,text,text) to authenticated;
revoke all on function private.inventory_approve_transfer_reconciliation_v1(uuid,uuid,text,text,text)
  from public,anon,authenticated,service_role;
grant execute on function private.inventory_approve_transfer_reconciliation_v1(uuid,uuid,text,text,text) to authenticated;
revoke all on function public.inventory_submit_transfer_reconciliation_v1(uuid,uuid,jsonb,text,text)
  from public,anon,service_role;
grant execute on function public.inventory_submit_transfer_reconciliation_v1(uuid,uuid,jsonb,text,text) to authenticated;
revoke all on function public.inventory_approve_transfer_reconciliation_v1(uuid,uuid,text,text,text)
  from public,anon,service_role;
grant execute on function public.inventory_approve_transfer_reconciliation_v1(uuid,uuid,text,text,text) to authenticated;

commit;

       or length(btrim(coalesce(v_item->>'reason',''))) not between 3 and 1000 then
      raise exception using errcode='22023',message='inventory_transfer_reconciliation_line_invalid';
    end if;
    v_line_number:=(v_item->>'line_number')::integer;
    v_writeoff:=(v_item->>'shortage_writeoff_quantity')::numeric;
    select ml.quantity_base into v_dispatched
    from public.inventory_movement_lines ml
    where ml.salon_id=p_salon_id and ml.header_id=p_movement_id
      and ml.line_number=v_line_number and ml.line_action='transfer_out';
    if not found then raise exception using errcode='23503',message='inventory_transfer_dispatch_line_missing'; end if;
    select coalesce(sum(
      coalesce(nullif(x.value->>'accepted_quantity','')::numeric,0)
      +coalesce(nullif(x.value->>'damaged_quantity','')::numeric,0)
      +coalesce(nullif(x.value->>'expired_quantity','')::numeric,0)
      +coalesce(nullif(x.value->>'recalled_quantity','')::numeric,0)
    ),0) into v_received
    from public.inventory_control_events e
    cross join lateral jsonb_array_elements(e.metadata->'lines') x(value)
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text and e.event_type='transfer.receipt_recorded'
      and x.value->>'line_number'=v_line_number::text;
    if v_writeoff<>v_dispatched-v_received then
      raise exception using errcode='23514',message='inventory_transfer_writeoff_must_match_full_shortage';
    end if;
    if v_writeoff=0 then
      raise exception using errcode='22023',message='inventory_transfer_writeoff_must_be_positive';
    end if;
    if exists(select 1 from public.inventory_control_events e
      cross join lateral jsonb_array_elements(e.metadata->'lines') x(value)
      where e.salon_id=p_salon_id and e.entity_type='movement_header'
        and e.entity_id=p_movement_id::text and e.event_type='transfer.reconciliation_submitted'
        and x.value->>'line_number'=v_line_number::text) then
      raise exception using errcode='55000',message='inventory_transfer_line_already_reconciled';
    end if;
  end loop;
  if exists(select 1 from jsonb_array_elements(p_lines) x(value)
    group by x.value->>'line_number' having count(*)>1) then
    raise exception using errcode='22023',message='inventory_transfer_duplicate_reconciliation_line';
  end if;
  if (select count(*) from public.inventory_movement_lines ml
      where ml.salon_id=p_salon_id and ml.header_id=p_movement_id and ml.line_action='transfer_out'
        and ml.quantity_base > coalesce((
          select sum(coalesce(nullif(rx.value->>'accepted_quantity','')::numeric,0)
            +coalesce(nullif(rx.value->>'damaged_quantity','')::numeric,0)
            +coalesce(nullif(rx.value->>'expired_quantity','')::numeric,0)
            +coalesce(nullif(rx.value->>'recalled_quantity','')::numeric,0))
          from public.inventory_control_events re
          cross join lateral jsonb_array_elements(re.metadata->'lines') rx(value)
          where re.salon_id=p_salon_id and re.entity_type='movement_header'
            and re.entity_id=p_movement_id::text and re.event_type='transfer.receipt_recorded'
            and rx.value->>'line_number'=ml.line_number::text
        ),0)) <> jsonb_array_length(p_lines) then
    raise exception using errcode='23514',message='inventory_transfer_all_shortages_must_be_reconciled';
  end if;

  insert into public.inventory_control_events(
    salon_id,branch_id,actor_id,event_type,entity_type,entity_id,correlation_id,reason,metadata
  ) values(p_salon_id,v_header.source_branch_id,v_actor,'transfer.reconciliation_submitted',
    'movement_header',p_movement_id::text,p_movement_id,btrim(p_reason),
    jsonb_build_object('lines',p_lines,'transit_location_id',v_transit_location,
      'transit_custody_account_id',v_transit_custody,'source_branch_id',v_header.source_branch_id,
      'destination_branch_id',v_header.destination_branch_id))
  returning id into v_event_id;

  v_result:=jsonb_build_object('movement_id',p_movement_id,'state','awaiting_dual_reconciliation_approval',
    'submission_event_id',v_event_id,'line_count',v_count);
  update public.inventory_idempotency set state='completed',result=v_result,completed_at=clock_timestamp()
  where id=v_existing.id;
  return v_result;
end
$fn$;

create or replace function private.inventory_approve_transfer_reconciliation_v1(
  p_salon_id uuid,p_movement_id uuid,p_branch_side text,p_decision text,p_reason text default null
) returns jsonb
language plpgsql security definer set search_path = ''
as $fn$
declare
  v_actor uuid := (select auth.uid());
  v_header public.inventory_movement_headers%rowtype;
  v_submission public.inventory_control_events%rowtype;
  v_branch uuid;
  v_source_approved boolean;
  v_destination_approved boolean;
  v_forbidden_actor boolean;
  v_item jsonb;
  v_line_number integer;
  v_writeoff numeric(18,6);
  v_dispatch public.inventory_movement_lines%rowtype;
  v_transit_location uuid;
  v_transit_custody uuid;
  v_rows integer;
  v_seq integer:=0;
begin
  if v_actor is null or p_salon_id is null or p_movement_id is null
     or p_branch_side is null or p_branch_side not in ('source','destination')
     or p_decision is null or p_decision not in ('approve','reject')
     or (p_decision='reject' and length(btrim(coalesce(p_reason,'')))<3)
     or (p_reason is not null and length(p_reason)>1000) then
    raise exception using errcode='22023',message='inventory_transfer_reconciliation_review_invalid';
  end if;

  select * into v_header from public.inventory_movement_headers h
  where h.salon_id=p_salon_id and h.id=p_movement_id and h.movement_type='transfer'
  for update;
  if not found or v_header.lifecycle_state not in ('partially_received','reconciling') then
    raise exception using errcode='55000',message='inventory_transfer_not_reconcilable';
  end if;
  v_branch:=case when p_branch_side='source' then v_header.source_branch_id else v_header.destination_branch_id end;
  if not private.has_inventory_capability_v1(p_salon_id,v_branch,'approve_transfer') then
    raise exception using errcode='42501',message='inventory_transfer_reconciliation_forbidden';
  end if;

  select * into v_submission from public.inventory_control_events e
  where e.salon_id=p_salon_id and e.entity_type='movement_header'
    and e.entity_id=p_movement_id::text and e.event_type='transfer.reconciliation_submitted'
  order by e.occurred_at desc limit 1;
  if not found then raise exception using errcode='55000',message='inventory_transfer_reconciliation_not_submitted'; end if;

  select exists(select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text and e.actor_id=v_actor
      and e.event_type in ('transfer.requested','transfer.dispatched','transfer.receipt_recorded',
        'transfer.reconciliation_submitted')) into v_forbidden_actor;
  if v_forbidden_actor then
    raise exception using errcode='42501',message='inventory_transfer_operational_actor_cannot_reconcile';
  end if;

  if exists(select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text
      and e.event_type in ('transfer.reconciliation_source_rejected','transfer.reconciliation_destination_rejected')) then
    raise exception using errcode='55000',message='inventory_transfer_reconciliation_previously_rejected';
  end if;
  if exists(select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text
      and e.event_type=case when p_branch_side='source'
        then 'transfer.reconciliation_source_approved' else 'transfer.reconciliation_destination_approved' end) then
    raise exception using errcode='55000',message='inventory_transfer_reconciliation_side_already_reviewed';
  end if;

  if exists(select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text and e.actor_id=v_actor
      and e.event_type=case when p_branch_side='source'
        then 'transfer.reconciliation_destination_approved' else 'transfer.reconciliation_source_approved' end) then
    raise exception using errcode='42501',message='inventory_transfer_dual_reviewers_must_be_distinct';
  end if;

  insert into public.inventory_control_events(
    salon_id,branch_id,actor_id,event_type,entity_type,entity_id,correlation_id,reason,metadata
  ) values(p_salon_id,v_branch,v_actor,
    case when p_decision='approve' then 'transfer.reconciliation_'||p_branch_side||'_approved'
         else 'transfer.reconciliation_'||p_branch_side||'_rejected' end,
    'movement_header',p_movement_id::text,p_movement_id,
    coalesce(nullif(btrim(p_reason),''),'Transfer reconciliation '||p_branch_side||' '||p_decision),
    jsonb_build_object('submission_event_id',v_submission.id,'decision',p_decision));

  if p_decision='reject' then
    update public.inventory_movement_headers set lifecycle_state='reconciling'
    where salon_id=p_salon_id and id=p_movement_id;
    return jsonb_build_object('movement_id',p_movement_id,'state','reconciliation_rejected',
      'rejected_by_branch',p_branch_side);
  end if;

  select exists(select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text and e.event_type='transfer.reconciliation_source_approved')
    into v_source_approved;
  select exists(select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text and e.event_type='transfer.reconciliation_destination_approved')
    into v_destination_approved;

  if v_source_approved and v_destination_approved then
    v_transit_location:=(v_submission.metadata->>'transit_location_id')::uuid;
    v_transit_custody:=(v_submission.metadata->>'transit_custody_account_id')::uuid;
    for v_item in select x.value from jsonb_array_elements(v_submission.metadata->'lines') x(value) loop
      v_line_number:=(v_item->>'line_number')::integer;
      v_writeoff:=(v_item->>'shortage_writeoff_quantity')::numeric;
      select * into v_dispatch from public.inventory_movement_lines ml
      where ml.salon_id=p_salon_id and ml.header_id=p_movement_id
        and ml.line_number=v_line_number and ml.line_action='transfer_out';
      if not found then raise exception using errcode='23503',message='inventory_transfer_dispatch_line_missing'; end if;

      update public.inventory_stock_balances b
      set quantity_on_hand=b.quantity_on_hand-v_writeoff,updated_at=clock_timestamp()
      where b.salon_id=p_salon_id and b.branch_id=v_header.source_branch_id
        and b.location_id=v_transit_location and b.custody_account_id=v_transit_custody
        and b.variant_id=v_dispatch.variant_id and b.batch_id is not distinct from v_dispatch.batch_id
        and b.stock_condition='in_transit' and b.quantity_on_hand>=v_writeoff;
      get diagnostics v_rows=row_count;
      if v_rows<>1 then raise exception using errcode='23514',message='inventory_transfer_transit_writeoff_stock_insufficient'; end if;

      v_seq:=v_seq+1;
      insert into public.inventory_movement_lines(
        salon_id,header_id,line_number,variant_id,batch_id,
        source_branch_id,source_location_id,source_custody_account_id,
        quantity,quantity_base,unit_cost_minor,line_action,source_reference,created_by
      ) values(p_salon_id,p_movement_id,100000000+v_seq,v_dispatch.variant_id,v_dispatch.batch_id,
        v_header.source_branch_id,v_transit_location,v_transit_custody,
        v_writeoff,v_writeoff,v_dispatch.unit_cost_minor,'writeoff',
        'transfer-reconciliation:'||p_movement_id::text||':line:'||v_line_number::text,v_actor);

      insert into public.inventory_quality_events(
        salon_id,branch_id,variant_id,batch_id,location_id,event_type,outcome,quantity,reason,actor_id,metadata
      ) values(p_salon_id,v_header.source_branch_id,v_dispatch.variant_id,v_dispatch.batch_id,
        v_transit_location,'inspection','fail',v_writeoff,
        btrim(v_item->>'reason'),v_actor,
        jsonb_build_object('transfer_id',p_movement_id,'line_number',v_line_number,'disposition','approved_shortage_writeoff'));
    end loop;

    insert into public.inventory_control_events(
      salon_id,branch_id,actor_id,event_type,entity_type,entity_id,correlation_id,reason,metadata
    ) values(p_salon_id,v_header.source_branch_id,v_actor,'transfer.reconciliation_posted',
      'movement_header',p_movement_id::text,p_movement_id,
      'Shortage quantities written off after dual-branch approval',
      jsonb_build_object('source_approval',true,'destination_approval',true,
        'submission_event_id',v_submission.id,'lines',v_submission.metadata->'lines'));

    update public.inventory_movement_headers
    set lifecycle_state='completed',completed_by=v_actor,completed_at=clock_timestamp()
    where salon_id=p_salon_id and id=p_movement_id;
  end if;

  return jsonb_build_object('movement_id',p_movement_id,
    'state',case when v_source_approved and v_destination_approved then 'completed' else 'awaiting_other_branch' end,
    'source_approved',v_source_approved,'destination_approved',v_destination_approved);
end
$fn$;

create or replace function public.inventory_submit_transfer_reconciliation_v1(
  p_salon_id uuid,p_movement_id uuid,p_lines jsonb,p_reason text,p_idempotency_key text
) returns jsonb language sql security invoker set search_path=''
as $fn$ select private.inventory_submit_transfer_reconciliation_v1(p_salon_id,p_movement_id,p_lines,p_reason,p_idempotency_key); $fn$;

create or replace function public.inventory_approve_transfer_reconciliation_v1(
  p_salon_id uuid,p_movement_id uuid,p_branch_side text,p_decision text,p_reason text default null
) returns jsonb language sql security invoker set search_path=''
as $fn$ select private.inventory_approve_transfer_reconciliation_v1(p_salon_id,p_movement_id,p_branch_side,p_decision,p_reason); $fn$;

revoke all on function private.inventory_submit_transfer_reconciliation_v1(uuid,uuid,jsonb,text,text)
  from public,anon,authenticated,service_role;
grant execute on function private.inventory_submit_transfer_reconciliation_v1(uuid,uuid,jsonb,text,text) to authenticated;
revoke all on function private.inventory_approve_transfer_reconciliation_v1(uuid,uuid,text,text,text)
  from public,anon,authenticated,service_role;
grant execute on function private.inventory_approve_transfer_reconciliation_v1(uuid,uuid,text,text,text) to authenticated;
revoke all on function public.inventory_submit_transfer_reconciliation_v1(uuid,uuid,jsonb,text,text)
  from public,anon,service_role;
grant execute on function public.inventory_submit_transfer_reconciliation_v1(uuid,uuid,jsonb,text,text) to authenticated;
revoke all on function public.inventory_approve_transfer_reconciliation_v1(uuid,uuid,text,text,text)
  from public,anon,service_role;
grant execute on function public.inventory_approve_transfer_reconciliation_v1(uuid,uuid,text,text,text) to authenticated;

commit;

       or length(btrim(coalesce(v_item->>'reason',''))) not between 3 and 1000 then
      raise exception using errcode='22023',message='inventory_transfer_reconciliation_line_invalid';
    end if;
    v_line_number:=(v_item->>'line_number')::integer;
    v_writeoff:=(v_item->>'shortage_writeoff_quantity')::numeric;
    select ml.quantity_base into v_dispatched
    from public.inventory_movement_lines ml
    where ml.salon_id=p_salon_id and ml.header_id=p_movement_id
      and ml.line_number=v_line_number and ml.line_action='transfer_out';
    if not found then raise exception using errcode='23503',message='inventory_transfer_dispatch_line_missing'; end if;
    select coalesce(sum(
      coalesce(nullif(x.value->>'accepted_quantity','')::numeric,0)
      +coalesce(nullif(x.value->>'damaged_quantity','')::numeric,0)
      +coalesce(nullif(x.value->>'expired_quantity','')::numeric,0)
      +coalesce(nullif(x.value->>'recalled_quantity','')::numeric,0)
    ),0) into v_received
    from public.inventory_control_events e
    cross join lateral jsonb_array_elements(e.metadata->'lines') x(value)
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text and e.event_type='transfer.receipt_recorded'
      and x.value->>'line_number'=v_line_number::text;
    if v_writeoff<>v_dispatched-v_received then
      raise exception using errcode='23514',message='inventory_transfer_writeoff_must_match_full_shortage';
    end if;
    if v_writeoff=0 then
      raise exception using errcode='22023',message='inventory_transfer_writeoff_must_be_positive';
    end if;
    if exists(select 1 from public.inventory_control_events e
      cross join lateral jsonb_array_elements(e.metadata->'lines') x(value)
      where e.salon_id=p_salon_id and e.entity_type='movement_header'
        and e.entity_id=p_movement_id::text and e.event_type='transfer.reconciliation_submitted'
        and x.value->>'line_number'=v_line_number::text) then
      raise exception using errcode='55000',message='inventory_transfer_line_already_reconciled';
    end if;
  end loop;
  if exists(select 1 from jsonb_array_elements(p_lines) x(value)
    group by x.value->>'line_number' having count(*)>1) then
    raise exception using errcode='22023',message='inventory_transfer_duplicate_reconciliation_line';
  end if;
  if (select count(*) from public.inventory_movement_lines ml
      where ml.salon_id=p_salon_id and ml.header_id=p_movement_id and ml.line_action='transfer_out'
        and ml.quantity_base > coalesce((
          select sum(coalesce(nullif(rx.value->>'accepted_quantity','')::numeric,0)
            +coalesce(nullif(rx.value->>'damaged_quantity','')::numeric,0)
            +coalesce(nullif(rx.value->>'expired_quantity','')::numeric,0)
            +coalesce(nullif(rx.value->>'recalled_quantity','')::numeric,0))
          from public.inventory_control_events re
          cross join lateral jsonb_array_elements(re.metadata->'lines') rx(value)
          where re.salon_id=p_salon_id and re.entity_type='movement_header'
            and re.entity_id=p_movement_id::text and re.event_type='transfer.receipt_recorded'
            and rx.value->>'line_number'=ml.line_number::text
        ),0)) <> jsonb_array_length(p_lines) then
    raise exception using errcode='23514',message='inventory_transfer_all_shortages_must_be_reconciled';
  end if;

  insert into public.inventory_control_events(
    salon_id,branch_id,actor_id,event_type,entity_type,entity_id,correlation_id,reason,metadata
  ) values(p_salon_id,v_header.source_branch_id,v_actor,'transfer.reconciliation_submitted',
    'movement_header',p_movement_id::text,p_movement_id,btrim(p_reason),
    jsonb_build_object('lines',p_lines,'transit_location_id',v_transit_location,
      'transit_custody_account_id',v_transit_custody,'source_branch_id',v_header.source_branch_id,
      'destination_branch_id',v_header.destination_branch_id))
  returning id into v_event_id;

  v_result:=jsonb_build_object('movement_id',p_movement_id,'state','awaiting_dual_reconciliation_approval',
    'submission_event_id',v_event_id,'line_count',v_count);
  update public.inventory_idempotency set state='completed',result=v_result,completed_at=clock_timestamp()
  where id=v_existing.id;
  return v_result;
end
$fn$;

create or replace function private.inventory_approve_transfer_reconciliation_v1(
  p_salon_id uuid,p_movement_id uuid,p_branch_side text,p_decision text,p_reason text default null
) returns jsonb
language plpgsql security definer set search_path = ''
as $fn$
declare
  v_actor uuid := (select auth.uid());
  v_header public.inventory_movement_headers%rowtype;
  v_submission public.inventory_control_events%rowtype;
  v_branch uuid;
  v_source_approved boolean;
  v_destination_approved boolean;
  v_forbidden_actor boolean;
  v_item jsonb;
  v_line_number integer;
  v_writeoff numeric(18,6);
  v_dispatch public.inventory_movement_lines%rowtype;
  v_transit_location uuid;
  v_transit_custody uuid;
  v_rows integer;
  v_seq integer:=0;
begin
  if v_actor is null or p_salon_id is null or p_movement_id is null
     or p_branch_side is null or p_branch_side not in ('source','destination')
     or p_decision is null or p_decision not in ('approve','reject')
     or (p_decision='reject' and length(btrim(coalesce(p_reason,'')))<3)
     or (p_reason is not null and length(p_reason)>1000) then
    raise exception using errcode='22023',message='inventory_transfer_reconciliation_review_invalid';
  end if;

  select * into v_header from public.inventory_movement_headers h
  where h.salon_id=p_salon_id and h.id=p_movement_id and h.movement_type='transfer'
  for update;
  if not found or v_header.lifecycle_state not in ('partially_received','reconciling') then
    raise exception using errcode='55000',message='inventory_transfer_not_reconcilable';
  end if;
  v_branch:=case when p_branch_side='source' then v_header.source_branch_id else v_header.destination_branch_id end;
  if not private.has_inventory_capability_v1(p_salon_id,v_branch,'approve_transfer') then
    raise exception using errcode='42501',message='inventory_transfer_reconciliation_forbidden';
  end if;

  select * into v_submission from public.inventory_control_events e
  where e.salon_id=p_salon_id and e.entity_type='movement_header'
    and e.entity_id=p_movement_id::text and e.event_type='transfer.reconciliation_submitted'
  order by e.occurred_at desc limit 1;
  if not found then raise exception using errcode='55000',message='inventory_transfer_reconciliation_not_submitted'; end if;

  select exists(select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text and e.actor_id=v_actor
      and e.event_type in ('transfer.requested','transfer.dispatched','transfer.receipt_recorded',
        'transfer.reconciliation_submitted')) into v_forbidden_actor;
  if v_forbidden_actor then
    raise exception using errcode='42501',message='inventory_transfer_operational_actor_cannot_reconcile';
  end if;

  if exists(select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text
      and e.event_type in ('transfer.reconciliation_source_rejected','transfer.reconciliation_destination_rejected')) then
    raise exception using errcode='55000',message='inventory_transfer_reconciliation_previously_rejected';
  end if;
  if exists(select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text
      and e.event_type=case when p_branch_side='source'
        then 'transfer.reconciliation_source_approved' else 'transfer.reconciliation_destination_approved' end) then
    raise exception using errcode='55000',message='inventory_transfer_reconciliation_side_already_reviewed';
  end if;

  if exists(select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text and e.actor_id=v_actor
      and e.event_type=case when p_branch_side='source'
        then 'transfer.reconciliation_destination_approved' else 'transfer.reconciliation_source_approved' end) then
    raise exception using errcode='42501',message='inventory_transfer_dual_reviewers_must_be_distinct';
  end if;

  insert into public.inventory_control_events(
    salon_id,branch_id,actor_id,event_type,entity_type,entity_id,correlation_id,reason,metadata
  ) values(p_salon_id,v_branch,v_actor,
    case when p_decision='approve' then 'transfer.reconciliation_'||p_branch_side||'_approved'
         else 'transfer.reconciliation_'||p_branch_side||'_rejected' end,
    'movement_header',p_movement_id::text,p_movement_id,
    coalesce(nullif(btrim(p_reason),''),'Transfer reconciliation '||p_branch_side||' '||p_decision),
    jsonb_build_object('submission_event_id',v_submission.id,'decision',p_decision));

  if p_decision='reject' then
    update public.inventory_movement_headers set lifecycle_state='reconciling'
    where salon_id=p_salon_id and id=p_movement_id;
    return jsonb_build_object('movement_id',p_movement_id,'state','reconciliation_rejected',
      'rejected_by_branch',p_branch_side);
  end if;

  select exists(select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text and e.event_type='transfer.reconciliation_source_approved')
    into v_source_approved;
  select exists(select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text and e.event_type='transfer.reconciliation_destination_approved')
    into v_destination_approved;

  if v_source_approved and v_destination_approved then
    v_transit_location:=(v_submission.metadata->>'transit_location_id')::uuid;
    v_transit_custody:=(v_submission.metadata->>'transit_custody_account_id')::uuid;
    for v_item in select x.value from jsonb_array_elements(v_submission.metadata->'lines') x(value) loop
      v_line_number:=(v_item->>'line_number')::integer;
      v_writeoff:=(v_item->>'shortage_writeoff_quantity')::numeric;
      select * into v_dispatch from public.inventory_movement_lines ml
      where ml.salon_id=p_salon_id and ml.header_id=p_movement_id
        and ml.line_number=v_line_number and ml.line_action='transfer_out';
      if not found then raise exception using errcode='23503',message='inventory_transfer_dispatch_line_missing'; end if;

      update public.inventory_stock_balances b
      set quantity_on_hand=b.quantity_on_hand-v_writeoff,updated_at=clock_timestamp()
      where b.salon_id=p_salon_id and b.branch_id=v_header.source_branch_id
        and b.location_id=v_transit_location and b.custody_account_id=v_transit_custody
        and b.variant_id=v_dispatch.variant_id and b.batch_id is not distinct from v_dispatch.batch_id
        and b.stock_condition='in_transit' and b.quantity_on_hand>=v_writeoff;
      get diagnostics v_rows=row_count;
      if v_rows<>1 then raise exception using errcode='23514',message='inventory_transfer_transit_writeoff_stock_insufficient'; end if;

      v_seq:=v_seq+1;
      insert into public.inventory_movement_lines(
        salon_id,header_id,line_number,variant_id,batch_id,
        source_branch_id,source_location_id,source_custody_account_id,
        quantity,quantity_base,unit_cost_minor,line_action,source_reference,created_by
      ) values(p_salon_id,p_movement_id,100000000+v_seq,v_dispatch.variant_id,v_dispatch.batch_id,
        v_header.source_branch_id,v_transit_location,v_transit_custody,
        v_writeoff,v_writeoff,v_dispatch.unit_cost_minor,'writeoff',
        'transfer-reconciliation:'||p_movement_id::text||':line:'||v_line_number::text,v_actor);

      insert into public.inventory_quality_events(
        salon_id,branch_id,variant_id,batch_id,location_id,event_type,outcome,quantity,reason,actor_id,metadata
      ) values(p_salon_id,v_header.source_branch_id,v_dispatch.variant_id,v_dispatch.batch_id,
        v_transit_location,'inspection','fail',v_writeoff,
        btrim(v_item->>'reason'),v_actor,
        jsonb_build_object('transfer_id',p_movement_id,'line_number',v_line_number,'disposition','approved_shortage_writeoff'));
    end loop;

    insert into public.inventory_control_events(
      salon_id,branch_id,actor_id,event_type,entity_type,entity_id,correlation_id,reason,metadata
    ) values(p_salon_id,v_header.source_branch_id,v_actor,'transfer.reconciliation_posted',
      'movement_header',p_movement_id::text,p_movement_id,
      'Shortage quantities written off after dual-branch approval',
      jsonb_build_object('source_approval',true,'destination_approval',true,
        'submission_event_id',v_submission.id,'lines',v_submission.metadata->'lines'));

    update public.inventory_movement_headers
    set lifecycle_state='completed',completed_by=v_actor,completed_at=clock_timestamp()
    where salon_id=p_salon_id and id=p_movement_id;
  end if;

  return jsonb_build_object('movement_id',p_movement_id,
    'state',case when v_source_approved and v_destination_approved then 'completed' else 'awaiting_other_branch' end,
    'source_approved',v_source_approved,'destination_approved',v_destination_approved);
end
$fn$;

create or replace function public.inventory_submit_transfer_reconciliation_v1(
  p_salon_id uuid,p_movement_id uuid,p_lines jsonb,p_reason text,p_idempotency_key text
) returns jsonb language sql security invoker set search_path=''
as $fn$ select private.inventory_submit_transfer_reconciliation_v1(p_salon_id,p_movement_id,p_lines,p_reason,p_idempotency_key); $fn$;

create or replace function public.inventory_approve_transfer_reconciliation_v1(
  p_salon_id uuid,p_movement_id uuid,p_branch_side text,p_decision text,p_reason text default null
) returns jsonb language sql security invoker set search_path=''
as $fn$ select private.inventory_approve_transfer_reconciliation_v1(p_salon_id,p_movement_id,p_branch_side,p_decision,p_reason); $fn$;

revoke all on function private.inventory_submit_transfer_reconciliation_v1(uuid,uuid,jsonb,text,text)
  from public,anon,authenticated,service_role;
grant execute on function private.inventory_submit_transfer_reconciliation_v1(uuid,uuid,jsonb,text,text) to authenticated;
revoke all on function private.inventory_approve_transfer_reconciliation_v1(uuid,uuid,text,text,text)
  from public,anon,authenticated,service_role;
grant execute on function private.inventory_approve_transfer_reconciliation_v1(uuid,uuid,text,text,text) to authenticated;
revoke all on function public.inventory_submit_transfer_reconciliation_v1(uuid,uuid,jsonb,text,text)
  from public,anon,service_role;
grant execute on function public.inventory_submit_transfer_reconciliation_v1(uuid,uuid,jsonb,text,text) to authenticated;
revoke all on function public.inventory_approve_transfer_reconciliation_v1(uuid,uuid,text,text,text)
  from public,anon,service_role;
grant execute on function public.inventory_approve_transfer_reconciliation_v1(uuid,uuid,text,text,text) to authenticated;

commit;

       or length(btrim(coalesce(v_item->>'reason',''))) not between 3 and 1000 then
      raise exception using errcode='22023',message='inventory_transfer_reconciliation_line_invalid';
    end if;
    v_line_number:=(v_item->>'line_number')::integer;
    v_writeoff:=(v_item->>'shortage_writeoff_quantity')::numeric;
    select ml.quantity_base into v_dispatched
    from public.inventory_movement_lines ml
    where ml.salon_id=p_salon_id and ml.header_id=p_movement_id
      and ml.line_number=v_line_number and ml.line_action='transfer_out';
    if not found then raise exception using errcode='23503',message='inventory_transfer_dispatch_line_missing'; end if;
    select coalesce(sum(
      coalesce(nullif(x.value->>'accepted_quantity','')::numeric,0)
      +coalesce(nullif(x.value->>'damaged_quantity','')::numeric,0)
      +coalesce(nullif(x.value->>'expired_quantity','')::numeric,0)
      +coalesce(nullif(x.value->>'recalled_quantity','')::numeric,0)
    ),0) into v_received
    from public.inventory_control_events e
    cross join lateral jsonb_array_elements(e.metadata->'lines') x(value)
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text and e.event_type='transfer.receipt_recorded'
      and x.value->>'line_number'=v_line_number::text;
    if v_writeoff<>v_dispatched-v_received then
      raise exception using errcode='23514',message='inventory_transfer_writeoff_must_match_full_shortage';
    end if;
    if v_writeoff=0 then
      raise exception using errcode='22023',message='inventory_transfer_writeoff_must_be_positive';
    end if;
    if exists(select 1 from public.inventory_control_events e
      cross join lateral jsonb_array_elements(e.metadata->'lines') x(value)
      where e.salon_id=p_salon_id and e.entity_type='movement_header'
        and e.entity_id=p_movement_id::text and e.event_type='transfer.reconciliation_submitted'
        and x.value->>'line_number'=v_line_number::text) then
      raise exception using errcode='55000',message='inventory_transfer_line_already_reconciled';
    end if;
  end loop;
  if exists(select 1 from jsonb_array_elements(p_lines) x(value)
    group by x.value->>'line_number' having count(*)>1) then
    raise exception using errcode='22023',message='inventory_transfer_duplicate_reconciliation_line';
  end if;
  if (select count(*) from public.inventory_movement_lines ml
      where ml.salon_id=p_salon_id and ml.header_id=p_movement_id and ml.line_action='transfer_out'
        and ml.quantity_base > coalesce((
          select sum(coalesce(nullif(rx.value->>'accepted_quantity','')::numeric,0)
            +coalesce(nullif(rx.value->>'damaged_quantity','')::numeric,0)
            +coalesce(nullif(rx.value->>'expired_quantity','')::numeric,0)
            +coalesce(nullif(rx.value->>'recalled_quantity','')::numeric,0))
          from public.inventory_control_events re
          cross join lateral jsonb_array_elements(re.metadata->'lines') rx(value)
          where re.salon_id=p_salon_id and re.entity_type='movement_header'
            and re.entity_id=p_movement_id::text and re.event_type='transfer.receipt_recorded'
            and rx.value->>'line_number'=ml.line_number::text
        ),0)) <> jsonb_array_length(p_lines) then
    raise exception using errcode='23514',message='inventory_transfer_all_shortages_must_be_reconciled';
  end if;

  insert into public.inventory_control_events(
    salon_id,branch_id,actor_id,event_type,entity_type,entity_id,correlation_id,reason,metadata
  ) values(p_salon_id,v_header.source_branch_id,v_actor,'transfer.reconciliation_submitted',
    'movement_header',p_movement_id::text,p_movement_id,btrim(p_reason),
    jsonb_build_object('lines',p_lines,'transit_location_id',v_transit_location,
      'transit_custody_account_id',v_transit_custody,'source_branch_id',v_header.source_branch_id,
      'destination_branch_id',v_header.destination_branch_id))
  returning id into v_event_id;

  v_result:=jsonb_build_object('movement_id',p_movement_id,'state','awaiting_dual_reconciliation_approval',
    'submission_event_id',v_event_id,'line_count',v_count);
  update public.inventory_idempotency set state='completed',result=v_result,completed_at=clock_timestamp()
  where id=v_existing.id;
  return v_result;
end
$fn$;

create or replace function private.inventory_approve_transfer_reconciliation_v1(
  p_salon_id uuid,p_movement_id uuid,p_branch_side text,p_decision text,p_reason text default null
) returns jsonb
language plpgsql security definer set search_path = ''
as $fn$
declare
  v_actor uuid := (select auth.uid());
  v_header public.inventory_movement_headers%rowtype;
  v_submission public.inventory_control_events%rowtype;
  v_branch uuid;
  v_source_approved boolean;
  v_destination_approved boolean;
  v_forbidden_actor boolean;
  v_item jsonb;
  v_line_number integer;
  v_writeoff numeric(18,6);
  v_dispatch public.inventory_movement_lines%rowtype;
  v_transit_location uuid;
  v_transit_custody uuid;
  v_rows integer;
  v_seq integer:=0;
begin
  if v_actor is null or p_salon_id is null or p_movement_id is null
     or p_branch_side is null or p_branch_side not in ('source','destination')
     or p_decision is null or p_decision not in ('approve','reject')
     or (p_decision='reject' and length(btrim(coalesce(p_reason,'')))<3)
     or (p_reason is not null and length(p_reason)>1000) then
    raise exception using errcode='22023',message='inventory_transfer_reconciliation_review_invalid';
  end if;

  select * into v_header from public.inventory_movement_headers h
  where h.salon_id=p_salon_id and h.id=p_movement_id and h.movement_type='transfer'
  for update;
  if not found or v_header.lifecycle_state not in ('partially_received','reconciling') then
    raise exception using errcode='55000',message='inventory_transfer_not_reconcilable';
  end if;
  v_branch:=case when p_branch_side='source' then v_header.source_branch_id else v_header.destination_branch_id end;
  if not private.has_inventory_capability_v1(p_salon_id,v_branch,'approve_transfer') then
    raise exception using errcode='42501',message='inventory_transfer_reconciliation_forbidden';
  end if;

  select * into v_submission from public.inventory_control_events e
  where e.salon_id=p_salon_id and e.entity_type='movement_header'
    and e.entity_id=p_movement_id::text and e.event_type='transfer.reconciliation_submitted'
  order by e.occurred_at desc limit 1;
  if not found then raise exception using errcode='55000',message='inventory_transfer_reconciliation_not_submitted'; end if;

  select exists(select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text and e.actor_id=v_actor
      and e.event_type in ('transfer.requested','transfer.dispatched','transfer.receipt_recorded',
        'transfer.reconciliation_submitted')) into v_forbidden_actor;
  if v_forbidden_actor then
    raise exception using errcode='42501',message='inventory_transfer_operational_actor_cannot_reconcile';
  end if;

  if exists(select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text
      and e.event_type in ('transfer.reconciliation_source_rejected','transfer.reconciliation_destination_rejected')) then
    raise exception using errcode='55000',message='inventory_transfer_reconciliation_previously_rejected';
  end if;
  if exists(select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text
      and e.event_type=case when p_branch_side='source'
        then 'transfer.reconciliation_source_approved' else 'transfer.reconciliation_destination_approved' end) then
    raise exception using errcode='55000',message='inventory_transfer_reconciliation_side_already_reviewed';
  end if;

  if exists(select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text and e.actor_id=v_actor
      and e.event_type=case when p_branch_side='source'
        then 'transfer.reconciliation_destination_approved' else 'transfer.reconciliation_source_approved' end) then
    raise exception using errcode='42501',message='inventory_transfer_dual_reviewers_must_be_distinct';
  end if;

  insert into public.inventory_control_events(
    salon_id,branch_id,actor_id,event_type,entity_type,entity_id,correlation_id,reason,metadata
  ) values(p_salon_id,v_branch,v_actor,
    case when p_decision='approve' then 'transfer.reconciliation_'||p_branch_side||'_approved'
         else 'transfer.reconciliation_'||p_branch_side||'_rejected' end,
    'movement_header',p_movement_id::text,p_movement_id,
    coalesce(nullif(btrim(p_reason),''),'Transfer reconciliation '||p_branch_side||' '||p_decision),
    jsonb_build_object('submission_event_id',v_submission.id,'decision',p_decision));

  if p_decision='reject' then
    update public.inventory_movement_headers set lifecycle_state='reconciling'
    where salon_id=p_salon_id and id=p_movement_id;
    return jsonb_build_object('movement_id',p_movement_id,'state','reconciliation_rejected',
      'rejected_by_branch',p_branch_side);
  end if;

  select exists(select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text and e.event_type='transfer.reconciliation_source_approved')
    into v_source_approved;
  select exists(select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text and e.event_type='transfer.reconciliation_destination_approved')
    into v_destination_approved;

  if v_source_approved and v_destination_approved then
    v_transit_location:=(v_submission.metadata->>'transit_location_id')::uuid;
    v_transit_custody:=(v_submission.metadata->>'transit_custody_account_id')::uuid;
    for v_item in select x.value from jsonb_array_elements(v_submission.metadata->'lines') x(value) loop
      v_line_number:=(v_item->>'line_number')::integer;
      v_writeoff:=(v_item->>'shortage_writeoff_quantity')::numeric;
      select * into v_dispatch from public.inventory_movement_lines ml
      where ml.salon_id=p_salon_id and ml.header_id=p_movement_id
        and ml.line_number=v_line_number and ml.line_action='transfer_out';
      if not found then raise exception using errcode='23503',message='inventory_transfer_dispatch_line_missing'; end if;

      update public.inventory_stock_balances b
      set quantity_on_hand=b.quantity_on_hand-v_writeoff,updated_at=clock_timestamp()
      where b.salon_id=p_salon_id and b.branch_id=v_header.source_branch_id
        and b.location_id=v_transit_location and b.custody_account_id=v_transit_custody
        and b.variant_id=v_dispatch.variant_id and b.batch_id is not distinct from v_dispatch.batch_id
        and b.stock_condition='in_transit' and b.quantity_on_hand>=v_writeoff;
      get diagnostics v_rows=row_count;
      if v_rows<>1 then raise exception using errcode='23514',message='inventory_transfer_transit_writeoff_stock_insufficient'; end if;

      v_seq:=v_seq+1;
      insert into public.inventory_movement_lines(
        salon_id,header_id,line_number,variant_id,batch_id,
        source_branch_id,source_location_id,source_custody_account_id,
        quantity,quantity_base,unit_cost_minor,line_action,source_reference,created_by
      ) values(p_salon_id,p_movement_id,100000000+v_seq,v_dispatch.variant_id,v_dispatch.batch_id,
        v_header.source_branch_id,v_transit_location,v_transit_custody,
        v_writeoff,v_writeoff,v_dispatch.unit_cost_minor,'writeoff',
        'transfer-reconciliation:'||p_movement_id::text||':line:'||v_line_number::text,v_actor);

      insert into public.inventory_quality_events(
        salon_id,branch_id,variant_id,batch_id,location_id,event_type,outcome,quantity,reason,actor_id,metadata
      ) values(p_salon_id,v_header.source_branch_id,v_dispatch.variant_id,v_dispatch.batch_id,
        v_transit_location,'inspection','fail',v_writeoff,
        btrim(v_item->>'reason'),v_actor,
        jsonb_build_object('transfer_id',p_movement_id,'line_number',v_line_number,'disposition','approved_shortage_writeoff'));
    end loop;

    insert into public.inventory_control_events(
      salon_id,branch_id,actor_id,event_type,entity_type,entity_id,correlation_id,reason,metadata
    ) values(p_salon_id,v_header.source_branch_id,v_actor,'transfer.reconciliation_posted',
      'movement_header',p_movement_id::text,p_movement_id,
      'Shortage quantities written off after dual-branch approval',
      jsonb_build_object('source_approval',true,'destination_approval',true,
        'submission_event_id',v_submission.id,'lines',v_submission.metadata->'lines'));

    update public.inventory_movement_headers
    set lifecycle_state='completed',completed_by=v_actor,completed_at=clock_timestamp()
    where salon_id=p_salon_id and id=p_movement_id;
  end if;

  return jsonb_build_object('movement_id',p_movement_id,
    'state',case when v_source_approved and v_destination_approved then 'completed' else 'awaiting_other_branch' end,
    'source_approved',v_source_approved,'destination_approved',v_destination_approved);
end
$fn$;

create or replace function public.inventory_submit_transfer_reconciliation_v1(
  p_salon_id uuid,p_movement_id uuid,p_lines jsonb,p_reason text,p_idempotency_key text
) returns jsonb language sql security invoker set search_path=''
as $fn$ select private.inventory_submit_transfer_reconciliation_v1(p_salon_id,p_movement_id,p_lines,p_reason,p_idempotency_key); $fn$;

create or replace function public.inventory_approve_transfer_reconciliation_v1(
  p_salon_id uuid,p_movement_id uuid,p_branch_side text,p_decision text,p_reason text default null
) returns jsonb language sql security invoker set search_path=''
as $fn$ select private.inventory_approve_transfer_reconciliation_v1(p_salon_id,p_movement_id,p_branch_side,p_decision,p_reason); $fn$;

revoke all on function private.inventory_submit_transfer_reconciliation_v1(uuid,uuid,jsonb,text,text)
  from public,anon,authenticated,service_role;
grant execute on function private.inventory_submit_transfer_reconciliation_v1(uuid,uuid,jsonb,text,text) to authenticated;
revoke all on function private.inventory_approve_transfer_reconciliation_v1(uuid,uuid,text,text,text)
  from public,anon,authenticated,service_role;
grant execute on function private.inventory_approve_transfer_reconciliation_v1(uuid,uuid,text,text,text) to authenticated;
revoke all on function public.inventory_submit_transfer_reconciliation_v1(uuid,uuid,jsonb,text,text)
  from public,anon,service_role;
grant execute on function public.inventory_submit_transfer_reconciliation_v1(uuid,uuid,jsonb,text,text) to authenticated;
revoke all on function public.inventory_approve_transfer_reconciliation_v1(uuid,uuid,text,text,text)
  from public,anon,service_role;
grant execute on function public.inventory_approve_transfer_reconciliation_v1(uuid,uuid,text,text,text) to authenticated;

commit;

       or length(btrim(coalesce(v_item->>'reason',''))) not between 3 and 1000 then
      raise exception using errcode='22023',message='inventory_transfer_reconciliation_line_invalid';
    end if;
    v_line_number:=(v_item->>'line_number')::integer;
    v_writeoff:=(v_item->>'shortage_writeoff_quantity')::numeric;
    select ml.quantity_base into v_dispatched
    from public.inventory_movement_lines ml
    where ml.salon_id=p_salon_id and ml.header_id=p_movement_id
      and ml.line_number=v_line_number and ml.line_action='transfer_out';
    if not found then raise exception using errcode='23503',message='inventory_transfer_dispatch_line_missing'; end if;
    select coalesce(sum(
      coalesce(nullif(x.value->>'accepted_quantity','')::numeric,0)
      +coalesce(nullif(x.value->>'damaged_quantity','')::numeric,0)
      +coalesce(nullif(x.value->>'expired_quantity','')::numeric,0)
      +coalesce(nullif(x.value->>'recalled_quantity','')::numeric,0)
    ),0) into v_received
    from public.inventory_control_events e
    cross join lateral jsonb_array_elements(e.metadata->'lines') x(value)
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text and e.event_type='transfer.receipt_recorded'
      and x.value->>'line_number'=v_line_number::text;
    if v_writeoff<>v_dispatched-v_received then
      raise exception using errcode='23514',message='inventory_transfer_writeoff_must_match_full_shortage';
    end if;
    if v_writeoff=0 then
      raise exception using errcode='22023',message='inventory_transfer_writeoff_must_be_positive';
    end if;
    if exists(select 1 from public.inventory_control_events e
      cross join lateral jsonb_array_elements(e.metadata->'lines') x(value)
      where e.salon_id=p_salon_id and e.entity_type='movement_header'
        and e.entity_id=p_movement_id::text and e.event_type='transfer.reconciliation_submitted'
        and x.value->>'line_number'=v_line_number::text) then
      raise exception using errcode='55000',message='inventory_transfer_line_already_reconciled';
    end if;
  end loop;
  if exists(select 1 from jsonb_array_elements(p_lines) x(value)
    group by x.value->>'line_number' having count(*)>1) then
    raise exception using errcode='22023',message='inventory_transfer_duplicate_reconciliation_line';
  end if;
  if (select count(*) from public.inventory_movement_lines ml
      where ml.salon_id=p_salon_id and ml.header_id=p_movement_id and ml.line_action='transfer_out'
        and ml.quantity_base > coalesce((
          select sum(coalesce(nullif(rx.value->>'accepted_quantity','')::numeric,0)
            +coalesce(nullif(rx.value->>'damaged_quantity','')::numeric,0)
            +coalesce(nullif(rx.value->>'expired_quantity','')::numeric,0)
            +coalesce(nullif(rx.value->>'recalled_quantity','')::numeric,0))
          from public.inventory_control_events re
          cross join lateral jsonb_array_elements(re.metadata->'lines') rx(value)
          where re.salon_id=p_salon_id and re.entity_type='movement_header'
            and re.entity_id=p_movement_id::text and re.event_type='transfer.receipt_recorded'
            and rx.value->>'line_number'=ml.line_number::text
        ),0)) <> jsonb_array_length(p_lines) then
    raise exception using errcode='23514',message='inventory_transfer_all_shortages_must_be_reconciled';
  end if;

  insert into public.inventory_control_events(
    salon_id,branch_id,actor_id,event_type,entity_type,entity_id,correlation_id,reason,metadata
  ) values(p_salon_id,v_header.source_branch_id,v_actor,'transfer.reconciliation_submitted',
    'movement_header',p_movement_id::text,p_movement_id,btrim(p_reason),
    jsonb_build_object('lines',p_lines,'transit_location_id',v_transit_location,
      'transit_custody_account_id',v_transit_custody,'source_branch_id',v_header.source_branch_id,
      'destination_branch_id',v_header.destination_branch_id))
  returning id into v_event_id;

  v_result:=jsonb_build_object('movement_id',p_movement_id,'state','awaiting_dual_reconciliation_approval',
    'submission_event_id',v_event_id,'line_count',v_count);
  update public.inventory_idempotency set state='completed',result=v_result,completed_at=clock_timestamp()
  where id=v_existing.id;
  return v_result;
end
$fn$;

create or replace function private.inventory_approve_transfer_reconciliation_v1(
  p_salon_id uuid,p_movement_id uuid,p_branch_side text,p_decision text,p_reason text default null
) returns jsonb
language plpgsql security definer set search_path = ''
as $fn$
declare
  v_actor uuid := (select auth.uid());
  v_header public.inventory_movement_headers%rowtype;
  v_submission public.inventory_control_events%rowtype;
  v_branch uuid;
  v_source_approved boolean;
  v_destination_approved boolean;
  v_forbidden_actor boolean;
  v_item jsonb;
  v_line_number integer;
  v_writeoff numeric(18,6);
  v_dispatch public.inventory_movement_lines%rowtype;
  v_transit_location uuid;
  v_transit_custody uuid;
  v_rows integer;
  v_seq integer:=0;
begin
  if v_actor is null or p_salon_id is null or p_movement_id is null
     or p_branch_side is null or p_branch_side not in ('source','destination')
     or p_decision is null or p_decision not in ('approve','reject')
     or (p_decision='reject' and length(btrim(coalesce(p_reason,'')))<3)
     or (p_reason is not null and length(p_reason)>1000) then
    raise exception using errcode='22023',message='inventory_transfer_reconciliation_review_invalid';
  end if;

  select * into v_header from public.inventory_movement_headers h
  where h.salon_id=p_salon_id and h.id=p_movement_id and h.movement_type='transfer'
  for update;
  if not found or v_header.lifecycle_state not in ('partially_received','reconciling') then
    raise exception using errcode='55000',message='inventory_transfer_not_reconcilable';
  end if;
  v_branch:=case when p_branch_side='source' then v_header.source_branch_id else v_header.destination_branch_id end;
  if not private.has_inventory_capability_v1(p_salon_id,v_branch,'approve_transfer') then
    raise exception using errcode='42501',message='inventory_transfer_reconciliation_forbidden';
  end if;

  select * into v_submission from public.inventory_control_events e
  where e.salon_id=p_salon_id and e.entity_type='movement_header'
    and e.entity_id=p_movement_id::text and e.event_type='transfer.reconciliation_submitted'
  order by e.occurred_at desc limit 1;
  if not found then raise exception using errcode='55000',message='inventory_transfer_reconciliation_not_submitted'; end if;

  select exists(select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text and e.actor_id=v_actor
      and e.event_type in ('transfer.requested','transfer.dispatched','transfer.receipt_recorded',
        'transfer.reconciliation_submitted')) into v_forbidden_actor;
  if v_forbidden_actor then
    raise exception using errcode='42501',message='inventory_transfer_operational_actor_cannot_reconcile';
  end if;

  if exists(select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text
      and e.event_type in ('transfer.reconciliation_source_rejected','transfer.reconciliation_destination_rejected')) then
    raise exception using errcode='55000',message='inventory_transfer_reconciliation_previously_rejected';
  end if;
  if exists(select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text
      and e.event_type=case when p_branch_side='source'
        then 'transfer.reconciliation_source_approved' else 'transfer.reconciliation_destination_approved' end) then
    raise exception using errcode='55000',message='inventory_transfer_reconciliation_side_already_reviewed';
  end if;

  if exists(select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text and e.actor_id=v_actor
      and e.event_type=case when p_branch_side='source'
        then 'transfer.reconciliation_destination_approved' else 'transfer.reconciliation_source_approved' end) then
    raise exception using errcode='42501',message='inventory_transfer_dual_reviewers_must_be_distinct';
  end if;

  insert into public.inventory_control_events(
    salon_id,branch_id,actor_id,event_type,entity_type,entity_id,correlation_id,reason,metadata
  ) values(p_salon_id,v_branch,v_actor,
    case when p_decision='approve' then 'transfer.reconciliation_'||p_branch_side||'_approved'
         else 'transfer.reconciliation_'||p_branch_side||'_rejected' end,
    'movement_header',p_movement_id::text,p_movement_id,
    coalesce(nullif(btrim(p_reason),''),'Transfer reconciliation '||p_branch_side||' '||p_decision),
    jsonb_build_object('submission_event_id',v_submission.id,'decision',p_decision));

  if p_decision='reject' then
    update public.inventory_movement_headers set lifecycle_state='reconciling'
    where salon_id=p_salon_id and id=p_movement_id;
    return jsonb_build_object('movement_id',p_movement_id,'state','reconciliation_rejected',
      'rejected_by_branch',p_branch_side);
  end if;

  select exists(select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text and e.event_type='transfer.reconciliation_source_approved')
    into v_source_approved;
  select exists(select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text and e.event_type='transfer.reconciliation_destination_approved')
    into v_destination_approved;

  if v_source_approved and v_destination_approved then
    v_transit_location:=(v_submission.metadata->>'transit_location_id')::uuid;
    v_transit_custody:=(v_submission.metadata->>'transit_custody_account_id')::uuid;
    for v_item in select x.value from jsonb_array_elements(v_submission.metadata->'lines') x(value) loop
      v_line_number:=(v_item->>'line_number')::integer;
      v_writeoff:=(v_item->>'shortage_writeoff_quantity')::numeric;
      select * into v_dispatch from public.inventory_movement_lines ml
      where ml.salon_id=p_salon_id and ml.header_id=p_movement_id
        and ml.line_number=v_line_number and ml.line_action='transfer_out';
      if not found then raise exception using errcode='23503',message='inventory_transfer_dispatch_line_missing'; end if;

      update public.inventory_stock_balances b
      set quantity_on_hand=b.quantity_on_hand-v_writeoff,updated_at=clock_timestamp()
      where b.salon_id=p_salon_id and b.branch_id=v_header.source_branch_id
        and b.location_id=v_transit_location and b.custody_account_id=v_transit_custody
        and b.variant_id=v_dispatch.variant_id and b.batch_id is not distinct from v_dispatch.batch_id
        and b.stock_condition='in_transit' and b.quantity_on_hand>=v_writeoff;
      get diagnostics v_rows=row_count;
      if v_rows<>1 then raise exception using errcode='23514',message='inventory_transfer_transit_writeoff_stock_insufficient'; end if;

      v_seq:=v_seq+1;
      insert into public.inventory_movement_lines(
        salon_id,header_id,line_number,variant_id,batch_id,
        source_branch_id,source_location_id,source_custody_account_id,
        quantity,quantity_base,unit_cost_minor,line_action,source_reference,created_by
      ) values(p_salon_id,p_movement_id,100000000+v_seq,v_dispatch.variant_id,v_dispatch.batch_id,
        v_header.source_branch_id,v_transit_location,v_transit_custody,
        v_writeoff,v_writeoff,v_dispatch.unit_cost_minor,'writeoff',
        'transfer-reconciliation:'||p_movement_id::text||':line:'||v_line_number::text,v_actor);

      insert into public.inventory_quality_events(
        salon_id,branch_id,variant_id,batch_id,location_id,event_type,outcome,quantity,reason,actor_id,metadata
      ) values(p_salon_id,v_header.source_branch_id,v_dispatch.variant_id,v_dispatch.batch_id,
        v_transit_location,'inspection','fail',v_writeoff,
        btrim(v_item->>'reason'),v_actor,
        jsonb_build_object('transfer_id',p_movement_id,'line_number',v_line_number,'disposition','approved_shortage_writeoff'));
    end loop;

    insert into public.inventory_control_events(
      salon_id,branch_id,actor_id,event_type,entity_type,entity_id,correlation_id,reason,metadata
    ) values(p_salon_id,v_header.source_branch_id,v_actor,'transfer.reconciliation_posted',
      'movement_header',p_movement_id::text,p_movement_id,
      'Shortage quantities written off after dual-branch approval',
      jsonb_build_object('source_approval',true,'destination_approval',true,
        'submission_event_id',v_submission.id,'lines',v_submission.metadata->'lines'));

    update public.inventory_movement_headers
    set lifecycle_state='completed',completed_by=v_actor,completed_at=clock_timestamp()
    where salon_id=p_salon_id and id=p_movement_id;
  end if;

  return jsonb_build_object('movement_id',p_movement_id,
    'state',case when v_source_approved and v_destination_approved then 'completed' else 'awaiting_other_branch' end,
    'source_approved',v_source_approved,'destination_approved',v_destination_approved);
end
$fn$;

create or replace function public.inventory_submit_transfer_reconciliation_v1(
  p_salon_id uuid,p_movement_id uuid,p_lines jsonb,p_reason text,p_idempotency_key text
) returns jsonb language sql security invoker set search_path=''
as $fn$ select private.inventory_submit_transfer_reconciliation_v1(p_salon_id,p_movement_id,p_lines,p_reason,p_idempotency_key); $fn$;

create or replace function public.inventory_approve_transfer_reconciliation_v1(
  p_salon_id uuid,p_movement_id uuid,p_branch_side text,p_decision text,p_reason text default null
) returns jsonb language sql security invoker set search_path=''
as $fn$ select private.inventory_approve_transfer_reconciliation_v1(p_salon_id,p_movement_id,p_branch_side,p_decision,p_reason); $fn$;

revoke all on function private.inventory_submit_transfer_reconciliation_v1(uuid,uuid,jsonb,text,text)
  from public,anon,authenticated,service_role;
grant execute on function private.inventory_submit_transfer_reconciliation_v1(uuid,uuid,jsonb,text,text) to authenticated;
revoke all on function private.inventory_approve_transfer_reconciliation_v1(uuid,uuid,text,text,text)
  from public,anon,authenticated,service_role;
grant execute on function private.inventory_approve_transfer_reconciliation_v1(uuid,uuid,text,text,text) to authenticated;
revoke all on function public.inventory_submit_transfer_reconciliation_v1(uuid,uuid,jsonb,text,text)
  from public,anon,service_role;
grant execute on function public.inventory_submit_transfer_reconciliation_v1(uuid,uuid,jsonb,text,text) to authenticated;
revoke all on function public.inventory_approve_transfer_reconciliation_v1(uuid,uuid,text,text,text)
  from public,anon,service_role;
grant execute on function public.inventory_approve_transfer_reconciliation_v1(uuid,uuid,text,text,text) to authenticated;

commit;

       or length(btrim(coalesce(v_item->>'reason',''))) not between 3 and 1000 then
      raise exception using errcode='22023',message='inventory_transfer_reconciliation_line_invalid';
    end if;
    v_line_number:=(v_item->>'line_number')::integer;
    v_writeoff:=(v_item->>'shortage_writeoff_quantity')::numeric;
    select ml.quantity_base into v_dispatched
    from public.inventory_movement_lines ml
    where ml.salon_id=p_salon_id and ml.header_id=p_movement_id
      and ml.line_number=v_line_number and ml.line_action='transfer_out';
    if not found then raise exception using errcode='23503',message='inventory_transfer_dispatch_line_missing'; end if;
    select coalesce(sum(
      coalesce(nullif(x.value->>'accepted_quantity','')::numeric,0)
      +coalesce(nullif(x.value->>'damaged_quantity','')::numeric,0)
      +coalesce(nullif(x.value->>'expired_quantity','')::numeric,0)
      +coalesce(nullif(x.value->>'recalled_quantity','')::numeric,0)
    ),0) into v_received
    from public.inventory_control_events e
    cross join lateral jsonb_array_elements(e.metadata->'lines') x(value)
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text and e.event_type='transfer.receipt_recorded'
      and x.value->>'line_number'=v_line_number::text;
    if v_writeoff<>v_dispatched-v_received then
      raise exception using errcode='23514',message='inventory_transfer_writeoff_must_match_full_shortage';
    end if;
    if v_writeoff=0 then
      raise exception using errcode='22023',message='inventory_transfer_writeoff_must_be_positive';
    end if;
    if exists(select 1 from public.inventory_control_events e
      cross join lateral jsonb_array_elements(e.metadata->'lines') x(value)
      where e.salon_id=p_salon_id and e.entity_type='movement_header'
        and e.entity_id=p_movement_id::text and e.event_type='transfer.reconciliation_submitted'
        and x.value->>'line_number'=v_line_number::text) then
      raise exception using errcode='55000',message='inventory_transfer_line_already_reconciled';
    end if;
  end loop;
  if exists(select 1 from jsonb_array_elements(p_lines) x(value)
    group by x.value->>'line_number' having count(*)>1) then
    raise exception using errcode='22023',message='inventory_transfer_duplicate_reconciliation_line';
  end if;
  if (select count(*) from public.inventory_movement_lines ml
      where ml.salon_id=p_salon_id and ml.header_id=p_movement_id and ml.line_action='transfer_out'
        and ml.quantity_base > coalesce((
          select sum(coalesce(nullif(rx.value->>'accepted_quantity','')::numeric,0)
            +coalesce(nullif(rx.value->>'damaged_quantity','')::numeric,0)
            +coalesce(nullif(rx.value->>'expired_quantity','')::numeric,0)
            +coalesce(nullif(rx.value->>'recalled_quantity','')::numeric,0))
          from public.inventory_control_events re
          cross join lateral jsonb_array_elements(re.metadata->'lines') rx(value)
          where re.salon_id=p_salon_id and re.entity_type='movement_header'
            and re.entity_id=p_movement_id::text and re.event_type='transfer.receipt_recorded'
            and rx.value->>'line_number'=ml.line_number::text
        ),0)) <> jsonb_array_length(p_lines) then
    raise exception using errcode='23514',message='inventory_transfer_all_shortages_must_be_reconciled';
  end if;

  insert into public.inventory_control_events(
    salon_id,branch_id,actor_id,event_type,entity_type,entity_id,correlation_id,reason,metadata
  ) values(p_salon_id,v_header.source_branch_id,v_actor,'transfer.reconciliation_submitted',
    'movement_header',p_movement_id::text,p_movement_id,btrim(p_reason),
    jsonb_build_object('lines',p_lines,'transit_location_id',v_transit_location,
      'transit_custody_account_id',v_transit_custody,'source_branch_id',v_header.source_branch_id,
      'destination_branch_id',v_header.destination_branch_id))
  returning id into v_event_id;

  v_result:=jsonb_build_object('movement_id',p_movement_id,'state','awaiting_dual_reconciliation_approval',
    'submission_event_id',v_event_id,'line_count',v_count);
  update public.inventory_idempotency set state='completed',result=v_result,completed_at=clock_timestamp()
  where id=v_existing.id;
  return v_result;
end
$fn$;

create or replace function private.inventory_approve_transfer_reconciliation_v1(
  p_salon_id uuid,p_movement_id uuid,p_branch_side text,p_decision text,p_reason text default null
) returns jsonb
language plpgsql security definer set search_path = ''
as $fn$
declare
  v_actor uuid := (select auth.uid());
  v_header public.inventory_movement_headers%rowtype;
  v_submission public.inventory_control_events%rowtype;
  v_branch uuid;
  v_source_approved boolean;
  v_destination_approved boolean;
  v_forbidden_actor boolean;
  v_item jsonb;
  v_line_number integer;
  v_writeoff numeric(18,6);
  v_dispatch public.inventory_movement_lines%rowtype;
  v_transit_location uuid;
  v_transit_custody uuid;
  v_rows integer;
  v_seq integer:=0;
begin
  if v_actor is null or p_salon_id is null or p_movement_id is null
     or p_branch_side is null or p_branch_side not in ('source','destination')
     or p_decision is null or p_decision not in ('approve','reject')
     or (p_decision='reject' and length(btrim(coalesce(p_reason,'')))<3)
     or (p_reason is not null and length(p_reason)>1000) then
    raise exception using errcode='22023',message='inventory_transfer_reconciliation_review_invalid';
  end if;

  select * into v_header from public.inventory_movement_headers h
  where h.salon_id=p_salon_id and h.id=p_movement_id and h.movement_type='transfer'
  for update;
  if not found or v_header.lifecycle_state not in ('partially_received','reconciling') then
    raise exception using errcode='55000',message='inventory_transfer_not_reconcilable';
  end if;
  v_branch:=case when p_branch_side='source' then v_header.source_branch_id else v_header.destination_branch_id end;
  if not private.has_inventory_capability_v1(p_salon_id,v_branch,'approve_transfer') then
    raise exception using errcode='42501',message='inventory_transfer_reconciliation_forbidden';
  end if;

  select * into v_submission from public.inventory_control_events e
  where e.salon_id=p_salon_id and e.entity_type='movement_header'
    and e.entity_id=p_movement_id::text and e.event_type='transfer.reconciliation_submitted'
  order by e.occurred_at desc limit 1;
  if not found then raise exception using errcode='55000',message='inventory_transfer_reconciliation_not_submitted'; end if;

  select exists(select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text and e.actor_id=v_actor
      and e.event_type in ('transfer.requested','transfer.dispatched','transfer.receipt_recorded',
        'transfer.reconciliation_submitted')) into v_forbidden_actor;
  if v_forbidden_actor then
    raise exception using errcode='42501',message='inventory_transfer_operational_actor_cannot_reconcile';
  end if;

  if exists(select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text
      and e.event_type in ('transfer.reconciliation_source_rejected','transfer.reconciliation_destination_rejected')) then
    raise exception using errcode='55000',message='inventory_transfer_reconciliation_previously_rejected';
  end if;
  if exists(select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text
      and e.event_type=case when p_branch_side='source'
        then 'transfer.reconciliation_source_approved' else 'transfer.reconciliation_destination_approved' end) then
    raise exception using errcode='55000',message='inventory_transfer_reconciliation_side_already_reviewed';
  end if;

  if exists(select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text and e.actor_id=v_actor
      and e.event_type=case when p_branch_side='source'
        then 'transfer.reconciliation_destination_approved' else 'transfer.reconciliation_source_approved' end) then
    raise exception using errcode='42501',message='inventory_transfer_dual_reviewers_must_be_distinct';
  end if;

  insert into public.inventory_control_events(
    salon_id,branch_id,actor_id,event_type,entity_type,entity_id,correlation_id,reason,metadata
  ) values(p_salon_id,v_branch,v_actor,
    case when p_decision='approve' then 'transfer.reconciliation_'||p_branch_side||'_approved'
         else 'transfer.reconciliation_'||p_branch_side||'_rejected' end,
    'movement_header',p_movement_id::text,p_movement_id,
    coalesce(nullif(btrim(p_reason),''),'Transfer reconciliation '||p_branch_side||' '||p_decision),
    jsonb_build_object('submission_event_id',v_submission.id,'decision',p_decision));

  if p_decision='reject' then
    update public.inventory_movement_headers set lifecycle_state='reconciling'
    where salon_id=p_salon_id and id=p_movement_id;
    return jsonb_build_object('movement_id',p_movement_id,'state','reconciliation_rejected',
      'rejected_by_branch',p_branch_side);
  end if;

  select exists(select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text and e.event_type='transfer.reconciliation_source_approved')
    into v_source_approved;
  select exists(select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text and e.event_type='transfer.reconciliation_destination_approved')
    into v_destination_approved;

  if v_source_approved and v_destination_approved then
    v_transit_location:=(v_submission.metadata->>'transit_location_id')::uuid;
    v_transit_custody:=(v_submission.metadata->>'transit_custody_account_id')::uuid;
    for v_item in select x.value from jsonb_array_elements(v_submission.metadata->'lines') x(value) loop
      v_line_number:=(v_item->>'line_number')::integer;
      v_writeoff:=(v_item->>'shortage_writeoff_quantity')::numeric;
      select * into v_dispatch from public.inventory_movement_lines ml
      where ml.salon_id=p_salon_id and ml.header_id=p_movement_id
        and ml.line_number=v_line_number and ml.line_action='transfer_out';
      if not found then raise exception using errcode='23503',message='inventory_transfer_dispatch_line_missing'; end if;

      update public.inventory_stock_balances b
      set quantity_on_hand=b.quantity_on_hand-v_writeoff,updated_at=clock_timestamp()
      where b.salon_id=p_salon_id and b.branch_id=v_header.source_branch_id
        and b.location_id=v_transit_location and b.custody_account_id=v_transit_custody
        and b.variant_id=v_dispatch.variant_id and b.batch_id is not distinct from v_dispatch.batch_id
        and b.stock_condition='in_transit' and b.quantity_on_hand>=v_writeoff;
      get diagnostics v_rows=row_count;
      if v_rows<>1 then raise exception using errcode='23514',message='inventory_transfer_transit_writeoff_stock_insufficient'; end if;

      v_seq:=v_seq+1;
      insert into public.inventory_movement_lines(
        salon_id,header_id,line_number,variant_id,batch_id,
        source_branch_id,source_location_id,source_custody_account_id,
        quantity,quantity_base,unit_cost_minor,line_action,source_reference,created_by
      ) values(p_salon_id,p_movement_id,100000000+v_seq,v_dispatch.variant_id,v_dispatch.batch_id,
        v_header.source_branch_id,v_transit_location,v_transit_custody,
        v_writeoff,v_writeoff,v_dispatch.unit_cost_minor,'writeoff',
        'transfer-reconciliation:'||p_movement_id::text||':line:'||v_line_number::text,v_actor);

      insert into public.inventory_quality_events(
        salon_id,branch_id,variant_id,batch_id,location_id,event_type,outcome,quantity,reason,actor_id,metadata
      ) values(p_salon_id,v_header.source_branch_id,v_dispatch.variant_id,v_dispatch.batch_id,
        v_transit_location,'inspection','fail',v_writeoff,
        btrim(v_item->>'reason'),v_actor,
        jsonb_build_object('transfer_id',p_movement_id,'line_number',v_line_number,'disposition','approved_shortage_writeoff'));
    end loop;

    insert into public.inventory_control_events(
      salon_id,branch_id,actor_id,event_type,entity_type,entity_id,correlation_id,reason,metadata
    ) values(p_salon_id,v_header.source_branch_id,v_actor,'transfer.reconciliation_posted',
      'movement_header',p_movement_id::text,p_movement_id,
      'Shortage quantities written off after dual-branch approval',
      jsonb_build_object('source_approval',true,'destination_approval',true,
        'submission_event_id',v_submission.id,'lines',v_submission.metadata->'lines'));

    update public.inventory_movement_headers
    set lifecycle_state='completed',completed_by=v_actor,completed_at=clock_timestamp()
    where salon_id=p_salon_id and id=p_movement_id;
  end if;

  return jsonb_build_object('movement_id',p_movement_id,
    'state',case when v_source_approved and v_destination_approved then 'completed' else 'awaiting_other_branch' end,
    'source_approved',v_source_approved,'destination_approved',v_destination_approved);
end
$fn$;

create or replace function public.inventory_submit_transfer_reconciliation_v1(
  p_salon_id uuid,p_movement_id uuid,p_lines jsonb,p_reason text,p_idempotency_key text
) returns jsonb language sql security invoker set search_path=''
as $fn$ select private.inventory_submit_transfer_reconciliation_v1(p_salon_id,p_movement_id,p_lines,p_reason,p_idempotency_key); $fn$;

create or replace function public.inventory_approve_transfer_reconciliation_v1(
  p_salon_id uuid,p_movement_id uuid,p_branch_side text,p_decision text,p_reason text default null
) returns jsonb language sql security invoker set search_path=''
as $fn$ select private.inventory_approve_transfer_reconciliation_v1(p_salon_id,p_movement_id,p_branch_side,p_decision,p_reason); $fn$;

revoke all on function private.inventory_submit_transfer_reconciliation_v1(uuid,uuid,jsonb,text,text)
  from public,anon,authenticated,service_role;
grant execute on function private.inventory_submit_transfer_reconciliation_v1(uuid,uuid,jsonb,text,text) to authenticated;
revoke all on function private.inventory_approve_transfer_reconciliation_v1(uuid,uuid,text,text,text)
  from public,anon,authenticated,service_role;
grant execute on function private.inventory_approve_transfer_reconciliation_v1(uuid,uuid,text,text,text) to authenticated;
revoke all on function public.inventory_submit_transfer_reconciliation_v1(uuid,uuid,jsonb,text,text)
  from public,anon,service_role;
grant execute on function public.inventory_submit_transfer_reconciliation_v1(uuid,uuid,jsonb,text,text) to authenticated;
revoke all on function public.inventory_approve_transfer_reconciliation_v1(uuid,uuid,text,text,text)
  from public,anon,service_role;
grant execute on function public.inventory_approve_transfer_reconciliation_v1(uuid,uuid,text,text,text) to authenticated;

commit;

       or length(btrim(coalesce(v_item->>'reason',''))) not between 3 and 1000 then
      raise exception using errcode='22023',message='inventory_transfer_reconciliation_line_invalid';
    end if;
    v_line_number:=(v_item->>'line_number')::integer;
    v_writeoff:=(v_item->>'shortage_writeoff_quantity')::numeric;
    select ml.quantity_base into v_dispatched
    from public.inventory_movement_lines ml
    where ml.salon_id=p_salon_id and ml.header_id=p_movement_id
      and ml.line_number=v_line_number and ml.line_action='transfer_out';
    if not found then raise exception using errcode='23503',message='inventory_transfer_dispatch_line_missing'; end if;
    select coalesce(sum(
      coalesce(nullif(x.value->>'accepted_quantity','')::numeric,0)
      +coalesce(nullif(x.value->>'damaged_quantity','')::numeric,0)
      +coalesce(nullif(x.value->>'expired_quantity','')::numeric,0)
      +coalesce(nullif(x.value->>'recalled_quantity','')::numeric,0)
    ),0) into v_received
    from public.inventory_control_events e
    cross join lateral jsonb_array_elements(e.metadata->'lines') x(value)
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text and e.event_type='transfer.receipt_recorded'
      and x.value->>'line_number'=v_line_number::text;
    if v_writeoff<>v_dispatched-v_received then
      raise exception using errcode='23514',message='inventory_transfer_writeoff_must_match_full_shortage';
    end if;
    if v_writeoff=0 then
      raise exception using errcode='22023',message='inventory_transfer_writeoff_must_be_positive';
    end if;
    if exists(select 1 from public.inventory_control_events e
      cross join lateral jsonb_array_elements(e.metadata->'lines') x(value)
      where e.salon_id=p_salon_id and e.entity_type='movement_header'
        and e.entity_id=p_movement_id::text and e.event_type='transfer.reconciliation_submitted'
        and x.value->>'line_number'=v_line_number::text) then
      raise exception using errcode='55000',message='inventory_transfer_line_already_reconciled';
    end if;
  end loop;
  if exists(select 1 from jsonb_array_elements(p_lines) x(value)
    group by x.value->>'line_number' having count(*)>1) then
    raise exception using errcode='22023',message='inventory_transfer_duplicate_reconciliation_line';
  end if;
  if (select count(*) from public.inventory_movement_lines ml
      where ml.salon_id=p_salon_id and ml.header_id=p_movement_id and ml.line_action='transfer_out'
        and ml.quantity_base > coalesce((
          select sum(coalesce(nullif(rx.value->>'accepted_quantity','')::numeric,0)
            +coalesce(nullif(rx.value->>'damaged_quantity','')::numeric,0)
            +coalesce(nullif(rx.value->>'expired_quantity','')::numeric,0)
            +coalesce(nullif(rx.value->>'recalled_quantity','')::numeric,0))
          from public.inventory_control_events re
          cross join lateral jsonb_array_elements(re.metadata->'lines') rx(value)
          where re.salon_id=p_salon_id and re.entity_type='movement_header'
            and re.entity_id=p_movement_id::text and re.event_type='transfer.receipt_recorded'
            and rx.value->>'line_number'=ml.line_number::text
        ),0)) <> jsonb_array_length(p_lines) then
    raise exception using errcode='23514',message='inventory_transfer_all_shortages_must_be_reconciled';
  end if;

  insert into public.inventory_control_events(
    salon_id,branch_id,actor_id,event_type,entity_type,entity_id,correlation_id,reason,metadata
  ) values(p_salon_id,v_header.source_branch_id,v_actor,'transfer.reconciliation_submitted',
    'movement_header',p_movement_id::text,p_movement_id,btrim(p_reason),
    jsonb_build_object('lines',p_lines,'transit_location_id',v_transit_location,
      'transit_custody_account_id',v_transit_custody,'source_branch_id',v_header.source_branch_id,
      'destination_branch_id',v_header.destination_branch_id))
  returning id into v_event_id;

  v_result:=jsonb_build_object('movement_id',p_movement_id,'state','awaiting_dual_reconciliation_approval',
    'submission_event_id',v_event_id,'line_count',v_count);
  update public.inventory_idempotency set state='completed',result=v_result,completed_at=clock_timestamp()
  where id=v_existing.id;
  return v_result;
end
$fn$;

create or replace function private.inventory_approve_transfer_reconciliation_v1(
  p_salon_id uuid,p_movement_id uuid,p_branch_side text,p_decision text,p_reason text default null
) returns jsonb
language plpgsql security definer set search_path = ''
as $fn$
declare
  v_actor uuid := (select auth.uid());
  v_header public.inventory_movement_headers%rowtype;
  v_submission public.inventory_control_events%rowtype;
  v_branch uuid;
  v_source_approved boolean;
  v_destination_approved boolean;
  v_forbidden_actor boolean;
  v_item jsonb;
  v_line_number integer;
  v_writeoff numeric(18,6);
  v_dispatch public.inventory_movement_lines%rowtype;
  v_transit_location uuid;
  v_transit_custody uuid;
  v_rows integer;
  v_seq integer:=0;
begin
  if v_actor is null or p_salon_id is null or p_movement_id is null
     or p_branch_side is null or p_branch_side not in ('source','destination')
     or p_decision is null or p_decision not in ('approve','reject')
     or (p_decision='reject' and length(btrim(coalesce(p_reason,'')))<3)
     or (p_reason is not null and length(p_reason)>1000) then
    raise exception using errcode='22023',message='inventory_transfer_reconciliation_review_invalid';
  end if;

  select * into v_header from public.inventory_movement_headers h
  where h.salon_id=p_salon_id and h.id=p_movement_id and h.movement_type='transfer'
  for update;
  if not found or v_header.lifecycle_state not in ('partially_received','reconciling') then
    raise exception using errcode='55000',message='inventory_transfer_not_reconcilable';
  end if;
  v_branch:=case when p_branch_side='source' then v_header.source_branch_id else v_header.destination_branch_id end;
  if not private.has_inventory_capability_v1(p_salon_id,v_branch,'approve_transfer') then
    raise exception using errcode='42501',message='inventory_transfer_reconciliation_forbidden';
  end if;

  select * into v_submission from public.inventory_control_events e
  where e.salon_id=p_salon_id and e.entity_type='movement_header'
    and e.entity_id=p_movement_id::text and e.event_type='transfer.reconciliation_submitted'
  order by e.occurred_at desc limit 1;
  if not found then raise exception using errcode='55000',message='inventory_transfer_reconciliation_not_submitted'; end if;

  select exists(select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text and e.actor_id=v_actor
      and e.event_type in ('transfer.requested','transfer.dispatched','transfer.receipt_recorded',
        'transfer.reconciliation_submitted')) into v_forbidden_actor;
  if v_forbidden_actor then
    raise exception using errcode='42501',message='inventory_transfer_operational_actor_cannot_reconcile';
  end if;

  if exists(select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text
      and e.event_type in ('transfer.reconciliation_source_rejected','transfer.reconciliation_destination_rejected')) then
    raise exception using errcode='55000',message='inventory_transfer_reconciliation_previously_rejected';
  end if;
  if exists(select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text
      and e.event_type=case when p_branch_side='source'
        then 'transfer.reconciliation_source_approved' else 'transfer.reconciliation_destination_approved' end) then
    raise exception using errcode='55000',message='inventory_transfer_reconciliation_side_already_reviewed';
  end if;

  if exists(select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text and e.actor_id=v_actor
      and e.event_type=case when p_branch_side='source'
        then 'transfer.reconciliation_destination_approved' else 'transfer.reconciliation_source_approved' end) then
    raise exception using errcode='42501',message='inventory_transfer_dual_reviewers_must_be_distinct';
  end if;

  insert into public.inventory_control_events(
    salon_id,branch_id,actor_id,event_type,entity_type,entity_id,correlation_id,reason,metadata
  ) values(p_salon_id,v_branch,v_actor,
    case when p_decision='approve' then 'transfer.reconciliation_'||p_branch_side||'_approved'
         else 'transfer.reconciliation_'||p_branch_side||'_rejected' end,
    'movement_header',p_movement_id::text,p_movement_id,
    coalesce(nullif(btrim(p_reason),''),'Transfer reconciliation '||p_branch_side||' '||p_decision),
    jsonb_build_object('submission_event_id',v_submission.id,'decision',p_decision));

  if p_decision='reject' then
    update public.inventory_movement_headers set lifecycle_state='reconciling'
    where salon_id=p_salon_id and id=p_movement_id;
    return jsonb_build_object('movement_id',p_movement_id,'state','reconciliation_rejected',
      'rejected_by_branch',p_branch_side);
  end if;

  select exists(select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text and e.event_type='transfer.reconciliation_source_approved')
    into v_source_approved;
  select exists(select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text and e.event_type='transfer.reconciliation_destination_approved')
    into v_destination_approved;

  if v_source_approved and v_destination_approved then
    v_transit_location:=(v_submission.metadata->>'transit_location_id')::uuid;
    v_transit_custody:=(v_submission.metadata->>'transit_custody_account_id')::uuid;
    for v_item in select x.value from jsonb_array_elements(v_submission.metadata->'lines') x(value) loop
      v_line_number:=(v_item->>'line_number')::integer;
      v_writeoff:=(v_item->>'shortage_writeoff_quantity')::numeric;
      select * into v_dispatch from public.inventory_movement_lines ml
      where ml.salon_id=p_salon_id and ml.header_id=p_movement_id
        and ml.line_number=v_line_number and ml.line_action='transfer_out';
      if not found then raise exception using errcode='23503',message='inventory_transfer_dispatch_line_missing'; end if;

      update public.inventory_stock_balances b
      set quantity_on_hand=b.quantity_on_hand-v_writeoff,updated_at=clock_timestamp()
      where b.salon_id=p_salon_id and b.branch_id=v_header.source_branch_id
        and b.location_id=v_transit_location and b.custody_account_id=v_transit_custody
        and b.variant_id=v_dispatch.variant_id and b.batch_id is not distinct from v_dispatch.batch_id
        and b.stock_condition='in_transit' and b.quantity_on_hand>=v_writeoff;
      get diagnostics v_rows=row_count;
      if v_rows<>1 then raise exception using errcode='23514',message='inventory_transfer_transit_writeoff_stock_insufficient'; end if;

      v_seq:=v_seq+1;
      insert into public.inventory_movement_lines(
        salon_id,header_id,line_number,variant_id,batch_id,
        source_branch_id,source_location_id,source_custody_account_id,
        quantity,quantity_base,unit_cost_minor,line_action,source_reference,created_by
      ) values(p_salon_id,p_movement_id,100000000+v_seq,v_dispatch.variant_id,v_dispatch.batch_id,
        v_header.source_branch_id,v_transit_location,v_transit_custody,
        v_writeoff,v_writeoff,v_dispatch.unit_cost_minor,'writeoff',
        'transfer-reconciliation:'||p_movement_id::text||':line:'||v_line_number::text,v_actor);

      insert into public.inventory_quality_events(
        salon_id,branch_id,variant_id,batch_id,location_id,event_type,outcome,quantity,reason,actor_id,metadata
      ) values(p_salon_id,v_header.source_branch_id,v_dispatch.variant_id,v_dispatch.batch_id,
        v_transit_location,'inspection','fail',v_writeoff,
        btrim(v_item->>'reason'),v_actor,
        jsonb_build_object('transfer_id',p_movement_id,'line_number',v_line_number,'disposition','approved_shortage_writeoff'));
    end loop;

    insert into public.inventory_control_events(
      salon_id,branch_id,actor_id,event_type,entity_type,entity_id,correlation_id,reason,metadata
    ) values(p_salon_id,v_header.source_branch_id,v_actor,'transfer.reconciliation_posted',
      'movement_header',p_movement_id::text,p_movement_id,
      'Shortage quantities written off after dual-branch approval',
      jsonb_build_object('source_approval',true,'destination_approval',true,
        'submission_event_id',v_submission.id,'lines',v_submission.metadata->'lines'));

    update public.inventory_movement_headers
    set lifecycle_state='completed',completed_by=v_actor,completed_at=clock_timestamp()
    where salon_id=p_salon_id and id=p_movement_id;
  end if;

  return jsonb_build_object('movement_id',p_movement_id,
    'state',case when v_source_approved and v_destination_approved then 'completed' else 'awaiting_other_branch' end,
    'source_approved',v_source_approved,'destination_approved',v_destination_approved);
end
$fn$;

create or replace function public.inventory_submit_transfer_reconciliation_v1(
  p_salon_id uuid,p_movement_id uuid,p_lines jsonb,p_reason text,p_idempotency_key text
) returns jsonb language sql security invoker set search_path=''
as $fn$ select private.inventory_submit_transfer_reconciliation_v1(p_salon_id,p_movement_id,p_lines,p_reason,p_idempotency_key); $fn$;

create or replace function public.inventory_approve_transfer_reconciliation_v1(
  p_salon_id uuid,p_movement_id uuid,p_branch_side text,p_decision text,p_reason text default null
) returns jsonb language sql security invoker set search_path=''
as $fn$ select private.inventory_approve_transfer_reconciliation_v1(p_salon_id,p_movement_id,p_branch_side,p_decision,p_reason); $fn$;

revoke all on function private.inventory_submit_transfer_reconciliation_v1(uuid,uuid,jsonb,text,text)
  from public,anon,authenticated,service_role;
grant execute on function private.inventory_submit_transfer_reconciliation_v1(uuid,uuid,jsonb,text,text) to authenticated;
revoke all on function private.inventory_approve_transfer_reconciliation_v1(uuid,uuid,text,text,text)
  from public,anon,authenticated,service_role;
grant execute on function private.inventory_approve_transfer_reconciliation_v1(uuid,uuid,text,text,text) to authenticated;
revoke all on function public.inventory_submit_transfer_reconciliation_v1(uuid,uuid,jsonb,text,text)
  from public,anon,service_role;
grant execute on function public.inventory_submit_transfer_reconciliation_v1(uuid,uuid,jsonb,text,text) to authenticated;
revoke all on function public.inventory_approve_transfer_reconciliation_v1(uuid,uuid,text,text,text)
  from public,anon,service_role;
grant execute on function public.inventory_approve_transfer_reconciliation_v1(uuid,uuid,text,text,text) to authenticated;

commit;

       or length(btrim(coalesce(v_item->>'reason',''))) not between 3 and 1000 then
      raise exception using errcode='22023',message='inventory_transfer_reconciliation_line_invalid';
    end if;
    v_line_number:=(v_item->>'line_number')::integer;
    v_writeoff:=(v_item->>'shortage_writeoff_quantity')::numeric;
    select ml.quantity_base into v_dispatched
    from public.inventory_movement_lines ml
    where ml.salon_id=p_salon_id and ml.header_id=p_movement_id
      and ml.line_number=v_line_number and ml.line_action='transfer_out';
    if not found then raise exception using errcode='23503',message='inventory_transfer_dispatch_line_missing'; end if;
    select coalesce(sum(
      coalesce(nullif(x.value->>'accepted_quantity','')::numeric,0)
      +coalesce(nullif(x.value->>'damaged_quantity','')::numeric,0)
      +coalesce(nullif(x.value->>'expired_quantity','')::numeric,0)
      +coalesce(nullif(x.value->>'recalled_quantity','')::numeric,0)
    ),0) into v_received
    from public.inventory_control_events e
    cross join lateral jsonb_array_elements(e.metadata->'lines') x(value)
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text and e.event_type='transfer.receipt_recorded'
      and x.value->>'line_number'=v_line_number::text;
    if v_writeoff<>v_dispatched-v_received then
      raise exception using errcode='23514',message='inventory_transfer_writeoff_must_match_full_shortage';
    end if;
    if v_writeoff=0 then
      raise exception using errcode='22023',message='inventory_transfer_writeoff_must_be_positive';
    end if;
    if exists(select 1 from public.inventory_control_events e
      cross join lateral jsonb_array_elements(e.metadata->'lines') x(value)
      where e.salon_id=p_salon_id and e.entity_type='movement_header'
        and e.entity_id=p_movement_id::text and e.event_type='transfer.reconciliation_submitted'
        and x.value->>'line_number'=v_line_number::text) then
      raise exception using errcode='55000',message='inventory_transfer_line_already_reconciled';
    end if;
  end loop;
  if exists(select 1 from jsonb_array_elements(p_lines) x(value)
    group by x.value->>'line_number' having count(*)>1) then
    raise exception using errcode='22023',message='inventory_transfer_duplicate_reconciliation_line';
  end if;
  if (select count(*) from public.inventory_movement_lines ml
      where ml.salon_id=p_salon_id and ml.header_id=p_movement_id and ml.line_action='transfer_out'
        and ml.quantity_base > coalesce((
          select sum(coalesce(nullif(rx.value->>'accepted_quantity','')::numeric,0)
            +coalesce(nullif(rx.value->>'damaged_quantity','')::numeric,0)
            +coalesce(nullif(rx.value->>'expired_quantity','')::numeric,0)
            +coalesce(nullif(rx.value->>'recalled_quantity','')::numeric,0))
          from public.inventory_control_events re
          cross join lateral jsonb_array_elements(re.metadata->'lines') rx(value)
          where re.salon_id=p_salon_id and re.entity_type='movement_header'
            and re.entity_id=p_movement_id::text and re.event_type='transfer.receipt_recorded'
            and rx.value->>'line_number'=ml.line_number::text
        ),0)) <> jsonb_array_length(p_lines) then
    raise exception using errcode='23514',message='inventory_transfer_all_shortages_must_be_reconciled';
  end if;

  insert into public.inventory_control_events(
    salon_id,branch_id,actor_id,event_type,entity_type,entity_id,correlation_id,reason,metadata
  ) values(p_salon_id,v_header.source_branch_id,v_actor,'transfer.reconciliation_submitted',
    'movement_header',p_movement_id::text,p_movement_id,btrim(p_reason),
    jsonb_build_object('lines',p_lines,'transit_location_id',v_transit_location,
      'transit_custody_account_id',v_transit_custody,'source_branch_id',v_header.source_branch_id,
      'destination_branch_id',v_header.destination_branch_id))
  returning id into v_event_id;

  v_result:=jsonb_build_object('movement_id',p_movement_id,'state','awaiting_dual_reconciliation_approval',
    'submission_event_id',v_event_id,'line_count',v_count);
  update public.inventory_idempotency set state='completed',result=v_result,completed_at=clock_timestamp()
  where id=v_existing.id;
  return v_result;
end
$fn$;

create or replace function private.inventory_approve_transfer_reconciliation_v1(
  p_salon_id uuid,p_movement_id uuid,p_branch_side text,p_decision text,p_reason text default null
) returns jsonb
language plpgsql security definer set search_path = ''
as $fn$
declare
  v_actor uuid := (select auth.uid());
  v_header public.inventory_movement_headers%rowtype;
  v_submission public.inventory_control_events%rowtype;
  v_branch uuid;
  v_source_approved boolean;
  v_destination_approved boolean;
  v_forbidden_actor boolean;
  v_item jsonb;
  v_line_number integer;
  v_writeoff numeric(18,6);
  v_dispatch public.inventory_movement_lines%rowtype;
  v_transit_location uuid;
  v_transit_custody uuid;
  v_rows integer;
  v_seq integer:=0;
begin
  if v_actor is null or p_salon_id is null or p_movement_id is null
     or p_branch_side is null or p_branch_side not in ('source','destination')
     or p_decision is null or p_decision not in ('approve','reject')
     or (p_decision='reject' and length(btrim(coalesce(p_reason,'')))<3)
     or (p_reason is not null and length(p_reason)>1000) then
    raise exception using errcode='22023',message='inventory_transfer_reconciliation_review_invalid';
  end if;

  select * into v_header from public.inventory_movement_headers h
  where h.salon_id=p_salon_id and h.id=p_movement_id and h.movement_type='transfer'
  for update;
  if not found or v_header.lifecycle_state not in ('partially_received','reconciling') then
    raise exception using errcode='55000',message='inventory_transfer_not_reconcilable';
  end if;
  v_branch:=case when p_branch_side='source' then v_header.source_branch_id else v_header.destination_branch_id end;
  if not private.has_inventory_capability_v1(p_salon_id,v_branch,'approve_transfer') then
    raise exception using errcode='42501',message='inventory_transfer_reconciliation_forbidden';
  end if;

  select * into v_submission from public.inventory_control_events e
  where e.salon_id=p_salon_id and e.entity_type='movement_header'
    and e.entity_id=p_movement_id::text and e.event_type='transfer.reconciliation_submitted'
  order by e.occurred_at desc limit 1;
  if not found then raise exception using errcode='55000',message='inventory_transfer_reconciliation_not_submitted'; end if;

  select exists(select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text and e.actor_id=v_actor
      and e.event_type in ('transfer.requested','transfer.dispatched','transfer.receipt_recorded',
        'transfer.reconciliation_submitted')) into v_forbidden_actor;
  if v_forbidden_actor then
    raise exception using errcode='42501',message='inventory_transfer_operational_actor_cannot_reconcile';
  end if;

  if exists(select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text
      and e.event_type in ('transfer.reconciliation_source_rejected','transfer.reconciliation_destination_rejected')) then
    raise exception using errcode='55000',message='inventory_transfer_reconciliation_previously_rejected';
  end if;
  if exists(select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text
      and e.event_type=case when p_branch_side='source'
        then 'transfer.reconciliation_source_approved' else 'transfer.reconciliation_destination_approved' end) then
    raise exception using errcode='55000',message='inventory_transfer_reconciliation_side_already_reviewed';
  end if;

  if exists(select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text and e.actor_id=v_actor
      and e.event_type=case when p_branch_side='source'
        then 'transfer.reconciliation_destination_approved' else 'transfer.reconciliation_source_approved' end) then
    raise exception using errcode='42501',message='inventory_transfer_dual_reviewers_must_be_distinct';
  end if;

  insert into public.inventory_control_events(
    salon_id,branch_id,actor_id,event_type,entity_type,entity_id,correlation_id,reason,metadata
  ) values(p_salon_id,v_branch,v_actor,
    case when p_decision='approve' then 'transfer.reconciliation_'||p_branch_side||'_approved'
         else 'transfer.reconciliation_'||p_branch_side||'_rejected' end,
    'movement_header',p_movement_id::text,p_movement_id,
    coalesce(nullif(btrim(p_reason),''),'Transfer reconciliation '||p_branch_side||' '||p_decision),
    jsonb_build_object('submission_event_id',v_submission.id,'decision',p_decision));

  if p_decision='reject' then
    update public.inventory_movement_headers set lifecycle_state='reconciling'
    where salon_id=p_salon_id and id=p_movement_id;
    return jsonb_build_object('movement_id',p_movement_id,'state','reconciliation_rejected',
      'rejected_by_branch',p_branch_side);
  end if;

  select exists(select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text and e.event_type='transfer.reconciliation_source_approved')
    into v_source_approved;
  select exists(select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text and e.event_type='transfer.reconciliation_destination_approved')
    into v_destination_approved;

  if v_source_approved and v_destination_approved then
    v_transit_location:=(v_submission.metadata->>'transit_location_id')::uuid;
    v_transit_custody:=(v_submission.metadata->>'transit_custody_account_id')::uuid;
    for v_item in select x.value from jsonb_array_elements(v_submission.metadata->'lines') x(value) loop
      v_line_number:=(v_item->>'line_number')::integer;
      v_writeoff:=(v_item->>'shortage_writeoff_quantity')::numeric;
      select * into v_dispatch from public.inventory_movement_lines ml
      where ml.salon_id=p_salon_id and ml.header_id=p_movement_id
        and ml.line_number=v_line_number and ml.line_action='transfer_out';
      if not found then raise exception using errcode='23503',message='inventory_transfer_dispatch_line_missing'; end if;

      update public.inventory_stock_balances b
      set quantity_on_hand=b.quantity_on_hand-v_writeoff,updated_at=clock_timestamp()
      where b.salon_id=p_salon_id and b.branch_id=v_header.source_branch_id
        and b.location_id=v_transit_location and b.custody_account_id=v_transit_custody
        and b.variant_id=v_dispatch.variant_id and b.batch_id is not distinct from v_dispatch.batch_id
        and b.stock_condition='in_transit' and b.quantity_on_hand>=v_writeoff;
      get diagnostics v_rows=row_count;
      if v_rows<>1 then raise exception using errcode='23514',message='inventory_transfer_transit_writeoff_stock_insufficient'; end if;

      v_seq:=v_seq+1;
      insert into public.inventory_movement_lines(
        salon_id,header_id,line_number,variant_id,batch_id,
        source_branch_id,source_location_id,source_custody_account_id,
        quantity,quantity_base,unit_cost_minor,line_action,source_reference,created_by
      ) values(p_salon_id,p_movement_id,100000000+v_seq,v_dispatch.variant_id,v_dispatch.batch_id,
        v_header.source_branch_id,v_transit_location,v_transit_custody,
        v_writeoff,v_writeoff,v_dispatch.unit_cost_minor,'writeoff',
        'transfer-reconciliation:'||p_movement_id::text||':line:'||v_line_number::text,v_actor);

      insert into public.inventory_quality_events(
        salon_id,branch_id,variant_id,batch_id,location_id,event_type,outcome,quantity,reason,actor_id,metadata
      ) values(p_salon_id,v_header.source_branch_id,v_dispatch.variant_id,v_dispatch.batch_id,
        v_transit_location,'inspection','fail',v_writeoff,
        btrim(v_item->>'reason'),v_actor,
        jsonb_build_object('transfer_id',p_movement_id,'line_number',v_line_number,'disposition','approved_shortage_writeoff'));
    end loop;

    insert into public.inventory_control_events(
      salon_id,branch_id,actor_id,event_type,entity_type,entity_id,correlation_id,reason,metadata
    ) values(p_salon_id,v_header.source_branch_id,v_actor,'transfer.reconciliation_posted',
      'movement_header',p_movement_id::text,p_movement_id,
      'Shortage quantities written off after dual-branch approval',
      jsonb_build_object('source_approval',true,'destination_approval',true,
        'submission_event_id',v_submission.id,'lines',v_submission.metadata->'lines'));

    update public.inventory_movement_headers
    set lifecycle_state='completed',completed_by=v_actor,completed_at=clock_timestamp()
    where salon_id=p_salon_id and id=p_movement_id;
  end if;

  return jsonb_build_object('movement_id',p_movement_id,
    'state',case when v_source_approved and v_destination_approved then 'completed' else 'awaiting_other_branch' end,
    'source_approved',v_source_approved,'destination_approved',v_destination_approved);
end
$fn$;

create or replace function public.inventory_submit_transfer_reconciliation_v1(
  p_salon_id uuid,p_movement_id uuid,p_lines jsonb,p_reason text,p_idempotency_key text
) returns jsonb language sql security invoker set search_path=''
as $fn$ select private.inventory_submit_transfer_reconciliation_v1(p_salon_id,p_movement_id,p_lines,p_reason,p_idempotency_key); $fn$;

create or replace function public.inventory_approve_transfer_reconciliation_v1(
  p_salon_id uuid,p_movement_id uuid,p_branch_side text,p_decision text,p_reason text default null
) returns jsonb language sql security invoker set search_path=''
as $fn$ select private.inventory_approve_transfer_reconciliation_v1(p_salon_id,p_movement_id,p_branch_side,p_decision,p_reason); $fn$;

revoke all on function private.inventory_submit_transfer_reconciliation_v1(uuid,uuid,jsonb,text,text)
  from public,anon,authenticated,service_role;
grant execute on function private.inventory_submit_transfer_reconciliation_v1(uuid,uuid,jsonb,text,text) to authenticated;
revoke all on function private.inventory_approve_transfer_reconciliation_v1(uuid,uuid,text,text,text)
  from public,anon,authenticated,service_role;
grant execute on function private.inventory_approve_transfer_reconciliation_v1(uuid,uuid,text,text,text) to authenticated;
revoke all on function public.inventory_submit_transfer_reconciliation_v1(uuid,uuid,jsonb,text,text)
  from public,anon,service_role;
grant execute on function public.inventory_submit_transfer_reconciliation_v1(uuid,uuid,jsonb,text,text) to authenticated;
revoke all on function public.inventory_approve_transfer_reconciliation_v1(uuid,uuid,text,text,text)
  from public,anon,service_role;
grant execute on function public.inventory_approve_transfer_reconciliation_v1(uuid,uuid,text,text,text) to authenticated;

commit;

       or length(btrim(coalesce(v_item->>'reason',''))) not between 3 and 1000 then
      raise exception using errcode='22023',message='inventory_transfer_reconciliation_line_invalid';
    end if;
    v_line_number:=(v_item->>'line_number')::integer;
    v_writeoff:=(v_item->>'shortage_writeoff_quantity')::numeric;
    select ml.quantity_base into v_dispatched
    from public.inventory_movement_lines ml
    where ml.salon_id=p_salon_id and ml.header_id=p_movement_id
      and ml.line_number=v_line_number and ml.line_action='transfer_out';
    if not found then raise exception using errcode='23503',message='inventory_transfer_dispatch_line_missing'; end if;
    select coalesce(sum(
      coalesce(nullif(x.value->>'accepted_quantity','')::numeric,0)
      +coalesce(nullif(x.value->>'damaged_quantity','')::numeric,0)
      +coalesce(nullif(x.value->>'expired_quantity','')::numeric,0)
      +coalesce(nullif(x.value->>'recalled_quantity','')::numeric,0)
    ),0) into v_received
    from public.inventory_control_events e
    cross join lateral jsonb_array_elements(e.metadata->'lines') x(value)
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text and e.event_type='transfer.receipt_recorded'
      and x.value->>'line_number'=v_line_number::text;
    if v_writeoff<>v_dispatched-v_received then
      raise exception using errcode='23514',message='inventory_transfer_writeoff_must_match_full_shortage';
    end if;
    if v_writeoff=0 then
      raise exception using errcode='22023',message='inventory_transfer_writeoff_must_be_positive';
    end if;
    if exists(select 1 from public.inventory_control_events e
      cross join lateral jsonb_array_elements(e.metadata->'lines') x(value)
      where e.salon_id=p_salon_id and e.entity_type='movement_header'
        and e.entity_id=p_movement_id::text and e.event_type='transfer.reconciliation_submitted'
        and x.value->>'line_number'=v_line_number::text) then
      raise exception using errcode='55000',message='inventory_transfer_line_already_reconciled';
    end if;
  end loop;
  if exists(select 1 from jsonb_array_elements(p_lines) x(value)
    group by x.value->>'line_number' having count(*)>1) then
    raise exception using errcode='22023',message='inventory_transfer_duplicate_reconciliation_line';
  end if;
  if (select count(*) from public.inventory_movement_lines ml
      where ml.salon_id=p_salon_id and ml.header_id=p_movement_id and ml.line_action='transfer_out'
        and ml.quantity_base > coalesce((
          select sum(coalesce(nullif(rx.value->>'accepted_quantity','')::numeric,0)
            +coalesce(nullif(rx.value->>'damaged_quantity','')::numeric,0)
            +coalesce(nullif(rx.value->>'expired_quantity','')::numeric,0)
            +coalesce(nullif(rx.value->>'recalled_quantity','')::numeric,0))
          from public.inventory_control_events re
          cross join lateral jsonb_array_elements(re.metadata->'lines') rx(value)
          where re.salon_id=p_salon_id and re.entity_type='movement_header'
            and re.entity_id=p_movement_id::text and re.event_type='transfer.receipt_recorded'
            and rx.value->>'line_number'=ml.line_number::text
        ),0)) <> jsonb_array_length(p_lines) then
    raise exception using errcode='23514',message='inventory_transfer_all_shortages_must_be_reconciled';
  end if;

  insert into public.inventory_control_events(
    salon_id,branch_id,actor_id,event_type,entity_type,entity_id,correlation_id,reason,metadata
  ) values(p_salon_id,v_header.source_branch_id,v_actor,'transfer.reconciliation_submitted',
    'movement_header',p_movement_id::text,p_movement_id,btrim(p_reason),
    jsonb_build_object('lines',p_lines,'transit_location_id',v_transit_location,
      'transit_custody_account_id',v_transit_custody,'source_branch_id',v_header.source_branch_id,
      'destination_branch_id',v_header.destination_branch_id))
  returning id into v_event_id;

  v_result:=jsonb_build_object('movement_id',p_movement_id,'state','awaiting_dual_reconciliation_approval',
    'submission_event_id',v_event_id,'line_count',v_count);
  update public.inventory_idempotency set state='completed',result=v_result,completed_at=clock_timestamp()
  where id=v_existing.id;
  return v_result;
end
$fn$;

create or replace function private.inventory_approve_transfer_reconciliation_v1(
  p_salon_id uuid,p_movement_id uuid,p_branch_side text,p_decision text,p_reason text default null
) returns jsonb
language plpgsql security definer set search_path = ''
as $fn$
declare
  v_actor uuid := (select auth.uid());
  v_header public.inventory_movement_headers%rowtype;
  v_submission public.inventory_control_events%rowtype;
  v_branch uuid;
  v_source_approved boolean;
  v_destination_approved boolean;
  v_forbidden_actor boolean;
  v_item jsonb;
  v_line_number integer;
  v_writeoff numeric(18,6);
  v_dispatch public.inventory_movement_lines%rowtype;
  v_transit_location uuid;
  v_transit_custody uuid;
  v_rows integer;
  v_seq integer:=0;
begin
  if v_actor is null or p_salon_id is null or p_movement_id is null
     or p_branch_side is null or p_branch_side not in ('source','destination')
     or p_decision is null or p_decision not in ('approve','reject')
     or (p_decision='reject' and length(btrim(coalesce(p_reason,'')))<3)
     or (p_reason is not null and length(p_reason)>1000) then
    raise exception using errcode='22023',message='inventory_transfer_reconciliation_review_invalid';
  end if;

  select * into v_header from public.inventory_movement_headers h
  where h.salon_id=p_salon_id and h.id=p_movement_id and h.movement_type='transfer'
  for update;
  if not found or v_header.lifecycle_state not in ('partially_received','reconciling') then
    raise exception using errcode='55000',message='inventory_transfer_not_reconcilable';
  end if;
  v_branch:=case when p_branch_side='source' then v_header.source_branch_id else v_header.destination_branch_id end;
  if not private.has_inventory_capability_v1(p_salon_id,v_branch,'approve_transfer') then
    raise exception using errcode='42501',message='inventory_transfer_reconciliation_forbidden';
  end if;

  select * into v_submission from public.inventory_control_events e
  where e.salon_id=p_salon_id and e.entity_type='movement_header'
    and e.entity_id=p_movement_id::text and e.event_type='transfer.reconciliation_submitted'
  order by e.occurred_at desc limit 1;
  if not found then raise exception using errcode='55000',message='inventory_transfer_reconciliation_not_submitted'; end if;

  select exists(select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text and e.actor_id=v_actor
      and e.event_type in ('transfer.requested','transfer.dispatched','transfer.receipt_recorded',
        'transfer.reconciliation_submitted')) into v_forbidden_actor;
  if v_forbidden_actor then
    raise exception using errcode='42501',message='inventory_transfer_operational_actor_cannot_reconcile';
  end if;

  if exists(select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text
      and e.event_type in ('transfer.reconciliation_source_rejected','transfer.reconciliation_destination_rejected')) then
    raise exception using errcode='55000',message='inventory_transfer_reconciliation_previously_rejected';
  end if;
  if exists(select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text
      and e.event_type=case when p_branch_side='source'
        then 'transfer.reconciliation_source_approved' else 'transfer.reconciliation_destination_approved' end) then
    raise exception using errcode='55000',message='inventory_transfer_reconciliation_side_already_reviewed';
  end if;

  if exists(select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text and e.actor_id=v_actor
      and e.event_type=case when p_branch_side='source'
        then 'transfer.reconciliation_destination_approved' else 'transfer.reconciliation_source_approved' end) then
    raise exception using errcode='42501',message='inventory_transfer_dual_reviewers_must_be_distinct';
  end if;

  insert into public.inventory_control_events(
    salon_id,branch_id,actor_id,event_type,entity_type,entity_id,correlation_id,reason,metadata
  ) values(p_salon_id,v_branch,v_actor,
    case when p_decision='approve' then 'transfer.reconciliation_'||p_branch_side||'_approved'
         else 'transfer.reconciliation_'||p_branch_side||'_rejected' end,
    'movement_header',p_movement_id::text,p_movement_id,
    coalesce(nullif(btrim(p_reason),''),'Transfer reconciliation '||p_branch_side||' '||p_decision),
    jsonb_build_object('submission_event_id',v_submission.id,'decision',p_decision));

  if p_decision='reject' then
    update public.inventory_movement_headers set lifecycle_state='reconciling'
    where salon_id=p_salon_id and id=p_movement_id;
    return jsonb_build_object('movement_id',p_movement_id,'state','reconciliation_rejected',
      'rejected_by_branch',p_branch_side);
  end if;

  select exists(select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text and e.event_type='transfer.reconciliation_source_approved')
    into v_source_approved;
  select exists(select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text and e.event_type='transfer.reconciliation_destination_approved')
    into v_destination_approved;

  if v_source_approved and v_destination_approved then
    v_transit_location:=(v_submission.metadata->>'transit_location_id')::uuid;
    v_transit_custody:=(v_submission.metadata->>'transit_custody_account_id')::uuid;
    for v_item in select x.value from jsonb_array_elements(v_submission.metadata->'lines') x(value) loop
      v_line_number:=(v_item->>'line_number')::integer;
      v_writeoff:=(v_item->>'shortage_writeoff_quantity')::numeric;
      select * into v_dispatch from public.inventory_movement_lines ml
      where ml.salon_id=p_salon_id and ml.header_id=p_movement_id
        and ml.line_number=v_line_number and ml.line_action='transfer_out';
      if not found then raise exception using errcode='23503',message='inventory_transfer_dispatch_line_missing'; end if;

      update public.inventory_stock_balances b
      set quantity_on_hand=b.quantity_on_hand-v_writeoff,updated_at=clock_timestamp()
      where b.salon_id=p_salon_id and b.branch_id=v_header.source_branch_id
        and b.location_id=v_transit_location and b.custody_account_id=v_transit_custody
        and b.variant_id=v_dispatch.variant_id and b.batch_id is not distinct from v_dispatch.batch_id
        and b.stock_condition='in_transit' and b.quantity_on_hand>=v_writeoff;
      get diagnostics v_rows=row_count;
      if v_rows<>1 then raise exception using errcode='23514',message='inventory_transfer_transit_writeoff_stock_insufficient'; end if;

      v_seq:=v_seq+1;
      insert into public.inventory_movement_lines(
        salon_id,header_id,line_number,variant_id,batch_id,
        source_branch_id,source_location_id,source_custody_account_id,
        quantity,quantity_base,unit_cost_minor,line_action,source_reference,created_by
      ) values(p_salon_id,p_movement_id,100000000+v_seq,v_dispatch.variant_id,v_dispatch.batch_id,
        v_header.source_branch_id,v_transit_location,v_transit_custody,
        v_writeoff,v_writeoff,v_dispatch.unit_cost_minor,'writeoff',
        'transfer-reconciliation:'||p_movement_id::text||':line:'||v_line_number::text,v_actor);

      insert into public.inventory_quality_events(
        salon_id,branch_id,variant_id,batch_id,location_id,event_type,outcome,quantity,reason,actor_id,metadata
      ) values(p_salon_id,v_header.source_branch_id,v_dispatch.variant_id,v_dispatch.batch_id,
        v_transit_location,'inspection','fail',v_writeoff,
        btrim(v_item->>'reason'),v_actor,
        jsonb_build_object('transfer_id',p_movement_id,'line_number',v_line_number,'disposition','approved_shortage_writeoff'));
    end loop;

    insert into public.inventory_control_events(
      salon_id,branch_id,actor_id,event_type,entity_type,entity_id,correlation_id,reason,metadata
    ) values(p_salon_id,v_header.source_branch_id,v_actor,'transfer.reconciliation_posted',
      'movement_header',p_movement_id::text,p_movement_id,
      'Shortage quantities written off after dual-branch approval',
      jsonb_build_object('source_approval',true,'destination_approval',true,
        'submission_event_id',v_submission.id,'lines',v_submission.metadata->'lines'));

    update public.inventory_movement_headers
    set lifecycle_state='completed',completed_by=v_actor,completed_at=clock_timestamp()
    where salon_id=p_salon_id and id=p_movement_id;
  end if;

  return jsonb_build_object('movement_id',p_movement_id,
    'state',case when v_source_approved and v_destination_approved then 'completed' else 'awaiting_other_branch' end,
    'source_approved',v_source_approved,'destination_approved',v_destination_approved);
end
$fn$;

create or replace function public.inventory_submit_transfer_reconciliation_v1(
  p_salon_id uuid,p_movement_id uuid,p_lines jsonb,p_reason text,p_idempotency_key text
) returns jsonb language sql security invoker set search_path=''
as $fn$ select private.inventory_submit_transfer_reconciliation_v1(p_salon_id,p_movement_id,p_lines,p_reason,p_idempotency_key); $fn$;

create or replace function public.inventory_approve_transfer_reconciliation_v1(
  p_salon_id uuid,p_movement_id uuid,p_branch_side text,p_decision text,p_reason text default null
) returns jsonb language sql security invoker set search_path=''
as $fn$ select private.inventory_approve_transfer_reconciliation_v1(p_salon_id,p_movement_id,p_branch_side,p_decision,p_reason); $fn$;

revoke all on function private.inventory_submit_transfer_reconciliation_v1(uuid,uuid,jsonb,text,text)
  from public,anon,authenticated,service_role;
grant execute on function private.inventory_submit_transfer_reconciliation_v1(uuid,uuid,jsonb,text,text) to authenticated;
revoke all on function private.inventory_approve_transfer_reconciliation_v1(uuid,uuid,text,text,text)
  from public,anon,authenticated,service_role;
grant execute on function private.inventory_approve_transfer_reconciliation_v1(uuid,uuid,text,text,text) to authenticated;
revoke all on function public.inventory_submit_transfer_reconciliation_v1(uuid,uuid,jsonb,text,text)
  from public,anon,service_role;
grant execute on function public.inventory_submit_transfer_reconciliation_v1(uuid,uuid,jsonb,text,text) to authenticated;
revoke all on function public.inventory_approve_transfer_reconciliation_v1(uuid,uuid,text,text,text)
  from public,anon,service_role;
grant execute on function public.inventory_approve_transfer_reconciliation_v1(uuid,uuid,text,text,text) to authenticated;

commit;

       or length(btrim(coalesce(v_item->>'reason',''))) not between 3 and 1000 then
      raise exception using errcode='22023',message='inventory_transfer_reconciliation_line_invalid';
    end if;
    v_line_number:=(v_item->>'line_number')::integer;
    v_writeoff:=(v_item->>'shortage_writeoff_quantity')::numeric;
    select ml.quantity_base into v_dispatched
    from public.inventory_movement_lines ml
    where ml.salon_id=p_salon_id and ml.header_id=p_movement_id
      and ml.line_number=v_line_number and ml.line_action='transfer_out';
    if not found then raise exception using errcode='23503',message='inventory_transfer_dispatch_line_missing'; end if;
    select coalesce(sum(
      coalesce(nullif(x.value->>'accepted_quantity','')::numeric,0)
      +coalesce(nullif(x.value->>'damaged_quantity','')::numeric,0)
      +coalesce(nullif(x.value->>'expired_quantity','')::numeric,0)
      +coalesce(nullif(x.value->>'recalled_quantity','')::numeric,0)
    ),0) into v_received
    from public.inventory_control_events e
    cross join lateral jsonb_array_elements(e.metadata->'lines') x(value)
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text and e.event_type='transfer.receipt_recorded'
      and x.value->>'line_number'=v_line_number::text;
    if v_writeoff<>v_dispatched-v_received then
      raise exception using errcode='23514',message='inventory_transfer_writeoff_must_match_full_shortage';
    end if;
    if v_writeoff=0 then
      raise exception using errcode='22023',message='inventory_transfer_writeoff_must_be_positive';
    end if;
    if exists(select 1 from public.inventory_control_events e
      cross join lateral jsonb_array_elements(e.metadata->'lines') x(value)
      where e.salon_id=p_salon_id and e.entity_type='movement_header'
        and e.entity_id=p_movement_id::text and e.event_type='transfer.reconciliation_submitted'
        and x.value->>'line_number'=v_line_number::text) then
      raise exception using errcode='55000',message='inventory_transfer_line_already_reconciled';
    end if;
  end loop;
  if exists(select 1 from jsonb_array_elements(p_lines) x(value)
    group by x.value->>'line_number' having count(*)>1) then
    raise exception using errcode='22023',message='inventory_transfer_duplicate_reconciliation_line';
  end if;
  if (select count(*) from public.inventory_movement_lines ml
      where ml.salon_id=p_salon_id and ml.header_id=p_movement_id and ml.line_action='transfer_out'
        and ml.quantity_base > coalesce((
          select sum(coalesce(nullif(rx.value->>'accepted_quantity','')::numeric,0)
            +coalesce(nullif(rx.value->>'damaged_quantity','')::numeric,0)
            +coalesce(nullif(rx.value->>'expired_quantity','')::numeric,0)
            +coalesce(nullif(rx.value->>'recalled_quantity','')::numeric,0))
          from public.inventory_control_events re
          cross join lateral jsonb_array_elements(re.metadata->'lines') rx(value)
          where re.salon_id=p_salon_id and re.entity_type='movement_header'
            and re.entity_id=p_movement_id::text and re.event_type='transfer.receipt_recorded'
            and rx.value->>'line_number'=ml.line_number::text
        ),0)) <> jsonb_array_length(p_lines) then
    raise exception using errcode='23514',message='inventory_transfer_all_shortages_must_be_reconciled';
  end if;

  insert into public.inventory_control_events(
    salon_id,branch_id,actor_id,event_type,entity_type,entity_id,correlation_id,reason,metadata
  ) values(p_salon_id,v_header.source_branch_id,v_actor,'transfer.reconciliation_submitted',
    'movement_header',p_movement_id::text,p_movement_id,btrim(p_reason),
    jsonb_build_object('lines',p_lines,'transit_location_id',v_transit_location,
      'transit_custody_account_id',v_transit_custody,'source_branch_id',v_header.source_branch_id,
      'destination_branch_id',v_header.destination_branch_id))
  returning id into v_event_id;

  v_result:=jsonb_build_object('movement_id',p_movement_id,'state','awaiting_dual_reconciliation_approval',
    'submission_event_id',v_event_id,'line_count',v_count);
  update public.inventory_idempotency set state='completed',result=v_result,completed_at=clock_timestamp()
  where id=v_existing.id;
  return v_result;
end
$fn$;

create or replace function private.inventory_approve_transfer_reconciliation_v1(
  p_salon_id uuid,p_movement_id uuid,p_branch_side text,p_decision text,p_reason text default null
) returns jsonb
language plpgsql security definer set search_path = ''
as $fn$
declare
  v_actor uuid := (select auth.uid());
  v_header public.inventory_movement_headers%rowtype;
  v_submission public.inventory_control_events%rowtype;
  v_branch uuid;
  v_source_approved boolean;
  v_destination_approved boolean;
  v_forbidden_actor boolean;
  v_item jsonb;
  v_line_number integer;
  v_writeoff numeric(18,6);
  v_dispatch public.inventory_movement_lines%rowtype;
  v_transit_location uuid;
  v_transit_custody uuid;
  v_rows integer;
  v_seq integer:=0;
begin
  if v_actor is null or p_salon_id is null or p_movement_id is null
     or p_branch_side is null or p_branch_side not in ('source','destination')
     or p_decision is null or p_decision not in ('approve','reject')
     or (p_decision='reject' and length(btrim(coalesce(p_reason,'')))<3)
     or (p_reason is not null and length(p_reason)>1000) then
    raise exception using errcode='22023',message='inventory_transfer_reconciliation_review_invalid';
  end if;

  select * into v_header from public.inventory_movement_headers h
  where h.salon_id=p_salon_id and h.id=p_movement_id and h.movement_type='transfer'
  for update;
  if not found or v_header.lifecycle_state not in ('partially_received','reconciling') then
    raise exception using errcode='55000',message='inventory_transfer_not_reconcilable';
  end if;
  v_branch:=case when p_branch_side='source' then v_header.source_branch_id else v_header.destination_branch_id end;
  if not private.has_inventory_capability_v1(p_salon_id,v_branch,'approve_transfer') then
    raise exception using errcode='42501',message='inventory_transfer_reconciliation_forbidden';
  end if;

  select * into v_submission from public.inventory_control_events e
  where e.salon_id=p_salon_id and e.entity_type='movement_header'
    and e.entity_id=p_movement_id::text and e.event_type='transfer.reconciliation_submitted'
  order by e.occurred_at desc limit 1;
  if not found then raise exception using errcode='55000',message='inventory_transfer_reconciliation_not_submitted'; end if;

  select exists(select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text and e.actor_id=v_actor
      and e.event_type in ('transfer.requested','transfer.dispatched','transfer.receipt_recorded',
        'transfer.reconciliation_submitted')) into v_forbidden_actor;
  if v_forbidden_actor then
    raise exception using errcode='42501',message='inventory_transfer_operational_actor_cannot_reconcile';
  end if;

  if exists(select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text
      and e.event_type in ('transfer.reconciliation_source_rejected','transfer.reconciliation_destination_rejected')) then
    raise exception using errcode='55000',message='inventory_transfer_reconciliation_previously_rejected';
  end if;
  if exists(select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text
      and e.event_type=case when p_branch_side='source'
        then 'transfer.reconciliation_source_approved' else 'transfer.reconciliation_destination_approved' end) then
    raise exception using errcode='55000',message='inventory_transfer_reconciliation_side_already_reviewed';
  end if;

  if exists(select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text and e.actor_id=v_actor
      and e.event_type=case when p_branch_side='source'
        then 'transfer.reconciliation_destination_approved' else 'transfer.reconciliation_source_approved' end) then
    raise exception using errcode='42501',message='inventory_transfer_dual_reviewers_must_be_distinct';
  end if;

  insert into public.inventory_control_events(
    salon_id,branch_id,actor_id,event_type,entity_type,entity_id,correlation_id,reason,metadata
  ) values(p_salon_id,v_branch,v_actor,
    case when p_decision='approve' then 'transfer.reconciliation_'||p_branch_side||'_approved'
         else 'transfer.reconciliation_'||p_branch_side||'_rejected' end,
    'movement_header',p_movement_id::text,p_movement_id,
    coalesce(nullif(btrim(p_reason),''),'Transfer reconciliation '||p_branch_side||' '||p_decision),
    jsonb_build_object('submission_event_id',v_submission.id,'decision',p_decision));

  if p_decision='reject' then
    update public.inventory_movement_headers set lifecycle_state='reconciling'
    where salon_id=p_salon_id and id=p_movement_id;
    return jsonb_build_object('movement_id',p_movement_id,'state','reconciliation_rejected',
      'rejected_by_branch',p_branch_side);
  end if;

  select exists(select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text and e.event_type='transfer.reconciliation_source_approved')
    into v_source_approved;
  select exists(select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text and e.event_type='transfer.reconciliation_destination_approved')
    into v_destination_approved;

  if v_source_approved and v_destination_approved then
    v_transit_location:=(v_submission.metadata->>'transit_location_id')::uuid;
    v_transit_custody:=(v_submission.metadata->>'transit_custody_account_id')::uuid;
    for v_item in select x.value from jsonb_array_elements(v_submission.metadata->'lines') x(value) loop
      v_line_number:=(v_item->>'line_number')::integer;
      v_writeoff:=(v_item->>'shortage_writeoff_quantity')::numeric;
      select * into v_dispatch from public.inventory_movement_lines ml
      where ml.salon_id=p_salon_id and ml.header_id=p_movement_id
        and ml.line_number=v_line_number and ml.line_action='transfer_out';
      if not found then raise exception using errcode='23503',message='inventory_transfer_dispatch_line_missing'; end if;

      update public.inventory_stock_balances b
      set quantity_on_hand=b.quantity_on_hand-v_writeoff,updated_at=clock_timestamp()
      where b.salon_id=p_salon_id and b.branch_id=v_header.source_branch_id
        and b.location_id=v_transit_location and b.custody_account_id=v_transit_custody
        and b.variant_id=v_dispatch.variant_id and b.batch_id is not distinct from v_dispatch.batch_id
        and b.stock_condition='in_transit' and b.quantity_on_hand>=v_writeoff;
      get diagnostics v_rows=row_count;
      if v_rows<>1 then raise exception using errcode='23514',message='inventory_transfer_transit_writeoff_stock_insufficient'; end if;

      v_seq:=v_seq+1;
      insert into public.inventory_movement_lines(
        salon_id,header_id,line_number,variant_id,batch_id,
        source_branch_id,source_location_id,source_custody_account_id,
        quantity,quantity_base,unit_cost_minor,line_action,source_reference,created_by
      ) values(p_salon_id,p_movement_id,100000000+v_seq,v_dispatch.variant_id,v_dispatch.batch_id,
        v_header.source_branch_id,v_transit_location,v_transit_custody,
        v_writeoff,v_writeoff,v_dispatch.unit_cost_minor,'writeoff',
        'transfer-reconciliation:'||p_movement_id::text||':line:'||v_line_number::text,v_actor);

      insert into public.inventory_quality_events(
        salon_id,branch_id,variant_id,batch_id,location_id,event_type,outcome,quantity,reason,actor_id,metadata
      ) values(p_salon_id,v_header.source_branch_id,v_dispatch.variant_id,v_dispatch.batch_id,
        v_transit_location,'inspection','fail',v_writeoff,
        btrim(v_item->>'reason'),v_actor,
        jsonb_build_object('transfer_id',p_movement_id,'line_number',v_line_number,'disposition','approved_shortage_writeoff'));
    end loop;

    insert into public.inventory_control_events(
      salon_id,branch_id,actor_id,event_type,entity_type,entity_id,correlation_id,reason,metadata
    ) values(p_salon_id,v_header.source_branch_id,v_actor,'transfer.reconciliation_posted',
      'movement_header',p_movement_id::text,p_movement_id,
      'Shortage quantities written off after dual-branch approval',
      jsonb_build_object('source_approval',true,'destination_approval',true,
        'submission_event_id',v_submission.id,'lines',v_submission.metadata->'lines'));

    update public.inventory_movement_headers
    set lifecycle_state='completed',completed_by=v_actor,completed_at=clock_timestamp()
    where salon_id=p_salon_id and id=p_movement_id;
  end if;

  return jsonb_build_object('movement_id',p_movement_id,
    'state',case when v_source_approved and v_destination_approved then 'completed' else 'awaiting_other_branch' end,
    'source_approved',v_source_approved,'destination_approved',v_destination_approved);
end
$fn$;

create or replace function public.inventory_submit_transfer_reconciliation_v1(
  p_salon_id uuid,p_movement_id uuid,p_lines jsonb,p_reason text,p_idempotency_key text
) returns jsonb language sql security invoker set search_path=''
as $fn$ select private.inventory_submit_transfer_reconciliation_v1(p_salon_id,p_movement_id,p_lines,p_reason,p_idempotency_key); $fn$;

create or replace function public.inventory_approve_transfer_reconciliation_v1(
  p_salon_id uuid,p_movement_id uuid,p_branch_side text,p_decision text,p_reason text default null
) returns jsonb language sql security invoker set search_path=''
as $fn$ select private.inventory_approve_transfer_reconciliation_v1(p_salon_id,p_movement_id,p_branch_side,p_decision,p_reason); $fn$;

revoke all on function private.inventory_submit_transfer_reconciliation_v1(uuid,uuid,jsonb,text,text)
  from public,anon,authenticated,service_role;
grant execute on function private.inventory_submit_transfer_reconciliation_v1(uuid,uuid,jsonb,text,text) to authenticated;
revoke all on function private.inventory_approve_transfer_reconciliation_v1(uuid,uuid,text,text,text)
  from public,anon,authenticated,service_role;
grant execute on function private.inventory_approve_transfer_reconciliation_v1(uuid,uuid,text,text,text) to authenticated;
revoke all on function public.inventory_submit_transfer_reconciliation_v1(uuid,uuid,jsonb,text,text)
  from public,anon,service_role;
grant execute on function public.inventory_submit_transfer_reconciliation_v1(uuid,uuid,jsonb,text,text) to authenticated;
revoke all on function public.inventory_approve_transfer_reconciliation_v1(uuid,uuid,text,text,text)
  from public,anon,service_role;
grant execute on function public.inventory_approve_transfer_reconciliation_v1(uuid,uuid,text,text,text) to authenticated;

commit;
