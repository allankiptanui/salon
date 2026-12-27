-- Close the dispatched return movement when independent physical receipt is confirmed.
-- Forward-only correction; no existing stock or historical ledger rows are rewritten.
begin;

create or replace function private.inventory_confirm_wrong_item_return_receipt_v1(
  p_salon_id uuid,
  p_request_event_id uuid,
  p_receipt_reference text,
  p_source_quarantine_location_id uuid default null,
  p_source_quarantine_custody_account_id uuid default null,
  p_reason text default null
) returns jsonb
language plpgsql security definer set search_path=''
as $fn$
declare
  v_actor uuid := (select auth.uid());
  v_request public.inventory_control_events%rowtype;
  v_dispatch public.inventory_control_events%rowtype;
  v_quality public.inventory_quality_events%rowtype;
  v_transit public.inventory_custody_accounts%rowtype;
  v_source_branch uuid;
  v_destination_branch uuid;
  v_quantity numeric(18,6);
  v_variant uuid;
  v_batch uuid;
  v_balance public.inventory_stock_balances%rowtype;
  v_location public.inventory_locations%rowtype;
  v_custody public.inventory_custody_accounts%rowtype;
  v_header uuid;
  v_rows integer;
  v_new_quality uuid;
  v_target text;
begin
  if v_actor is null or p_salon_id is null or p_request_event_id is null
     or length(btrim(coalesce(p_receipt_reference,''))) not between 1 and 160
     or (p_reason is not null and length(p_reason)>1000) then
    raise exception using errcode='22023',message='inventory_wrong_item_return_receipt_invalid';
  end if;

  select * into v_request from public.inventory_control_events e
  where e.salon_id=p_salon_id and e.id=p_request_event_id
    and e.event_type='transfer.wrong_item_return_submitted';
  if not found then raise exception using errcode='P0002',message='inventory_wrong_item_return_request_missing'; end if;

  select * into v_dispatch from public.inventory_control_events e
  where e.salon_id=p_salon_id and e.event_type='transfer.wrong_item_return_dispatched'
    and e.entity_type='wrong_item_return' and e.entity_id=v_request.entity_id
  for update;
  if not found then raise exception using errcode='55000',message='inventory_wrong_item_return_not_dispatched'; end if;
  if v_actor=v_dispatch.actor_id or v_actor=v_request.actor_id then
    raise exception using errcode='42501',message='inventory_wrong_item_return_independent_receipt_required';
  end if;
  if exists(select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.event_type='transfer.wrong_item_return_received'
      and e.entity_type='wrong_item_return' and e.entity_id=v_request.entity_id) then
    raise exception using errcode='55000',message='inventory_wrong_item_return_already_received';
  end if;

  v_target:=v_dispatch.metadata->>'return_target';
  v_source_branch:=(v_dispatch.metadata->>'source_branch_id')::uuid;
  v_destination_branch:=(v_dispatch.metadata->>'destination_branch_id')::uuid;
  v_quantity:=(v_dispatch.metadata->>'quantity')::numeric;
  v_variant:=(v_dispatch.metadata->>'variant_id')::uuid;
  v_batch:=nullif(v_dispatch.metadata->>'batch_id','')::uuid;

  if v_target='source_branch' then
    if not private.has_inventory_capability_v1(p_salon_id,v_source_branch,'receive_transfer')
       or not private.has_inventory_capability_v1(p_salon_id,v_source_branch,'report_quality_issue') then
      raise exception using errcode='42501',message='inventory_wrong_item_return_source_receipt_forbidden';
    end if;
    if p_source_quarantine_location_id is null or p_source_quarantine_custody_account_id is null then
      raise exception using errcode='22023',message='inventory_wrong_item_return_source_quarantine_required';
    end if;
    select * into v_location from public.inventory_locations l
    where l.salon_id=p_salon_id and l.branch_id=v_source_branch
      and l.id=p_source_quarantine_location_id and l.active and l.location_type='quarantine';
    if not found then raise exception using errcode='23503',message='inventory_wrong_item_return_source_location_invalid'; end if;
    select * into v_custody from public.inventory_custody_accounts c
    where c.salon_id=p_salon_id and c.branch_id=v_source_branch
      and c.id=p_source_quarantine_custody_account_id and c.location_id=v_location.id
      and c.account_type='quarantine' and c.active;
    if not found then raise exception using errcode='23503',message='inventory_wrong_item_return_source_custody_invalid'; end if;
  else
    if not private.has_inventory_capability_v1(p_salon_id,v_destination_branch,'approve_wrong_item_return') then
      raise exception using errcode='42501',message='inventory_wrong_item_supplier_receipt_confirmation_forbidden';
    end if;
  end if;

  select * into v_transit from public.inventory_custody_accounts c
  where c.salon_id=p_salon_id and c.branch_id=v_destination_branch
    and c.id=(v_dispatch.metadata->>'transit_custody_account_id')::uuid
    and c.account_type='in_transit' and c.active
  for update;
  if not found then raise exception using errcode='23503',message='inventory_wrong_item_return_transit_custody_missing'; end if;

  select * into v_balance from public.inventory_stock_balances b
  where b.salon_id=p_salon_id and b.branch_id=v_destination_branch
    and b.location_id=v_transit.location_id and b.custody_account_id=v_transit.id
    and b.variant_id=v_variant and b.batch_id is not distinct from v_batch
    and b.stock_condition='in_transit' and b.quantity_on_hand>=v_quantity
  for update;
  if not found then raise exception using errcode='23514',message='inventory_wrong_item_return_transit_balance_insufficient'; end if;

  insert into public.inventory_movement_headers(
    salon_id,branch_id,movement_type,lifecycle_state,parent_header_id,reason,requested_by,requested_at
  ) values(p_salon_id,v_destination_branch,'return','draft',
    (v_dispatch.metadata->>'movement_id')::uuid,'Confirm wrong-item return receipt: '||p_receipt_reference,
    v_actor,clock_timestamp())
  returning id into v_header;

  update public.inventory_stock_balances set quantity_on_hand=quantity_on_hand-v_quantity,updated_at=clock_timestamp()
  where salon_id=p_salon_id and id=v_balance.id and quantity_on_hand>=v_quantity;
  get diagnostics v_rows=row_count;
  if v_rows<>1 then raise exception using errcode='23514',message='inventory_wrong_item_return_transit_race'; end if;

  if v_target='source_branch' then
    insert into public.inventory_stock_balances(
      salon_id,branch_id,location_id,custody_account_id,variant_id,batch_id,stock_condition,quantity_on_hand,updated_at
    ) values(p_salon_id,v_source_branch,v_location.id,v_custody.id,v_variant,v_batch,
      'quarantined',v_quantity,clock_timestamp())
    on conflict(salon_id,branch_id,location_id,custody_account_id,variant_id,
      (coalesce(batch_id,'00000000-0000-0000-0000-000000000000'::uuid)),stock_condition)
    do update set quantity_on_hand=public.inventory_stock_balances.quantity_on_hand+excluded.quantity_on_hand,
      updated_at=clock_timestamp();

    insert into public.inventory_movement_lines(
      salon_id,header_id,line_number,variant_id,batch_id,
      source_branch_id,source_location_id,source_custody_account_id,
      destination_branch_id,destination_location_id,destination_custody_account_id,
      quantity,quantity_base,line_action,source_reference,created_by
    ) values(p_salon_id,v_header,1,v_variant,v_batch,
      v_destination_branch,v_transit.location_id,v_transit.id,
      v_source_branch,v_location.id,v_custody.id,v_quantity,v_quantity,
      'transfer_in','wrong-item-return-receipt:'||p_receipt_reference,v_actor);

    insert into public.inventory_quality_events(
      salon_id,branch_id,variant_id,batch_id,location_id,event_type,outcome,quantity,reason,actor_id,metadata
    ) values(p_salon_id,v_source_branch,v_variant,v_batch,v_location.id,'quarantine','pending',v_quantity,
      'Wrong-item return received; source branch inspection required',v_actor,
      jsonb_build_object('return_request_event_id',v_request.id,'receipt_reference',p_receipt_reference,
        'original_quality_event_id',v_request.metadata->>'quality_event_id'))
    returning id into v_new_quality;
  else
    insert into public.inventory_movement_lines(
      salon_id,header_id,line_number,variant_id,batch_id,
      source_branch_id,source_location_id,source_custody_account_id,
      quantity,quantity_base,line_action,source_reference,created_by
    ) values(p_salon_id,v_header,1,v_variant,v_batch,
      v_destination_branch,v_transit.location_id,v_transit.id,v_quantity,v_quantity,
      'issue','supplier-return-receipt:'||p_receipt_reference,v_actor);
  end if;

  update public.inventory_movement_headers
  set lifecycle_state='completed',completed_by=v_actor,completed_at=clock_timestamp(),
      posted_at=clock_timestamp(),updated_at=clock_timestamp()
  where salon_id=p_salon_id and id=v_header;

  -- Close the original dispatch movement only after the independent physical
  -- receipt has been recorded in this same transaction.
  update public.inventory_movement_headers
  set lifecycle_state='completed',completed_by=v_actor,completed_at=clock_timestamp(),
      posted_at=clock_timestamp(),updated_at=clock_timestamp()
  where salon_id=p_salon_id
    and id=(v_dispatch.metadata->>'movement_id')::uuid
    and movement_type='return'
    and lifecycle_state='dispatched'
    and posted_at is null;
  get diagnostics v_rows=row_count;
  if v_rows<>1 then
    raise exception using errcode='55000',message='inventory_wrong_item_return_dispatch_not_open';
  end if;

  insert into public.inventory_control_events(
    salon_id,branch_id,actor_id,event_type,entity_type,entity_id,correlation_id,reason,metadata
  ) values(p_salon_id,v_destination_branch,v_actor,'transfer.wrong_item_return_received',
    'wrong_item_return',v_request.entity_id,v_request.correlation_id,
    coalesce(nullif(btrim(p_reason),''),'Physical return receipt confirmed'),
    jsonb_build_object('request_event_id',v_request.id,'dispatch_event_id',v_dispatch.id,
      'receipt_reference',p_receipt_reference,'return_target',v_target,'receipt_movement_id',v_header,
      'source_quarantine_quality_event_id',v_new_quality,'quantity',v_quantity,
      'supplier_reference',v_dispatch.metadata->>'supplier_reference'));
  return jsonb_build_object('request_event_id',v_request.id,'state','received_and_closed',
    'return_target',v_target,'quantity',v_quantity,'receipt_reference',p_receipt_reference);
end
$fn$;

commit;
