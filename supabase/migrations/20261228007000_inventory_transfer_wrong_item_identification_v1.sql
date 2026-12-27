-- Identify wrong-item transfer observations and place them in controlled quarantine.
-- No expected SKU is substituted and no usable stock or branch costing is created.
begin;

create or replace function private.inventory_identify_transfer_wrong_item_v1(
  p_salon_id uuid,
  p_transfer_id uuid,
  p_receipt_event_id uuid,
  p_line_number integer,
  p_actual_variant_id uuid,
  p_actual_batch_id uuid,
  p_quarantine_location_id uuid,
  p_quarantine_custody_account_id uuid,
  p_reason text,
  p_idempotency_key text
) returns jsonb
language plpgsql security definer set search_path = ''
as $fn$
declare
  v_actor uuid := (select auth.uid());
  v_transfer public.inventory_movement_headers%rowtype;
  v_receipt public.inventory_control_events%rowtype;
  v_receipt_line jsonb;
  v_dispatch public.inventory_movement_lines%rowtype;
  v_variant public.inventory_variants%rowtype;
  v_batch public.inventory_batches%rowtype;
  v_existing public.inventory_idempotency%rowtype;
  v_payload jsonb;
  v_digest bytea;
  v_quantity numeric(18,6);
  v_header uuid;
  v_quality_event uuid;
  v_event uuid;
  v_result jsonb;
