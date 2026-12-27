-- Atomic supplier goods receipt capture and posting.
-- Receipt entry is authorized by receive_delivery; supplier invoices/payment
-- matching remain separate procurement controls and are not implied here.
begin;

create or replace function private.inventory_receive_delivery_v1(
  p_salon_id uuid,
  p_branch_id uuid,
  p_receiving_location_id uuid,
  p_receiving_custody_account_id uuid,
  p_supplier_reference text,
  p_reason text,
  p_lines jsonb,
  p_idempotency_key text
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_actor uuid := (select auth.uid());
  v_payload jsonb;
  v_digest bytea;
  v_existing public.inventory_idempotency%rowtype;
  v_header_id uuid;
  v_item jsonb;
  v_variant uuid;
  v_packaging uuid;
  v_batch uuid;
  v_quantity numeric(18,6);
  v_base_quantity numeric(18,6);
  v_cost numeric(20,6);
  v_batch_code text;
  v_expiry date;
  v_factor numeric(18,6);
  v_tracking text;
  v_line integer := 0;
  v_total numeric(30,6) := 0;
  v_currency char(3);
  v_result jsonb;
begin
  if v_actor is null or p_salon_id is null or p_branch_id is null
     or p_receiving_location_id is null or p_receiving_custody_account_id is null
     or length(btrim(coalesce(p_supplier_reference,''))) not between 1 and 160
     or length(btrim(coalesce(p_reason,''))) not between 3 and 1000
     or p_lines is null or jsonb_typeof(p_lines) is distinct from 'array'
     or jsonb_array_length(p_lines) not between 1 and 100
     or p_idempotency_key is null or length(p_idempotency_key) not between 16 and 128 then
    raise exception using errcode = '22023', message = 'inventory_delivery_receipt_invalid';
  end if;

  if not private.has_inventory_capability_v1(p_salon_id,p_branch_id,'receive_delivery') then
    raise exception using errcode = '42501', message = 'inventory_delivery_receive_forbidden';
  end if;

  if not exists (
    select 1
    from public.inventory_locations l
    join public.inventory_custody_accounts ca
      on ca.salon_id=l.salon_id and ca.branch_id=l.branch_id
     and ca.location_id=l.id
    where l.salon_id=p_salon_id and l.branch_id=p_branch_id
      and l.id=p_receiving_location_id and l.active
      and l.location_type in ('receiving','stockroom')
      and ca.id=p_receiving_custody_account_id and ca.active
      and ca.account_type='location'
  ) then
    raise exception using errcode = '23503', message = 'inventory_receiving_location_unavailable';
  end if;

  v_payload := jsonb_build_object(
    'salon_id',p_salon_id,'branch_id',p_branch_id,
    'location_id',p_receiving_location_id,
    'custody_account_id',p_receiving_custody_account_id,
    'supplier_reference',btrim(p_supplier_reference),
    'reason',btrim(p_reason),'lines',p_lines
  );
  v_digest := extensions.digest(convert_to(v_payload::text,'UTF8'),'sha256');

  insert into public.inventory_idempotency(
    salon_id,actor_id,operation,idempotency_key,request_sha256
  ) values (
    p_salon_id,v_actor,'receive_delivery_v1',p_idempotency_key,v_digest
  ) on conflict(salon_id,actor_id,operation,idempotency_key) do nothing;

  select * into v_existing
  from public.inventory_idempotency i
  where i.salon_id=p_salon_id and i.actor_id=v_actor
    and i.operation='receive_delivery_v1'
    and i.idempotency_key=p_idempotency_key
  for update;

  if v_existing.request_sha256 is distinct from v_digest then
    raise exception using errcode = '22000', message = 'inventory_idempotency_key_payload_mismatch';
  end if;
  if v_existing.state='completed' then return v_existing.result; end if;
  if v_existing.state='processing' and v_existing.created_at < now()-interval '1 second' then
    raise exception using errcode = '55000', message = 'inventory_idempotency_processing';
  end if;

  insert into public.inventory_movement_headers(
    salon_id,branch_id,movement_type,lifecycle_state,reference_code,reason,
    requested_by,requested_at
  ) values (
    p_salon_id,p_branch_id,'receipt','requested',btrim(p_supplier_reference),
    btrim(p_reason),v_actor,clock_timestamp()
  ) returning id into v_header_id;

  for v_item in select value from jsonb_array_elements(p_lines) loop
    v_line := v_line + 1;
    if jsonb_typeof(v_item) is distinct from 'object'
       or not (v_item ?& array['variant_id','quantity','unit_cost_minor']) then
      raise exception using errcode='22023',message='inventory_delivery_line_invalid';
    end if;

    v_variant := (v_item->>'variant_id')::uuid;
    v_quantity := (v_item->>'quantity')::numeric;
    v_cost := (v_item->>'unit_cost_minor')::numeric;
    v_packaging := nullif(v_item->>'packaging_id','')::uuid;
    v_batch_code := nullif(btrim(v_item->>'batch_code'),'');
    v_expiry := nullif(v_item->>'expires_on','')::date;

    if v_quantity is null or v_quantity <= 0 or v_cost is null or v_cost < 0 then
      raise exception using errcode='22023',message='inventory_delivery_quantity_or_cost_invalid';
    end if;

    select v.tracking_mode into v_tracking
    from public.inventory_variants v
    where v.salon_id=p_salon_id and v.id=v_variant and v.active
    for share;
    if not found then
      raise exception using errcode='23503',message='inventory_delivery_variant_unavailable';
    end if;
    if v_tracking='serial' then
      raise exception using errcode='0A000',message='inventory_serial_tracking_not_yet_supported';
    end if;
    if v_tracking='batch' and v_batch_code is null then
      raise exception using errcode='22023',message='inventory_batch_code_required';
    end if;

    if v_packaging is null then
      v_base_quantity := v_quantity;
    else
      select p.base_quantity into v_factor
      from public.inventory_packaging p
      where p.salon_id=p_salon_id and p.variant_id=v_variant
        and p.id=v_packaging and p.active
      for share;
      if not found then
        raise exception using errcode='23503',message='inventory_delivery_packaging_unavailable';
      end if;
      v_base_quantity := v_quantity * v_factor;
    end if;

    if v_base_quantity <= 0 or v_base_quantity > 999999999999.999999 then
      raise exception using errcode='22003',message='inventory_delivery_base_quantity_out_of_range';
    end if;
    if v_expiry is not null and v_expiry < current_date then
      raise exception using errcode='23514',message='inventory_delivery_expiry_in_past';
    end if;

    v_batch := null;
    if v_batch_code is not null then
      insert into public.inventory_batches(
        salon_id,variant_id,batch_code,supplier_reference,expires_on
      ) values (
        p_salon_id,v_variant,v_batch_code,btrim(p_supplier_reference),v_expiry
      ) on conflict(salon_id,variant_id,batch_code) do nothing
      returning id into v_batch;

      if v_batch is null then
        select b.id into v_batch
        from public.inventory_batches b
        where b.salon_id=p_salon_id and b.variant_id=v_variant
          and b.batch_code=v_batch_code
          and b.supplier_reference is not distinct from btrim(p_supplier_reference)
          and b.expires_on is not distinct from v_expiry
          and b.recalled_at is null
        for update;
        if not found then
          raise exception using errcode='23514',message='inventory_batch_identity_conflict';
        end if;
      end if;
    elsif v_expiry is not null then
      raise exception using errcode='22023',message='inventory_expiry_requires_batch_code';
    end if;

    insert into public.inventory_movement_lines(
      salon_id,header_id,line_number,variant_id,batch_id,
      destination_branch_id,destination_location_id,destination_custody_account_id,
      quantity,quantity_base,packaging_id,unit_cost_minor,line_action,
      source_reference,created_by
    ) values (
      p_salon_id,v_header_id,v_line,v_variant,v_batch,
      p_branch_id,p_receiving_location_id,p_receiving_custody_account_id,
      v_quantity,v_base_quantity,v_packaging,v_cost,'receive',
      btrim(p_supplier_reference),v_actor
    );

    insert into public.inventory_stock_balances(
      salon_id,branch_id,location_id,custody_account_id,variant_id,batch_id,
      stock_condition,quantity_on_hand,updated_at
    ) values (
      p_salon_id,p_branch_id,p_receiving_location_id,p_receiving_custody_account_id,
      v_variant,v_batch,
      case when v_expiry is not null and v_expiry < current_date then 'expired' else 'usable' end,
      v_base_quantity,clock_timestamp()
    )
    on conflict (
      salon_id,branch_id,location_id,custody_account_id,variant_id,
      (coalesce(batch_id,'00000000-0000-0000-0000-000000000000'::uuid)),
      stock_condition
    ) do update
    set quantity_on_hand=public.inventory_stock_balances.quantity_on_hand+excluded.quantity_on_hand,
        updated_at=clock_timestamp();

    insert into public.inventory_branch_costing as current_cost(
      salon_id,branch_id,variant_id,average_unit_cost_minor,quantity_costed,updated_at
    ) values (
      p_salon_id,p_branch_id,v_variant,v_cost,v_base_quantity,clock_timestamp()
    )
    on conflict(salon_id,branch_id,variant_id) do update
    set average_unit_cost_minor=case
          when current_cost.quantity_costed+excluded.quantity_costed>0
          then (current_cost.average_unit_cost_minor*current_cost.quantity_costed
                + excluded.average_unit_cost_minor*excluded.quantity_costed)
               /(current_cost.quantity_costed+excluded.quantity_costed)
          else current_cost.average_unit_cost_minor end,
        quantity_costed=current_cost.quantity_costed+excluded.quantity_costed,
        updated_at=clock_timestamp();

    select coalesce((
      select ph.currency from public.inventory_price_history ph
      where ph.salon_id=p_salon_id and ph.variant_id=v_variant
        and ph.price_type='purchase'
      order by ph.effective_at desc,ph.id desc limit 1
    ),'KES') into v_currency;

    insert into public.inventory_price_history(
      salon_id,variant_id,price_type,amount_minor,currency,effective_at,changed_by,reason
    ) values (
      p_salon_id,v_variant,'purchase',ceil(v_cost)::bigint,v_currency,
      clock_timestamp(),v_actor,'Supplier receipt '||btrim(p_supplier_reference)
    );

    v_total := v_total + (v_base_quantity*v_cost);
  end loop;

  update public.inventory_movement_headers
  set lifecycle_state='completed',completed_by=v_actor,
      completed_at=clock_timestamp(),posted_at=clock_timestamp()
  where salon_id=p_salon_id and id=v_header_id and posted_at is null;

  insert into public.inventory_control_events(
    salon_id,branch_id,actor_id,event_type,entity_type,entity_id,
    correlation_id,reason,metadata
  ) values (
    p_salon_id,p_branch_id,v_actor,'delivery.received','movement_header',
    v_header_id::text,v_header_id,btrim(p_reason),
    jsonb_build_object(
      'supplier_reference',btrim(p_supplier_reference),
      'line_count',v_line,
      'total_cost_minor',ceil(v_total),
      'receiving_location_id',p_receiving_location_id
    )
  );

  v_result := jsonb_build_object(
    'movement_id',v_header_id,'state','completed',
    'supplier_reference',btrim(p_supplier_reference),
    'line_count',v_line,'total_cost_minor',ceil(v_total),
    'received_by',v_actor
  );
  update public.inventory_idempotency
  set state='completed',result=v_result,completed_at=clock_timestamp()
  where id=v_existing.id;

  return v_result;
end;
$fn$;

create or replace function public.inventory_receive_delivery_v1(
  p_salon_id uuid,p_branch_id uuid,p_receiving_location_id uuid,
  p_receiving_custody_account_id uuid,p_supplier_reference text,
  p_reason text,p_lines jsonb,p_idempotency_key text
) returns jsonb
language sql security invoker set search_path = ''
as $fn$
  select private.inventory_receive_delivery_v1(
    p_salon_id,p_branch_id,p_receiving_location_id,
    p_receiving_custody_account_id,p_supplier_reference,
    p_reason,p_lines,p_idempotency_key
  );
$fn$;

revoke all on function private.inventory_receive_delivery_v1(uuid,uuid,uuid,uuid,text,text,jsonb,text)
  from public,anon,authenticated,service_role;
grant execute on function private.inventory_receive_delivery_v1(uuid,uuid,uuid,uuid,text,text,jsonb,text)
  to authenticated;
revoke all on function public.inventory_receive_delivery_v1(uuid,uuid,uuid,uuid,text,text,jsonb,text)
  from public,anon,service_role;
grant execute on function public.inventory_receive_delivery_v1(uuid,uuid,uuid,uuid,text,text,jsonb,text)
  to authenticated;

comment on function private.inventory_receive_delivery_v1(uuid,uuid,uuid,uuid,text,text,jsonb,text) is
  'Captures and atomically posts a supplier delivery into an authorized branch receiving location. Validates variants, packaging, batch traceability and costs; updates stock, branch costing and immutable purchase-price history; protects retries with actor-scoped idempotency. This does not authorize supplier payment or invoice settlement.';

commit;
