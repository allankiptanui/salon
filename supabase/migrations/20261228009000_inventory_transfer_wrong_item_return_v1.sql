-- Controlled return of identified wrong-item stock to its source branch or supplier.
-- Dispatch is a custody transfer; closure requires documented physical receipt.
begin;

alter table public.inventory_authorization_policies
  drop constraint inventory_authorization_policies_capability_check,
  add constraint inventory_authorization_policies_capability_check check (capability in (
    'view_stock','view_catalogue','manage_catalogue','receive_delivery',
    'record_retail_sale','record_staff_sale','request_stock','issue_stock',
    'receive_own_stock','record_service_consumption','request_adjustment',
    'approve_adjustment','request_transfer','approve_transfer','dispatch_transfer',
    'receive_transfer','quarantine_stock','report_quality_issue','release_quarantine',
    'writeoff_stock','view_audit_all','view_audit_own',
    'approve_wrong_item_acceptance','approve_wrong_item_return'
  ));

insert into public.inventory_authorization_policies
  (salon_id,capability,allowed_roles,manager_approval_limit_minor,owner_approval_required)
select s.id,'approve_wrong_item_return',array['owner','admin']::text[],0,true
from public.salons s
on conflict(salon_id,capability) do nothing;

create or replace function private.inventory_submit_wrong_item_return_v1(
  p_salon_id uuid,
  p_wrong_item_event_id uuid,
  p_return_target text,
  p_supplier_reference text,
  p_reason text,
  p_idempotency_key text
) returns jsonb
language plpgsql security definer set search_path=''
as $fn$
declare
  v_actor uuid := (select auth.uid());
  v_identification public.inventory_control_events%rowtype;
  v_quality public.inventory_quality_events%rowtype;
  v_existing public.inventory_idempotency%rowtype;
  v_payload jsonb;
  v_digest bytea;
  v_event uuid;
  v_result jsonb;
begin
  if v_actor is null or p_salon_id is null or p_wrong_item_event_id is null
     or p_return_target not in ('source_branch','supplier')
     or (p_return_target='supplier' and length(btrim(coalesce(p_supplier_reference,''))) not between 1 and 160)
     or (p_return_target='source_branch' and p_supplier_reference is not null)
     or length(btrim(coalesce(p_reason,''))) not between 3 and 1000
     or p_idempotency_key is null or length(p_idempotency_key) not between 16 and 128 then
    raise exception using errcode='22023',message='inventory_wrong_item_return_request_invalid';
  end if;

  select * into v_identification
  from public.inventory_control_events e
  where e.salon_id=p_salon_id and e.id=p_wrong_item_event_id
    and e.event_type='transfer.wrong_item_identified'
  for update;
  if not found then raise exception using errcode='23503',message='inventory_wrong_item_identification_missing'; end if;

  if not private.has_inventory_capability_v1(p_salon_id,v_identification.branch_id,'report_quality_issue') then
    raise exception using errcode='42501',message='inventory_wrong_item_return_request_forbidden';
  end if;

  select * into v_quality from public.inventory_quality_events q
  where q.salon_id=p_salon_id and q.id=(v_identification.metadata->>'quality_event_id')::uuid
    and q.event_type='quarantine' and q.outcome='pending'
  for update;
  if not found or v_quality.quantity is null
     or v_quality.quantity<>(v_identification.metadata->>'quantity')::numeric then
    raise exception using errcode='23514',message='inventory_wrong_item_return_quarantine_mismatch';
  end if;

  v_payload:=jsonb_build_object('wrong_item_event_id',p_wrong_item_event_id,
    'return_target',p_return_target,'supplier_reference',p_supplier_reference,'reason',btrim(p_reason));
  v_digest:=extensions.digest(convert_to(v_payload::text,'UTF8'),'sha256');

  insert into public.inventory_idempotency(salon_id,actor_id,operation,idempotency_key,request_sha256,state)
  values(p_salon_id,v_actor,'wrong_item_return_submit',p_idempotency_key,v_digest,'processing')
  on conflict(salon_id,actor_id,operation,idempotency_key) do nothing;

  select * into v_existing from public.inventory_idempotency i
  where i.salon_id=p_salon_id and i.actor_id=v_actor
    and i.operation='wrong_item_return_submit' and i.idempotency_key=p_idempotency_key
  for update;
  if v_existing.request_sha256 is distinct from v_digest then
    raise exception using errcode='22023',message='inventory_idempotency_payload_mismatch';
  end if;
  if v_existing.state='completed' then return v_existing.result; end if;

  if exists(select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id
      and e.event_type in ('transfer.wrong_item_return_submitted','transfer.wrong_item_return_dispatched','transfer.wrong_item_return_received')
      and e.metadata->>'wrong_item_event_id'=p_wrong_item_event_id::text) then
    raise exception using errcode='55000',message='inventory_wrong_item_return_already_open_or_closed';
  end if;

  insert into public.inventory_control_events(
    salon_id,branch_id,actor_id,event_type,entity_type,entity_id,correlation_id,reason,metadata
  ) values(p_salon_id,v_identification.branch_id,v_actor,'transfer.wrong_item_return_submitted',
    'wrong_item_return',v_existing.id::text,p_wrong_item_event_id,btrim(p_reason),
    v_payload||jsonb_build_object('wrong_item_event_id',p_wrong_item_event_id,
      'quality_event_id',v_quality.id,'quantity',v_quality.quantity,
      'variant_id',v_quality.variant_id,'batch_id',v_quality.batch_id,
      'quarantine_location_id',v_identification.metadata->>'quarantine_location_id',
      'quarantine_custody_account_id',v_identification.metadata->>'quarantine_custody_account_id',
      'source_branch_id',(select h.source_branch_id from public.inventory_movement_headers h
        where h.salon_id=p_salon_id and h.id=(v_identification.entity_id)::uuid),
      'destination_branch_id',v_identification.branch_id))
  returning id into v_event;

  v_result:=jsonb_build_object('request_event_id',v_event,'state','awaiting_owner_admin_review',
    'quantity',v_quality.quantity,'return_target',p_return_target);
  update public.inventory_idempotency set state='completed',result=v_result,completed_at=clock_timestamp()
  where id=v_existing.id;
  return v_result;
