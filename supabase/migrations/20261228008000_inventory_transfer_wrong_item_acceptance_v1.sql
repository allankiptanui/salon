-- Independently approve ownership acceptance for an identified wrong-item transfer receipt.
-- The supplier invoice is evidence, not an automatic stock receipt. This workflow
-- uses its verified unit cost and releases only the exact quarantined quantity.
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
    'approve_wrong_item_acceptance'
  ));

insert into public.inventory_authorization_policies
  (salon_id,capability,allowed_roles,manager_approval_limit_minor,owner_approval_required)
select s.id,'approve_wrong_item_acceptance',array['owner','admin']::text[],0,true
from public.salons s
on conflict(salon_id,capability) do nothing;

create or replace function private.inventory_submit_wrong_item_acceptance_v1(
  p_salon_id uuid,
  p_wrong_item_event_id uuid,
  p_invoice_reference text,
  p_invoice_date date,
  p_invoice_unit_cost_minor bigint,
  p_evidence_note text,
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
  v_request_id uuid;
  v_result jsonb;
begin
  if v_actor is null or p_salon_id is null or p_wrong_item_event_id is null
     or length(btrim(coalesce(p_invoice_reference,''))) not between 1 and 160
     or p_invoice_date is null or p_invoice_date>current_date
     or p_invoice_unit_cost_minor is null or p_invoice_unit_cost_minor<0
     or length(btrim(coalesce(p_evidence_note,''))) not between 3 and 1000
     or p_idempotency_key is null or length(p_idempotency_key) not between 16 and 128 then
    raise exception using errcode='22023',message='inventory_wrong_item_acceptance_request_invalid';
  end if;

  select * into v_identification
  from public.inventory_control_events e
  where e.salon_id=p_salon_id and e.id=p_wrong_item_event_id
    and e.event_type='transfer.wrong_item_identified'
    and e.entity_type='movement_header'
  for update;
  if not found then
    raise exception using errcode='23503',message='inventory_wrong_item_identification_missing';
  end if;

  if not private.has_inventory_capability_v1(p_salon_id,v_identification.branch_id,'report_quality_issue') then
    raise exception using errcode='42501',message='inventory_wrong_item_acceptance_request_forbidden';
  end if;

  select * into v_quality
  from public.inventory_quality_events q
  where q.salon_id=p_salon_id
    and q.id=(v_identification.metadata->>'quality_event_id')::uuid
    and q.event_type='quarantine' and q.outcome='pending'
  for update;
  if not found or v_quality.quantity is null
     or v_quality.quantity<>(v_identification.metadata->>'quantity')::numeric then
    raise exception using errcode='23514',message='inventory_wrong_item_quarantine_record_mismatch';
  end if;

  v_payload:=jsonb_build_object(
    'wrong_item_event_id',p_wrong_item_event_id,
    'invoice_reference',btrim(p_invoice_reference),
    'invoice_date',p_invoice_date,
    'invoice_unit_cost_minor',p_invoice_unit_cost_minor,
    'evidence_note',btrim(p_evidence_note)
  );
  v_digest:=extensions.digest(convert_to(v_payload::text,'UTF8'),'sha256');

  insert into public.inventory_idempotency(
    salon_id,actor_id,operation,idempotency_key,request_sha256,state
  ) values(p_salon_id,v_actor,'wrong_item_acceptance_submit',p_idempotency_key,v_digest,'processing')
  on conflict(salon_id,actor_id,operation,idempotency_key) do nothing;

  select * into v_existing from public.inventory_idempotency i
  where i.salon_id=p_salon_id and i.actor_id=v_actor
    and i.operation='wrong_item_acceptance_submit'
    and i.idempotency_key=p_idempotency_key
  for update;
  if v_existing.request_sha256 is distinct from v_digest then
    raise exception using errcode='22023',message='inventory_idempotency_payload_mismatch';
  end if;
  if v_existing.state='completed' then return v_existing.result; end if;

  if exists(
    select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id
      and e.event_type in ('transfer.wrong_item_acceptance_submitted','transfer.wrong_item_acceptance_posted')
      and e.metadata->>'wrong_item_event_id'=p_wrong_item_event_id::text
  ) then
    raise exception using errcode='55000',message='inventory_wrong_item_acceptance_already_requested';
  end if;

  insert into public.inventory_control_events(
    salon_id,branch_id,actor_id,event_type,entity_type,entity_id,correlation_id,reason,metadata
  ) values(
    p_salon_id,v_identification.branch_id,v_actor,'transfer.wrong_item_acceptance_submitted',
    'wrong_item_acceptance',v_existing.id::text,p_wrong_item_event_id,
    'Request to accept identified wrong-item stock using supplier invoice evidence',
    v_payload||jsonb_build_object(
      'wrong_item_event_id',p_wrong_item_event_id,
      'quality_event_id',v_quality.id,
      'quantity',v_quality.quantity,
      'transfer_id',v_identification.entity_id
    )
  ) returning id into v_request_id;

  v_result:=jsonb_build_object('request_id',v_existing.id,'event_id',v_request_id,
    'state','awaiting_independent_review','quantity',v_quality.quantity);
  update public.inventory_idempotency set state='completed',result=v_result,completed_at=clock_timestamp()
  where id=v_existing.id;
  return v_result;
end
$fn$;

create or replace function private.inventory_review_wrong_item_acceptance_v1(
  p_salon_id uuid,
  p_request_id uuid,
  p_decision text,
  p_destination_location_id uuid default null,
  p_destination_custody_account_id uuid default null,
  p_reason text default null
) returns jsonb
language plpgsql security definer set search_path=''
as $fn$
declare
  v_actor uuid := (select auth.uid());
  v_request public.inventory_control_events%rowtype;
  v_identification public.inventory_control_events%rowtype;
  v_quality public.inventory_quality_events%rowtype;
  v_variant public.inventory_variants%rowtype;
  v_batch public.inventory_batches%rowtype;
  v_location public.inventory_locations%rowtype;
  v_custody public.inventory_custody_accounts%rowtype;
  v_balance public.inventory_stock_balances%rowtype;
  v_branch uuid;
  v_quantity numeric(18,6);
  v_unit_cost bigint;
  v_amount bigint;
  v_average numeric(20,6);
  v_costed numeric(18,6);
  v_amount numeric(30,6);
  v_header uuid;
  v_rows integer;
begin
  if v_actor is null or p_salon_id is null or p_request_id is null
     or p_decision not in ('approve','reject')
     or (p_decision='reject' and length(btrim(coalesce(p_reason,'')))<3)
     or (p_reason is not null and length(p_reason)>1000) then
    raise exception using errcode='22023',message='inventory_wrong_item_acceptance_review_invalid';
  end if;

  select * into v_request from public.inventory_control_events e
  where e.salon_id=p_salon_id and e.event_type='transfer.wrong_item_acceptance_submitted'
    and e.entity_type='wrong_item_acceptance' and e.entity_id=p_request_id::text
  for update;
  if not found then
    raise exception using errcode='P0002',message='inventory_wrong_item_acceptance_request_missing';
  end if;
  v_branch:=v_request.branch_id;

  if v_actor=v_request.actor_id then
    raise exception using errcode='42501',message='inventory_wrong_item_acceptance_self_review_forbidden';
  end if;
  if exists(
    select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.entity_type='wrong_item_acceptance'
      and e.entity_id=p_request_id::text
      and e.event_type in ('transfer.wrong_item_acceptance_approved','transfer.wrong_item_acceptance_rejected','transfer.wrong_item_acceptance_posted')
  ) then
    raise exception using errcode='55000',message='inventory_wrong_item_acceptance_already_reviewed';
  end if;
  if not private.has_inventory_capability_v1(p_salon_id,v_branch,'approve_wrong_item_acceptance') then
    raise exception using errcode='42501',message='inventory_wrong_item_acceptance_review_forbidden';
  end if;

  if p_decision='reject' then
    insert into public.inventory_control_events(
      salon_id,branch_id,actor_id,event_type,entity_type,entity_id,correlation_id,reason,metadata
    ) values(p_salon_id,v_branch,v_actor,'transfer.wrong_item_acceptance_rejected',
      'wrong_item_acceptance',p_request_id::text,v_request.correlation_id,btrim(p_reason),
      jsonb_build_object('request_event_id',v_request.id));
    return jsonb_build_object('request_id',p_request_id,'state','rejected');
  end if;

  v_amount:=ceil((v_request.metadata->>'invoice_unit_cost_minor')::numeric
    * (v_request.metadata->>'quantity')::numeric);
  if v_amount is null or v_amount<0 or v_amount>9223372036854775807::numeric then
    raise exception using errcode='22003',message='inventory_wrong_item_acceptance_value_out_of_range';
  end if;
  if not private.inventory_can_approve_v1(
    p_salon_id,v_branch,'approve_wrong_item_acceptance',v_request.actor_id,v_amount::bigint
  ) then
    raise exception using errcode='42501',message='inventory_wrong_item_acceptance_approval_threshold_not_met';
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
  if not found then raise exception using errcode='23503',message='inventory_wrong_item_quarantine_event_missing'; end if;

  v_quantity:=v_quality.quantity;
  if v_quantity is null or v_quantity<>(v_identification.metadata->>'quantity')::numeric then
    raise exception using errcode='23514',message='inventory_wrong_item_quantity_changed';
  end if;
  v_unit_cost:=(v_request.metadata->>'invoice_unit_cost_minor')::bigint;

  select * into v_variant from public.inventory_variants v
  where v.salon_id=p_salon_id and v.id=v_quality.variant_id and v.active
  for share;
  if not found then raise exception using errcode='23503',message='inventory_wrong_item_variant_unavailable'; end if;

  if v_quality.batch_id is not null then
    select * into v_batch from public.inventory_batches b
    where b.salon_id=p_salon_id and b.id=v_quality.batch_id
    for update;
    if not found or v_batch.recalled_at is not null
       or (v_batch.expires_on is not null and v_batch.expires_on<current_date) then
      raise exception using errcode='23514',message='inventory_wrong_item_batch_not_acceptable';
    end if;
  elsif v_variant.tracking_mode='batch' then
    raise exception using errcode='23514',message='inventory_wrong_item_batch_missing';
  end if;
  if v_variant.tracking_mode='serial' then
    raise exception using errcode='0A000',message='inventory_wrong_item_serial_tracking_unsupported';
  end if;

  if p_destination_location_id is null or p_destination_custody_account_id is null then
    raise exception using errcode='22023',message='inventory_wrong_item_acceptance_destination_required';
  end if;
  select * into v_location from public.inventory_locations l
  where l.salon_id=p_salon_id and l.branch_id=v_branch
    and l.id=p_destination_location_id and l.active
    and l.location_type in ('stockroom','retail_floor','backbar');
  if not found then raise exception using errcode='23503',message='inventory_wrong_item_acceptance_location_invalid'; end if;
  select * into v_custody from public.inventory_custody_accounts c
  where c.salon_id=p_salon_id and c.branch_id=v_branch
    and c.id=p_destination_custody_account_id and c.location_id=v_location.id
    and c.account_type='location' and c.active;
  if not found then raise exception using errcode='23503',message='inventory_wrong_item_acceptance_custody_invalid'; end if;

  select * into v_balance from public.inventory_stock_balances b
  where b.salon_id=p_salon_id and b.branch_id=v_branch
    and b.location_id=v_quality.location_id and b.variant_id=v_quality.variant_id
    and b.batch_id is not distinct from v_quality.batch_id
    and b.stock_condition='quarantined' and b.quantity_on_hand>=v_quantity
  order by b.id limit 1 for update;
  if not found then raise exception using errcode='23514',message='inventory_wrong_item_quarantine_balance_insufficient'; end if;

  insert into public.inventory_control_events(
    salon_id,branch_id,actor_id,event_type,entity_type,entity_id,correlation_id,reason,metadata
  ) values(p_salon_id,v_branch,v_actor,'transfer.wrong_item_acceptance_approved',
    'wrong_item_acceptance',p_request_id::text,v_request.correlation_id,
    coalesce(nullif(btrim(p_reason),''),'Invoice evidence verified; wrong item accepted'),
    jsonb_build_object('request_event_id',v_request.id,'invoice_reference',v_request.metadata->>'invoice_reference',
      'invoice_date',v_request.metadata->>'invoice_date','invoice_unit_cost_minor',v_unit_cost,
      'quantity',v_quantity));

  update public.inventory_stock_balances
  set quantity_on_hand=quantity_on_hand-v_quantity,updated_at=clock_timestamp()
  where salon_id=p_salon_id and id=v_balance.id and quantity_on_hand>=v_quantity;
  get diagnostics v_rows=row_count;
  if v_rows<>1 then raise exception using errcode='23514',message='inventory_wrong_item_quarantine_balance_race'; end if;

  insert into public.inventory_stock_balances(
    salon_id,branch_id,location_id,custody_account_id,variant_id,batch_id,
    stock_condition,quantity_on_hand,updated_at
  ) values(p_salon_id,v_branch,v_location.id,v_custody.id,v_quality.variant_id,v_quality.batch_id,
    'usable',v_quantity,clock_timestamp())
  on conflict(salon_id,branch_id,location_id,custody_account_id,variant_id,
    (coalesce(batch_id,'00000000-0000-0000-0000-000000000000'::uuid)),stock_condition)
  do update set quantity_on_hand=public.inventory_stock_balances.quantity_on_hand+excluded.quantity_on_hand,
    updated_at=clock_timestamp();

  insert into public.inventory_branch_costing as current_cost(
    salon_id,branch_id,variant_id,average_unit_cost_minor,quantity_costed,updated_at
  ) values(p_salon_id,v_branch,v_quality.variant_id,v_unit_cost,v_quantity,clock_timestamp())
  on conflict(salon_id,branch_id,variant_id) do update
  set average_unit_cost_minor=case
      when current_cost.quantity_costed+excluded.quantity_costed>0
      then (current_cost.average_unit_cost_minor*current_cost.quantity_costed
        + excluded.average_unit_cost_minor*excluded.quantity_costed)
        /(current_cost.quantity_costed+excluded.quantity_costed)
      else current_cost.average_unit_cost_minor end,
    quantity_costed=current_cost.quantity_costed+excluded.quantity_costed,
    updated_at=clock_timestamp();

  insert into public.inventory_price_history(
    salon_id,variant_id,price_type,amount_minor,currency,effective_at,changed_by,reason
  ) values(p_salon_id,v_quality.variant_id,'purchase',v_unit_cost,
    coalesce((select ph.currency from public.inventory_price_history ph
      where ph.salon_id=p_salon_id and ph.variant_id=v_quality.variant_id and ph.price_type='purchase'
      order by ph.effective_at desc,ph.id desc limit 1),'KES'),
    clock_timestamp(),v_actor,'Wrong-item acceptance invoice '||v_request.metadata->>'invoice_reference');

  insert into public.inventory_movement_headers(
    salon_id,branch_id,movement_type,lifecycle_state,parent_header_id,reason,
    requested_by,requested_at,completed_by,completed_at,posted_at
  ) values(p_salon_id,v_branch,'receipt','draft',
    (v_identification.entity_id)::uuid,'Accepted quarantined wrong-item stock against verified invoice',
    v_request.actor_id,clock_timestamp(),null,null,null)
  returning id into v_header;

  insert into public.inventory_movement_lines(
    salon_id,header_id,line_number,variant_id,batch_id,
    source_branch_id,source_location_id,source_custody_account_id,
    destination_branch_id,destination_location_id,destination_custody_account_id,
    quantity,quantity_base,unit_cost_minor,line_action,source_reference,created_by
  ) values(p_salon_id,v_header,1,v_quality.variant_id,v_quality.batch_id,
    v_branch,v_quality.location_id,v_balance.custody_account_id,
    v_branch,v_location.id,v_custody.id,v_quantity,v_quantity,v_unit_cost,
    'release_quarantine','wrong-item-acceptance:'||p_request_id::text,v_actor);

  insert into public.inventory_quality_events(
    salon_id,branch_id,variant_id,batch_id,location_id,event_type,outcome,quantity,reason,actor_id,metadata
  ) values(p_salon_id,v_branch,v_quality.variant_id,v_quality.batch_id,v_quality.location_id,
    'release','pass',v_quantity,'Ownership and invoice evidence independently verified',v_actor,
    jsonb_build_object('source_quality_event_id',v_quality.id,'request_id',p_request_id,
      'invoice_reference',v_request.metadata->>'invoice_reference','invoice_date',v_request.metadata->>'invoice_date',
      'invoice_unit_cost_minor',v_unit_cost));

  update public.inventory_movement_headers
  set lifecycle_state='completed',completed_by=v_actor,completed_at=clock_timestamp(),
      posted_at=clock_timestamp(),updated_at=clock_timestamp()
  where salon_id=p_salon_id and id=v_header and posted_at is null;

  insert into public.inventory_control_events(
    salon_id,branch_id,actor_id,event_type,entity_type,entity_id,correlation_id,reason,metadata
  ) values(p_salon_id,v_branch,v_actor,'transfer.wrong_item_acceptance_posted',
    'wrong_item_acceptance',p_request_id::text,v_request.correlation_id,
    'Wrong item accepted into usable destination stock at evidenced invoice cost',
    jsonb_build_object('movement_id',v_header,'quality_event_id',v_quality.id,
      'quantity',v_quantity,'invoice_reference',v_request.metadata->>'invoice_reference',
      'invoice_date',v_request.metadata->>'invoice_date','invoice_unit_cost_minor',v_unit_cost));

  return jsonb_build_object('request_id',p_request_id,'movement_id',v_header,
    'state','accepted_into_usable_stock','quantity',v_quantity,'unit_cost_minor',v_unit_cost);
end
$fn$;

create or replace function public.inventory_submit_wrong_item_acceptance_v1(
  p_salon_id uuid,p_wrong_item_event_id uuid,p_invoice_reference text,p_invoice_date date,
  p_invoice_unit_cost_minor bigint,p_evidence_note text,p_idempotency_key text
) returns jsonb language sql security invoker set search_path=''
as $fn$ select private.inventory_submit_wrong_item_acceptance_v1(
  p_salon_id,p_wrong_item_event_id,p_invoice_reference,p_invoice_date,
  p_invoice_unit_cost_minor,p_evidence_note,p_idempotency_key); $fn$;

create or replace function public.inventory_review_wrong_item_acceptance_v1(
  p_salon_id uuid,p_request_id uuid,p_decision text,
  p_destination_location_id uuid default null,p_destination_custody_account_id uuid default null,
  p_reason text default null
) returns jsonb language sql security invoker set search_path=''
as $fn$ select private.inventory_review_wrong_item_acceptance_v1(
  p_salon_id,p_request_id,p_decision,p_destination_location_id,p_destination_custody_account_id,p_reason); $fn$;

revoke all on function private.inventory_submit_wrong_item_acceptance_v1(uuid,uuid,text,date,bigint,text,text)
  from public,anon,authenticated,service_role;
grant execute on function private.inventory_submit_wrong_item_acceptance_v1(uuid,uuid,text,date,bigint,text,text)
  to authenticated;
revoke all on function private.inventory_review_wrong_item_acceptance_v1(uuid,uuid,text,uuid,uuid,text)
  from public,anon,authenticated,service_role;
grant execute on function private.inventory_review_wrong_item_acceptance_v1(uuid,uuid,text,uuid,uuid,text)
  to authenticated;
revoke all on function public.inventory_submit_wrong_item_acceptance_v1(uuid,uuid,text,date,bigint,text,text)
  from public,anon,service_role;
grant execute on function public.inventory_submit_wrong_item_acceptance_v1(uuid,uuid,text,date,bigint,text,text)
  to authenticated;
revoke all on function public.inventory_review_wrong_item_acceptance_v1(uuid,uuid,text,uuid,uuid,text)
  from public,anon,service_role;
grant execute on function public.inventory_review_wrong_item_acceptance_v1(uuid,uuid,text,uuid,uuid,text)
  to authenticated;

comment on function private.inventory_review_wrong_item_acceptance_v1(uuid,uuid,text,uuid,uuid,text) is
  'Independently approves wrong-item ownership acceptance only after invoice evidence is supplied; posts exact quarantined quantity into usable stock and branch costing at the verified supplier invoice unit cost. Expired and recalled batches remain blocked.';

commit;
