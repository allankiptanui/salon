-- Controlled inventory adjustment request/review workflow.
-- Approval records authority and audit only; stock balances are not posted here.
begin;
create or replace function private.inventory_request_adjustment_v1(
 p_salon_id uuid,p_branch_id uuid,p_reason text,p_lines jsonb,p_idempotency_key text
) returns jsonb language plpgsql security definer set search_path = '' as $fn$
declare
 v_actor uuid := (select auth.uid()); v_payload jsonb; v_digest bytea;
 v_existing public.inventory_idempotency%rowtype; v_header_id uuid; v_item jsonb;
 v_variant uuid; v_location uuid; v_custody uuid; v_quantity numeric(18,6);
 v_direction text; v_unit_cost numeric(20,6); v_line integer:=0;
 v_total numeric(30,6):=0; v_result jsonb;
begin
 if v_actor is null or p_salon_id is null or p_branch_id is null
 or length(btrim(coalesce(p_reason,'')))<3 or length(p_reason)>1000
 or p_lines is null or jsonb_typeof(p_lines)<>'array'
 or jsonb_array_length(p_lines)<1 or jsonb_array_length(p_lines)>100
 or p_idempotency_key is null or length(p_idempotency_key) not between 16 and 128 then
 raise exception using errcode='22023',message='inventory_adjustment_request_invalid'; end if;
 if not private.has_inventory_capability_v1(p_salon_id,p_branch_id,'request_adjustment') then
 raise exception using errcode='42501',message='inventory_adjustment_request_forbidden'; end if;
 v_payload:=jsonb_build_object('salon_id',p_salon_id,'branch_id',p_branch_id,'reason',btrim(p_reason),'lines',p_lines);
 v_digest:=extensions.digest(convert_to(v_payload::text,'UTF8'),'sha256');
 insert into public.inventory_idempotency(salon_id,actor_id,operation,idempotency_key,request_sha256)
 values(p_salon_id,v_actor,'request_adjustment_v1',p_idempotency_key,v_digest)
 on conflict(salon_id,actor_id,operation,idempotency_key) do nothing;
 select * into v_existing from public.inventory_idempotency i
 where i.salon_id=p_salon_id and i.actor_id=v_actor
 and i.operation='request_adjustment_v1' and i.idempotency_key=p_idempotency_key for update;
 if v_existing.request_sha256<>v_digest then
 raise exception using errcode='22000',message='inventory_idempotency_key_payload_mismatch'; end if;
 if v_existing.state='completed' then return v_existing.result; end if;
 if v_existing.state='processing' and v_existing.created_at<now()-interval '1 second' then
 raise exception using errcode='55000',message='inventory_idempotency_processing'; end if;

 insert into public.inventory_movement_headers(salon_id,branch_id,movement_type,lifecycle_state,reason,requested_by,requested_at)
 values(p_salon_id,p_branch_id,'adjustment','requested',btrim(p_reason),v_actor,clock_timestamp())
 returning id into v_header_id;
 for v_item in select value from jsonb_array_elements(p_lines) loop
  v_line:=v_line+1;
  if jsonb_typeof(v_item) is distinct from 'object' or not(v_item ?& array['variant_id','location_id','custody_account_id','quantity_base','direction']) then
   raise exception using errcode='22023',message='inventory_adjustment_line_invalid'; end if;
  v_variant:=(v_item->>'variant_id')::uuid; v_location:=(v_item->>'location_id')::uuid;
  v_custody:=(v_item->>'custody_account_id')::uuid; v_quantity:=(v_item->>'quantity_base')::numeric;
  v_direction:=v_item->>'direction';
  if v_quantity is null or v_quantity<=0 or v_direction is null or v_direction not in('increase','decrease') then
   raise exception using errcode='22023',message='inventory_adjustment_line_quantity_or_direction_invalid'; end if;
  if not exists(select 1 from public.inventory_variants v where v.salon_id=p_salon_id and v.id=v_variant and v.active) then
   raise exception using errcode='23503',message='inventory_adjustment_variant_unavailable'; end if;
  if not exists(select 1 from public.inventory_locations l where l.salon_id=p_salon_id and l.branch_id=p_branch_id and l.id=v_location and l.active) then
   raise exception using errcode='23503',message='inventory_adjustment_location_unavailable'; end if;
  if not exists(select 1 from public.inventory_custody_accounts ca where ca.salon_id=p_salon_id
   and ca.branch_id=p_branch_id and ca.id=v_custody and ca.location_id=v_location and ca.active
   and ca.account_type in('location','staff')) then
   raise exception using errcode='23503',message='inventory_adjustment_custody_unavailable'; end if;
  select coalesce((select ph.amount_minor::numeric from public.inventory_price_history ph
   where ph.salon_id=p_salon_id and ph.variant_id=v_variant and ph.price_type='purchase'
   and ph.effective_at<=now() order by ph.effective_at desc,ph.id desc limit 1),0) into v_unit_cost;
  v_total:=v_total+(v_quantity*v_unit_cost);
  insert into public.inventory_movement_lines(salon_id,header_id,line_number,variant_id,
   source_branch_id,source_location_id,source_custody_account_id,
   destination_branch_id,destination_location_id,destination_custody_account_id,
   quantity,quantity_base,unit_cost_minor,line_action,source_reference,created_by)
  values(p_salon_id,v_header_id,v_line,v_variant,
   case when v_direction='decrease' then p_branch_id end,
   case when v_direction='decrease' then v_location end,
   case when v_direction='decrease' then v_custody end,
   case when v_direction='increase' then p_branch_id end,
   case when v_direction='increase' then v_location end,
   case when v_direction='increase' then v_custody end,
   v_quantity,v_quantity,v_unit_cost,'correction','adjustment-request:'||v_header_id::text,v_actor);
 end loop;
 insert into public.inventory_control_events(salon_id,branch_id,actor_id,event_type,entity_type,entity_id,correlation_id,reason,metadata)
 values(p_salon_id,p_branch_id,v_actor,'adjustment.requested','movement_header',v_header_id::text,v_header_id,btrim(p_reason),
 jsonb_build_object('line_count',v_line,'estimated_value_minor',ceil(v_total)));
 v_result:=jsonb_build_object('movement_id',v_header_id,'state','requested','line_count',v_line,'estimated_value_minor',ceil(v_total));
 update public.inventory_idempotency set state='completed',result=v_result,completed_at=clock_timestamp() where id=v_existing.id;
 return v_result;