end
$fn$;

create or replace function private.inventory_review_dispatch_wrong_item_return_v1(
  p_salon_id uuid,
  p_request_event_id uuid,
  p_decision text,
  p_transit_location_id uuid,
  p_transporter_user_id uuid,
  p_reason text default null
) returns jsonb
language plpgsql security definer set search_path=''
as $fn$
declare
  v_actor uuid := (select auth.uid());
  v_request public.inventory_control_events%rowtype;
  v_identification public.inventory_control_events%rowtype;
  v_quality public.inventory_quality_events%rowtype;
  v_location public.inventory_locations%rowtype;
  v_source_custody public.inventory_custody_accounts%rowtype;
  v_transit_custody uuid;
  v_header uuid;
  v_branch uuid;
  v_quantity numeric(18,6);
  v_balance public.inventory_stock_balances%rowtype;
  v_rows integer;
begin
  if v_actor is null or p_salon_id is null or p_request_event_id is null
     or p_decision not in ('approve','reject')
     or (p_decision='approve' and (p_transit_location_id is null or p_transporter_user_id is null))
     or (p_reason is not null and length(p_reason)>1000) then
    raise exception using errcode='22023',message='inventory_wrong_item_return_review_invalid';
  end if;

  select * into v_request from public.inventory_control_events e
  where e.salon_id=p_salon_id and e.id=p_request_event_id
    and e.event_type='transfer.wrong_item_return_submitted'
  for update;
  if not found then raise exception using errcode='P0002',message='inventory_wrong_item_return_request_missing'; end if;
  v_branch:=v_request.branch_id;

  if v_actor=v_request.actor_id then
    raise exception using errcode='42501',message='inventory_wrong_item_return_self_review_forbidden';
  end if;
  if not private.has_inventory_capability_v1(p_salon_id,v_branch,'approve_wrong_item_return') then
    raise exception using errcode='42501',message='inventory_wrong_item_return_review_forbidden';
  end if;
  if exists(select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.entity_type='wrong_item_return'
      and e.entity_id=v_request.entity_id
      and e.event_type in ('transfer.wrong_item_return_approved','transfer.wrong_item_return_rejected','transfer.wrong_item_return_dispatched')) then
    raise exception using errcode='55000',message='inventory_wrong_item_return_already_reviewed';
  end if;

  if p_decision='reject' then
    insert into public.inventory_control_events(
      salon_id,branch_id,actor_id,event_type,entity_type,entity_id,correlation_id,reason,metadata
    ) values(p_salon_id,v_branch,v_actor,'transfer.wrong_item_return_rejected',
      'wrong_item_return',v_request.entity_id,v_request.correlation_id,
      coalesce(nullif(btrim(p_reason),''),'Wrong-item return rejected'),
      jsonb_build_object('request_event_id',v_request.id));
    return jsonb_build_object('request_event_id',v_request.id,'state','rejected');
  end if;

  if not private.inventory_can_approve_v1(
    p_salon_id,v_branch,'approve_wrong_item_return',v_request.actor_id,0
  ) then
    raise exception using errcode='42501',message='inventory_wrong_item_return_approval_threshold_not_met';
  end if;

  select * into v_identification from public.inventory_control_events e
  where e.salon_id=p_salon_id and e.id=(v_request.metadata->>'wrong_item_event_id')::uuid
    and e.event_type='transfer.wrong_item_identified'
  for update;
  if not found then raise exception using errcode='23503',message='inventory_wrong_item_identification_missing'; end if;
  select * into v_quality from public.inventory_quality_events q
  where q.salon_id=p_salon_id and q.id=(v_request.metadata->>'quality_event_id')::uuid
    and q.event_type='quarantine' and q.outcome='pending'
  for update;
  if not found or v_quality.quantity<>(v_request.metadata->>'quantity')::numeric then
    raise exception using errcode='23514',message='inventory_wrong_item_return_quantity_changed';
  end if;

  select * into v_location from public.inventory_locations l
  where l.salon_id=p_salon_id and l.branch_id=v_branch
    and l.id=p_transit_location_id and l.active;
  if not found then raise exception using errcode='23503',message='inventory_wrong_item_return_transit_location_invalid'; end if;

  select * into v_source_custody from public.inventory_custody_accounts c
  where c.salon_id=p_salon_id and c.branch_id=v_branch
    and c.id=(v_identification.metadata->>'quarantine_custody_account_id')::uuid
    and c.location_id=(v_identification.metadata->>'quarantine_location_id')::uuid
    and c.account_type='quarantine' and c.active;
  if not found then raise exception using errcode='23503',message='inventory_wrong_item_return_quarantine_custody_missing'; end if;

  select * into v_balance from public.inventory_stock_balances b
  where b.salon_id=p_salon_id and b.branch_id=v_branch
    and b.location_id=v_source_custody.location_id and b.custody_account_id=v_source_custody.id
    and b.variant_id=v_quality.variant_id and b.batch_id is not distinct from v_quality.batch_id
    and b.stock_condition='quarantined' and b.quantity_on_hand>=v_quality.quantity
  for update;
  if not found then raise exception using errcode='23514',message='inventory_wrong_item_return_quarantine_balance_insufficient'; end if;

  insert into public.inventory_custody_accounts(
    salon_id,branch_id,location_id,account_type,custodian_user_id,external_reference,active
  ) values(p_salon_id,v_branch,v_location.id,'in_transit',p_transporter_user_id,
    'wrong-item-return:'||v_request.id::text,true)
  returning id into v_transit_custody;

  insert into public.inventory_movement_headers(
    salon_id,branch_id,movement_type,lifecycle_state,parent_header_id,reason,requested_by,requested_at
  ) values(p_salon_id,v_branch,'return','draft',
    (v_identification.entity_id)::uuid,'Return identified wrong item: '||v_request.metadata->>'reason',
    v_request.actor_id,clock_timestamp())
  returning id into v_header;

  update public.inventory_stock_balances set quantity_on_hand=quantity_on_hand-v_quality.quantity,
    updated_at=clock_timestamp()
  where salon_id=p_salon_id and id=v_balance.id and quantity_on_hand>=v_quality.quantity;
  get diagnostics v_rows=row_count;
  if v_rows<>1 then raise exception using errcode='23514',message='inventory_wrong_item_return_balance_race'; end if;

  insert into public.inventory_stock_balances(
    salon_id,branch_id,location_id,custody_account_id,variant_id,batch_id,stock_condition,quantity_on_hand,updated_at
  ) values(p_salon_id,v_branch,v_location.id,v_transit_custody,v_quality.variant_id,v_quality.batch_id,
    'in_transit',v_quality.quantity,clock_timestamp());

  insert into public.inventory_movement_lines(
    salon_id,header_id,line_number,variant_id,batch_id,
    source_branch_id,source_location_id,source_custody_account_id,
    destination_branch_id,destination_location_id,destination_custody_account_id,
    quantity,quantity_base,line_action,source_reference,created_by
  ) values(p_salon_id,v_header,1,v_quality.variant_id,v_quality.batch_id,
    v_branch,v_source_custody.location_id,v_source_custody.id,
    v_branch,v_location.id,v_transit_custody,v_quality.quantity,v_quality.quantity,
    'transfer_out','wrong-item-return:'||v_request.id::text,v_actor);

  update public.inventory_movement_headers
  set lifecycle_state='dispatched',approved_by=v_actor,approved_at=clock_timestamp(),
      dispatched_by=v_actor,dispatched_at=clock_timestamp(),updated_at=clock_timestamp()
  where salon_id=p_salon_id and id=v_header;

  insert into public.inventory_control_events(
    salon_id,branch_id,actor_id,event_type,entity_type,entity_id,correlation_id,reason,metadata
  ) values(p_salon_id,v_branch,v_actor,'transfer.wrong_item_return_dispatched',
    'wrong_item_return',v_request.entity_id,v_request.correlation_id,
    coalesce(nullif(btrim(p_reason),''),'Approved and dispatched wrong-item return'),
    jsonb_build_object('request_event_id',v_request.id,'wrong_item_event_id',v_identification.id,
      'movement_id',v_header,'return_target',v_request.metadata->>'return_target',
      'supplier_reference',v_request.metadata->>'supplier_reference',
      'source_branch_id',v_request.metadata->>'source_branch_id',
      'destination_branch_id',v_branch,'transit_location_id',v_location.id,
      'transit_custody_account_id',v_transit_custody,'transporter_user_id',p_transporter_user_id,
      'quantity',v_quality.quantity,'variant_id',v_quality.variant_id,'batch_id',v_quality.batch_id));
  return jsonb_build_object('request_event_id',v_request.id,'movement_id',v_header,
    'state','dispatched_awaiting_receipt','quantity',v_quality.quantity,
    'return_target',v_request.metadata->>'return_target');