begin
  if v_actor is null or p_salon_id is null or p_transfer_id is null
     or p_receipt_event_id is null or p_line_number is null or p_line_number<1
     or p_actual_variant_id is null or p_quarantine_location_id is null
     or p_quarantine_custody_account_id is null
     or length(btrim(coalesce(p_reason,''))) not between 3 and 1000
     or p_idempotency_key is null or length(p_idempotency_key) not between 16 and 128 then
    raise exception using errcode='22023',message='inventory_wrong_item_identification_invalid';
  end if;

  select * into v_transfer from public.inventory_movement_headers h
  where h.salon_id=p_salon_id and h.id=p_transfer_id and h.movement_type='transfer'
  for update;
  if not found or v_transfer.lifecycle_state not in ('partially_received','reconciling','received','completed') then
    raise exception using errcode='55000',message='inventory_wrong_item_transfer_unavailable';
  end if;
  if not private.has_inventory_capability_v1(p_salon_id,v_transfer.destination_branch_id,'receive_transfer')
     or not private.has_inventory_capability_v1(p_salon_id,v_transfer.destination_branch_id,'report_quality_issue') then
    raise exception using errcode='42501',message='inventory_wrong_item_identification_forbidden';
  end if;

  select * into v_receipt from public.inventory_control_events e
  where e.salon_id=p_salon_id and e.id=p_receipt_event_id
    and e.branch_id=v_transfer.destination_branch_id
    and e.event_type='transfer.receipt_recorded'
    and e.entity_type='movement_header' and e.entity_id=p_transfer_id::text
  for update;
  if not found then
    raise exception using errcode='23503',message='inventory_wrong_item_receipt_event_missing';
  end if;

  select x.value into v_receipt_line
  from jsonb_array_elements(v_receipt.metadata->'lines') x(value)
  where (x.value->>'line_number')::integer=p_line_number;
  if v_receipt_line is null
     or coalesce((v_receipt_line->>'wrong_item_quantity')::numeric,0)<=0
     or nullif(btrim(v_receipt_line->>'wrong_item_description'),'') is null then
    raise exception using errcode='23514',message='inventory_wrong_item_observation_missing';
  end if;
  v_quantity:=(v_receipt_line->>'wrong_item_quantity')::numeric;

  select * into v_dispatch from public.inventory_movement_lines ml
  where ml.salon_id=p_salon_id and ml.header_id=p_transfer_id
    and ml.line_number=p_line_number and ml.line_action='transfer_out';
  if not found then
    raise exception using errcode='23503',message='inventory_wrong_item_dispatch_line_missing';
  end if;
  if v_dispatch.variant_id=p_actual_variant_id
     and v_dispatch.batch_id is not distinct from p_actual_batch_id then
    raise exception using errcode='22023',message='inventory_wrong_item_actual_identity_matches_expected';
  end if;

  select * into v_variant from public.inventory_variants iv
  where iv.salon_id=p_salon_id and iv.id=p_actual_variant_id and iv.active;
  if not found then
    raise exception using errcode='23503',message='inventory_wrong_item_actual_variant_unavailable';
  end if;
  if v_variant.tracking_mode='serial' then
    raise exception using errcode='0A000',message='inventory_wrong_item_serial_tracking_unsupported';
  end if;
  if v_variant.tracking_mode='batch' and p_actual_batch_id is null then
    raise exception using errcode='22023',message='inventory_wrong_item_batch_required';
  end if;

  if p_actual_batch_id is not null then
    select * into v_batch from public.inventory_batches b
    where b.salon_id=p_salon_id and b.variant_id=p_actual_variant_id
      and b.id=p_actual_batch_id;
    if not found then
      raise exception using errcode='23503',message='inventory_wrong_item_batch_variant_mismatch';
    end if;
    -- Even expired or recalled unexpected stock must be identified and isolated;
    -- quarantine is permitted, but no usable-stock release is performed here.
  end if;

  if not exists(
    select 1 from public.inventory_locations l
    join public.inventory_custody_accounts c
      on c.salon_id=l.salon_id and c.branch_id=l.branch_id and c.location_id=l.id
    where l.salon_id=p_salon_id and l.branch_id=v_transfer.destination_branch_id
      and l.id=p_quarantine_location_id and l.active and l.location_type='quarantine'
      and c.id=p_quarantine_custody_account_id and c.active and c.account_type='quarantine'
  ) then
    raise exception using errcode='23503',message='inventory_wrong_item_quarantine_endpoint_invalid';
  end if;

  v_payload:=jsonb_build_object(
    'transfer_id',p_transfer_id,'receipt_event_id',p_receipt_event_id,
    'line_number',p_line_number,'actual_variant_id',p_actual_variant_id,
    'actual_batch_id',p_actual_batch_id,'quarantine_location_id',p_quarantine_location_id,
    'quarantine_custody_account_id',p_quarantine_custody_account_id,'reason',btrim(p_reason)
  );
  v_digest:=extensions.digest(convert_to(v_payload::text,'UTF8'),'sha256');

  insert into public.inventory_idempotency(
    salon_id,actor_id,operation,idempotency_key,request_sha256,state
  ) values(p_salon_id,v_actor,'transfer_wrong_item_identify',p_idempotency_key,v_digest,'processing')
  on conflict(salon_id,actor_id,operation,idempotency_key) do nothing;

  select * into v_existing from public.inventory_idempotency i
  where i.salon_id=p_salon_id and i.actor_id=v_actor
    and i.operation='transfer_wrong_item_identify' and i.idempotency_key=p_idempotency_key
  for update;
  if v_existing.request_sha256 is distinct from v_digest then
    raise exception using errcode='22023',message='inventory_idempotency_payload_mismatch';
  end if;
  if v_existing.state='completed' then return v_existing.result; end if;

  if exists(
    select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.event_type='transfer.wrong_item_identified'
      and e.metadata->>'receipt_event_id'=p_receipt_event_id::text
      and e.metadata->>'line_number'=p_line_number::text
  ) then
    raise exception using errcode='55000',message='inventory_wrong_item_already_identified';
  end if;

  insert into public.inventory_movement_headers(
    salon_id,branch_id,movement_type,lifecycle_state,parent_header_id,reason,
    requested_by,requested_at,completed_by,completed_at,posted_at
  ) values(p_salon_id,v_transfer.destination_branch_id,'receipt','draft',p_transfer_id,
    'Quarantine identified wrong item from transfer '||p_transfer_id::text,
    v_actor,clock_timestamp(),null,null,null)
  returning id into v_header;

  insert into public.inventory_stock_balances(
    salon_id,branch_id,location_id,custody_account_id,variant_id,batch_id,
    stock_condition,quantity_on_hand,updated_at
  ) values(p_salon_id,v_transfer.destination_branch_id,p_quarantine_location_id,
    p_quarantine_custody_account_id,p_actual_variant_id,p_actual_batch_id,
    'quarantined',v_quantity,clock_timestamp())
  on conflict(
    salon_id,branch_id,location_id,custody_account_id,variant_id,
    (coalesce(batch_id,'00000000-0000-0000-0000-000000000000'::uuid)),stock_condition
  ) do update set quantity_on_hand=public.inventory_stock_balances.quantity_on_hand+excluded.quantity_on_hand,
    updated_at=clock_timestamp();

  insert into public.inventory_movement_lines(
    salon_id,header_id,line_number,variant_id,batch_id,
    destination_branch_id,destination_location_id,destination_custody_account_id,
    quantity,quantity_base,line_action,source_reference,created_by
  ) values(p_salon_id,v_header,1,p_actual_variant_id,p_actual_batch_id,
    v_transfer.destination_branch_id,p_quarantine_location_id,p_quarantine_custody_account_id,
    v_quantity,v_quantity,'quarantine',
    'wrong-item:'||p_receipt_event_id::text||':'||p_line_number::text,v_actor);

  insert into public.inventory_quality_events(
    salon_id,branch_id,variant_id,batch_id,location_id,event_type,outcome,
    quantity,reason,actor_id,metadata
  ) values(p_salon_id,v_transfer.destination_branch_id,p_actual_variant_id,p_actual_batch_id,
    p_quarantine_location_id,'quarantine','pending',v_quantity,btrim(p_reason),v_actor,
    jsonb_build_object('transfer_id',p_transfer_id,'receipt_event_id',p_receipt_event_id,
      'line_number',p_line_number,'expected_variant_id',v_dispatch.variant_id,
      'wrong_item_description',v_receipt_line->>'wrong_item_description',
      'ownership_state','unresolved','costing_state','not_recognized'))
  returning id into v_quality_event;

  update public.inventory_movement_headers
  set lifecycle_state='completed',completed_by=v_actor,completed_at=clock_timestamp(),
      posted_at=clock_timestamp(),updated_at=clock_timestamp()
  where salon_id=p_salon_id and id=v_header;

  insert into public.inventory_control_events(
    salon_id,branch_id,actor_id,event_type,entity_type,entity_id,correlation_id,reason,metadata
  ) values(p_salon_id,v_transfer.destination_branch_id,v_actor,'transfer.wrong_item_identified',
    'movement_header',p_transfer_id::text,p_transfer_id,btrim(p_reason),
    jsonb_build_object('receipt_event_id',p_receipt_event_id,'line_number',p_line_number,
      'movement_id',v_header,'quality_event_id',v_quality_event,'actual_variant_id',p_actual_variant_id,
      'actual_batch_id',p_actual_batch_id,'quantity',v_quantity,
      'quarantine_location_id',p_quarantine_location_id,
      'quarantine_custody_account_id',p_quarantine_custody_account_id,
      'ownership_state','unresolved','costing_state','not_recognized'))
  returning id into v_event;

  v_result:=jsonb_build_object('transfer_id',p_transfer_id,'movement_id',v_header,
    'quality_event_id',v_quality_event,'control_event_id',v_event,
    'actual_variant_id',p_actual_variant_id,'quantity',v_quantity,
    'state','identified_and_quarantined','ownership_state','unresolved');
  update public.inventory_idempotency set state='completed',result=v_result,completed_at=clock_timestamp()
  where id=v_existing.id;
  return v_result;