end $fn$;

create or replace function public.inventory_request_adjustment_v1(
 p_salon_id uuid,p_branch_id uuid,p_reason text,p_lines jsonb,p_idempotency_key text
) returns jsonb language sql security invoker set search_path = '' as $fn$
 select private.inventory_request_adjustment_v1(p_salon_id,p_branch_id,p_reason,p_lines,p_idempotency_key);
$fn$;
revoke all on function private.inventory_request_adjustment_v1(uuid,uuid,text,jsonb,text) from public,anon,authenticated,service_role;
grant execute on function private.inventory_request_adjustment_v1(uuid,uuid,text,jsonb,text) to authenticated;
revoke all on function public.inventory_request_adjustment_v1(uuid,uuid,text,jsonb,text) from public,anon,service_role;
grant execute on function public.inventory_request_adjustment_v1(uuid,uuid,text,jsonb,text) to authenticated;

create or replace function private.inventory_review_adjustment_v1(
 p_salon_id uuid,p_movement_id uuid,p_decision text,p_reason text default null
) returns jsonb language plpgsql security definer set search_path = '' as $fn$
declare
 v_actor uuid:=(select auth.uid()); v_header public.inventory_movement_headers%rowtype;
 v_amount numeric(30,6); v_amount_minor bigint; v_capability text:='approve_adjustment';
begin
 if v_actor is null or p_salon_id is null or p_movement_id is null
 or p_decision not in('approve','reject')
 or (p_decision='reject' and length(btrim(coalesce(p_reason,'')))<3)
 or (p_reason is not null and length(p_reason)>1000) then
 raise exception using errcode='22023',message='inventory_adjustment_review_invalid'; end if;
 select * into v_header from public.inventory_movement_headers h
 where h.salon_id=p_salon_id and h.id=p_movement_id and h.movement_type='adjustment' for update;
 if not found or v_header.lifecycle_state<>'requested' then
 raise exception using errcode='55000',message='inventory_adjustment_not_pending'; end if;
 if not private.has_inventory_capability_v1(p_salon_id,v_header.branch_id,v_capability) then
 raise exception using errcode='42501',message='inventory_adjustment_review_forbidden'; end if;
 if v_header.requested_by=v_actor then
 raise exception using errcode='42501',message='inventory_self_approval_forbidden'; end if;
 select coalesce(sum(l.quantity_base*coalesce(l.unit_cost_minor,0)),0) into v_amount
 from public.inventory_movement_lines l where l.salon_id=p_salon_id and l.header_id=p_movement_id;
 v_amount_minor:=ceil(v_amount)::bigint;
 if p_decision='approve' and not private.inventory_can_approve_v1(
 p_salon_id,v_header.branch_id,v_capability,v_header.requested_by,v_amount_minor) then
 raise exception using errcode='42501',message='inventory_adjustment_approval_limit_exceeded'; end if;
 if p_decision='approve' then
  update public.inventory_movement_headers set lifecycle_state='approved',approved_by=v_actor,approved_at=clock_timestamp()
  where salon_id=p_salon_id and id=p_movement_id;
 else
  update public.inventory_movement_headers set lifecycle_state='rejected' where salon_id=p_salon_id and id=p_movement_id;
 end if;
 insert into public.inventory_control_events(salon_id,branch_id,actor_id,event_type,entity_type,entity_id,correlation_id,reason,metadata)
 values(p_salon_id,v_header.branch_id,v_actor,
 case when p_decision='approve' then 'adjustment.approved' else 'adjustment.rejected' end,
 'movement_header',p_movement_id::text,p_movement_id,
 coalesce(nullif(btrim(p_reason),''),case when p_decision='approve' then 'Adjustment approved' else 'Adjustment rejected' end),
 jsonb_build_object('requester_id',v_header.requested_by,'estimated_value_minor',v_amount_minor,'decision',p_decision));
 return jsonb_build_object('movement_id',p_movement_id,'state',case when p_decision='approve' then 'approved' else 'rejected' end,
 'reviewed_by',v_actor,'estimated_value_minor',v_amount_minor);
end $fn$;
create or replace function public.inventory_review_adjustment_v1(
 p_salon_id uuid,p_movement_id uuid,p_decision text,p_reason text default null
) returns jsonb language sql security invoker set search_path = '' as $fn$
 select private.inventory_review_adjustment_v1(p_salon_id,p_movement_id,p_decision,p_reason);
$fn$;
revoke all on function private.inventory_review_adjustment_v1(uuid,uuid,text,text) from public,anon,authenticated,service_role;
grant execute on function private.inventory_review_adjustment_v1(uuid,uuid,text,text) to authenticated;
revoke all on function public.inventory_review_adjustment_v1(uuid,uuid,text,text) from public,anon,service_role;
grant execute on function public.inventory_review_adjustment_v1(uuid,uuid,text,text) to authenticated;
commit;