end
$fn$;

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

create or replace function public.inventory_submit_wrong_item_return_v1(
  p_salon_id uuid,p_wrong_item_event_id uuid,p_return_target text,
  p_supplier_reference text,p_reason text,p_idempotency_key text
) returns jsonb language sql security invoker set search_path=''
as $fn$ select private.inventory_submit_wrong_item_return_v1(
  p_salon_id,p_wrong_item_event_id,p_return_target,p_supplier_reference,p_reason,p_idempotency_key); $fn$;

create or replace function public.inventory_review_dispatch_wrong_item_return_v1(
  p_salon_id uuid,p_request_event_id uuid,p_decision text,
  p_transit_location_id uuid,p_transporter_user_id uuid,p_reason text default null
) returns jsonb language sql security invoker set search_path=''
as $fn$ select private.inventory_review_dispatch_wrong_item_return_v1(
  p_salon_id,p_request_event_id,p_decision,p_transit_location_id,p_transporter_user_id,p_reason); $fn$;

create or replace function public.inventory_confirm_wrong_item_return_receipt_v1(
  p_salon_id uuid,p_request_event_id uuid,p_receipt_reference text,
  p_source_quarantine_location_id uuid default null,
  p_source_quarantine_custody_account_id uuid default null,p_reason text default null
) returns jsonb language sql security invoker set search_path=''
as $fn$ select private.inventory_confirm_wrong_item_return_receipt_v1(
  p_salon_id,p_request_event_id,p_receipt_reference,
  p_source_quarantine_location_id,p_source_quarantine_custody_account_id,p_reason); $fn$;