end
$fn$;

create or replace function public.inventory_identify_transfer_wrong_item_v1(
  p_salon_id uuid,p_transfer_id uuid,p_receipt_event_id uuid,p_line_number integer,
  p_actual_variant_id uuid,p_actual_batch_id uuid,p_quarantine_location_id uuid,
  p_quarantine_custody_account_id uuid,p_reason text,p_idempotency_key text
) returns jsonb language sql security invoker set search_path=''
as $fn$ select private.inventory_identify_transfer_wrong_item_v1(
  p_salon_id,p_transfer_id,p_receipt_event_id,p_line_number,p_actual_variant_id,
  p_actual_batch_id,p_quarantine_location_id,p_quarantine_custody_account_id,p_reason,p_idempotency_key
); $fn$;

revoke all on function private.inventory_identify_transfer_wrong_item_v1(uuid,uuid,uuid,integer,uuid,uuid,uuid,uuid,text,text)
  from public,anon,authenticated,service_role;
grant execute on function private.inventory_identify_transfer_wrong_item_v1(uuid,uuid,uuid,integer,uuid,uuid,uuid,uuid,text,text)
  to authenticated;
revoke all on function public.inventory_identify_transfer_wrong_item_v1(uuid,uuid,uuid,integer,uuid,uuid,uuid,uuid,text,text)
  from public,anon,service_role;
grant execute on function public.inventory_identify_transfer_wrong_item_v1(uuid,uuid,uuid,integer,uuid,uuid,uuid,uuid,text,text)
  to authenticated;

comment on function private.inventory_identify_transfer_wrong_item_v1(uuid,uuid,uuid,integer,uuid,uuid,uuid,uuid,text,text) is
  'Identifies the actual variant for a previously recorded wrong-item transfer observation and books it only into destination quarantine. Ownership and costing remain unresolved; it is not usable stock.';

commit;