revoke all on function private.inventory_submit_wrong_item_return_v1(uuid,uuid,text,text,text,text)
  from public,anon,authenticated,service_role;
grant execute on function private.inventory_submit_wrong_item_return_v1(uuid,uuid,text,text,text,text) to authenticated;
revoke all on function private.inventory_review_dispatch_wrong_item_return_v1(uuid,uuid,text,uuid,uuid,text)
  from public,anon,authenticated,service_role;
grant execute on function private.inventory_review_dispatch_wrong_item_return_v1(uuid,uuid,text,uuid,uuid,text) to authenticated;
revoke all on function private.inventory_confirm_wrong_item_return_receipt_v1(uuid,uuid,text,uuid,uuid,text)
  from public,anon,authenticated,service_role;
grant execute on function private.inventory_confirm_wrong_item_return_receipt_v1(uuid,uuid,text,uuid,uuid,text) to authenticated;

revoke all on function public.inventory_submit_wrong_item_return_v1(uuid,uuid,text,text,text,text)
  from public,anon,service_role;
grant execute on function public.inventory_submit_wrong_item_return_v1(uuid,uuid,text,text,text,text) to authenticated;
revoke all on function public.inventory_review_dispatch_wrong_item_return_v1(uuid,uuid,text,uuid,uuid,text)
  from public,anon,service_role;
grant execute on function public.inventory_review_dispatch_wrong_item_return_v1(uuid,uuid,text,uuid,uuid,text) to authenticated;
revoke all on function public.inventory_confirm_wrong_item_return_receipt_v1(uuid,uuid,text,uuid,uuid,text)
  from public,anon,service_role;
grant execute on function public.inventory_confirm_wrong_item_return_receipt_v1(uuid,uuid,text,uuid,uuid,text) to authenticated;

commit;
