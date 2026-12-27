-- Destination-side partial receipt for dispatched inter-branch transfers.
-- Each receiving session is a child receipt movement. The transfer header and
-- dispatch lines remain immutable quantity facts; unresolved quantities stay
-- in source-branch in-transit custody until a separately authorized reconciliation.
begin;

create or replace function private.inventory_receive_transfer_v1(
  p_salon_id uuid,
  p_movement_id uuid,
  p_receiving_location_id uuid,
  p_receiving_custody_account_id uuid,
  p_quarantine_location_id uuid,
  p_quarantine_custody_account_id uuid,
  p_lines jsonb,
  p_idempotency_key text
) returns jsonb
language plpgsql security definer set search_path = ''
as $fn$
declare
  v_actor uuid := (select auth.uid());
  v_header public.inventory_movement_headers%rowtype;
  v_request_event public.inventory_control_events%rowtype;
  v_dispatch_line public.inventory_movement_lines%rowtype;
  v_existing public.inventory_idempotency%rowtype;
  v_item jsonb;
  v_bucket jsonb;
  v_receipt_details jsonb := '[]'::jsonb;
  v_payload jsonb;
  v_digest bytea;
  v_receipt_header uuid;
  v_line_number integer;
  v_variant uuid;
  v_batch uuid;
  v_transit_location uuid;
  v_transit_custody uuid;
  v_receiving_location uuid;
  v_receiving_custody uuid;
  v_accepted numeric(18,6);
  v_damaged numeric(18,6);
  v_expired numeric(18,6);
  v_recalled numeric(18,6);
  v_wrong_item_quantity numeric(18,6);
  v_received numeric(18,6);
  v_prior_received numeric(18,6);
  v_dispatched numeric(18,6);
  v_unit_cost numeric(20,6);
  v_bucket_quantity numeric(18,6);
  v_stock_condition text;
  v_quality_event text;
  v_reason text;
  v_wrong_item_description text;
  v_line_seq integer := 0;
  v_rows integer;
  v_all_received boolean := false;
  v_has_discrepancy boolean := false;
  v_total_received numeric(30,6) := 0;
  v_total_accepted numeric(30,6) := 0;
  v_total_exception numeric(30,6) := 0;
  v_result jsonb;
begin
  if v_actor is null or p_salon_id is null or p_movement_id is null
     or p_receiving_location_id is null or p_receiving_custody_account_id is null
     or p_lines is null or jsonb_typeof(p_lines) is distinct from 'array'
     or jsonb_array_length(p_lines) not between 1 and 100
     or p_idempotency_key is null
     or length(p_idempotency_key) not between 16 and 128 then
    raise exception using errcode='22023',message='inventory_transfer_receipt_invalid';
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
    p_salon_id,v_header.destination_branch_id,'receive_transfer'
  ) then
    raise exception using errcode='42501',message='inventory_transfer_receipt_forbidden';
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

  if not exists (
    select 1 from public.inventory_locations l
    join public.inventory_custody_accounts ca
      on ca.salon_id=l.salon_id and ca.branch_id=l.branch_id and ca.location_id=l.id
    where l.salon_id=p_salon_id and l.branch_id=v_header.destination_branch_id
      and l.id=p_receiving_location_id and l.active
      and l.location_type in ('receiving','stockroom')
      and ca.id=p_receiving_custody_account_id and ca.active
      and ca.account_type='location'
  ) then
    raise exception using errcode='23503',message='inventory_transfer_receiving_endpoint_unavailable';
  end if;

  if (p_quarantine_location_id is null) <> (p_quarantine_custody_account_id is null) then
    raise exception using errcode='22023',message='inventory_transfer_quarantine_endpoint_incomplete';
  end if;
  if p_quarantine_location_id is not null and not exists (
    select 1 from public.inventory_locations l
    join public.inventory_custody_accounts ca
      on ca.salon_id=l.salon_id and ca.branch_id=l.branch_id and ca.location_id=l.id
    where l.salon_id=p_salon_id and l.branch_id=v_header.destination_branch_id
      and l.id=p_quarantine_location_id and l.active
      and l.location_type='quarantine'
      and ca.id=p_quarantine_custody_account_id and ca.active
      and ca.account_type='quarantine'
  ) then
    raise exception using errcode='23503',message='inventory_transfer_quarantine_endpoint_unavailable';
  end if;

  if exists (
    select 1 from jsonb_array_elements(p_lines) x(value)
    group by x.value->>'line_number'
    having count(*)>1
  ) then
    raise exception using errcode='22023',message='inventory_transfer_duplicate_receipt_line';
  end if;

  v_payload := jsonb_build_object(
    'movement_id',p_movement_id,
    'receiving_location_id',p_receiving_location_id,
    'receiving_custody_account_id',p_receiving_custody_account_id,
    'quarantine_location_id',p_quarantine_location_id,
    'quarantine_custody_account_id',p_quarantine_custody_account_id,
    'lines',p_lines
  );
  v_digest := extensions.digest(convert_to(v_payload::text,'UTF8'),'sha256');

  insert into public.inventory_idempotency(
    salon_id,actor_id,operation,idempotency_key,request_sha256
  ) values(
    p_salon_id,v_actor,'receive_transfer_v1',p_idempotency_key,v_digest
  ) on conflict(salon_id,actor_id,operation,idempotency_key) do nothing;

  select * into v_existing
  from public.inventory_idempotency i
  where i.salon_id=p_salon_id and i.actor_id=v_actor
    and i.operation='receive_transfer_v1'
    and i.idempotency_key=p_idempotency_key
  for update;

  if v_existing.request_sha256 is distinct from v_digest then
    raise exception using errcode='22000',message='inventory_idempotency_key_payload_mismatch';
  end if;
  if v_existing.state='completed' then return v_existing.result; end if;

  if v_header.lifecycle_state not in ('dispatched','partially_received') then
    raise exception using errcode='55000',message='inventory_transfer_not_receivable';
  end if;

  insert into public.inventory_movement_headers(
    salon_id,branch_id,movement_type,lifecycle_state,parent_header_id,
    reason,requested_by,requested_at
  ) values(
    p_salon_id,v_header.destination_branch_id,'receipt','draft',p_movement_id,
    'Destination receipt for transfer '||p_movement_id::text,v_actor,clock_timestamp()
  ) returning id into v_receipt_header;

  for v_item in select x.value from jsonb_array_elements(p_lines) as x(value)
  loop
    if jsonb_typeof(v_item) is distinct from 'object'
       or not (v_item ? 'line_number')
       or (v_item->>'line_number') !~ '^[1-9][0-9]{0,8}$' then
      raise exception using errcode='22023',message='inventory_transfer_receipt_line_invalid';
    end if;

    v_line_number := (v_item->>'line_number')::integer;
    v_accepted := coalesce(nullif(v_item->>'accepted_quantity','')::numeric,0);
    v_damaged := coalesce(nullif(v_item->>'damaged_quantity','')::numeric,0);
    v_expired := coalesce(nullif(v_item->>'expired_quantity','')::numeric,0);
    v_recalled := coalesce(nullif(v_item->>'recalled_quantity','')::numeric,0);
    v_wrong_item_quantity := coalesce(nullif(v_item->>'wrong_item_quantity','')::numeric,0);
    v_reason := nullif(btrim(coalesce(v_item->>'discrepancy_reason','')),'');
    v_wrong_item_description := nullif(btrim(coalesce(v_item->>'wrong_item_description','')),'');

    if v_accepted<0 or v_damaged<0 or v_expired<0 or v_recalled<0
       or v_wrong_item_quantity<0
       or v_accepted>999999999999.999999
       or v_damaged>999999999999.999999
       or v_expired>999999999999.999999
       or v_recalled>999999999999.999999
       or v_wrong_item_quantity>999999999999.999999
       or ((v_accepted+v_damaged+v_expired+v_recalled)=0 and v_wrong_item_quantity=0) then
      raise exception using errcode='22023',message='inventory_transfer_receipt_quantity_invalid';
    end if;
    if (v_damaged+v_expired+v_recalled+v_wrong_item_quantity)>0
       and (v_reason is null or length(v_reason) not between 3 and 1000) then
      raise exception using errcode='22023',message='inventory_transfer_discrepancy_reason_required';
    end if;
    if v_wrong_item_quantity>0 and v_wrong_item_description is null then
      raise exception using errcode='22023',message='inventory_transfer_wrong_item_description_required';
    end if;

    select * into v_dispatch_line
    from public.inventory_movement_lines ml
    where ml.salon_id=p_salon_id and ml.header_id=p_movement_id
      and ml.line_number=v_line_number and ml.line_action='transfer_out';
    if not found then
      raise exception using errcode='23503',message='inventory_transfer_dispatch_line_missing';
    end if;

    v_variant := v_dispatch_line.variant_id;
    v_batch := v_dispatch_line.batch_id;
    v_dispatched := v_dispatch_line.quantity_base;
    v_unit_cost := coalesce(v_dispatch_line.unit_cost_minor,0);
    v_received := v_accepted+v_damaged+v_expired+v_recalled;

    select coalesce(sum(
      coalesce(nullif(x.value->>'accepted_quantity','')::numeric,0)
      +coalesce(nullif(x.value->>'damaged_quantity','')::numeric,0)
      +coalesce(nullif(x.value->>'expired_quantity','')::numeric,0)
      +coalesce(nullif(x.value->>'recalled_quantity','')::numeric,0)
    ),0) into v_prior_received
    from public.inventory_control_events e
    cross join lateral jsonb_array_elements(e.metadata->'lines') as x(value)
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text
      and e.event_type='transfer.receipt_recorded'
      and x.value->>'line_number'=v_line_number::text;

    if v_prior_received+v_received>v_dispatched then
      raise exception using errcode='23514',message='inventory_transfer_receipt_exceeds_outstanding';
    end if;

    if v_batch is not null then
      perform 1 from public.inventory_batches b
      where b.salon_id=p_salon_id and b.variant_id=v_variant and b.id=v_batch
      for update;
      if not found then
        raise exception using errcode='23503',message='inventory_transfer_batch_missing';
      end if;
      if exists (
        select 1 from public.inventory_batches b
        where b.salon_id=p_salon_id and b.variant_id=v_variant and b.id=v_batch
          and b.recalled_at is not null
      ) then
        if v_accepted+v_damaged+v_expired>0 or v_recalled<>v_received then
          raise exception using errcode='23514',message='inventory_recalled_batch_must_be_received_as_recalled';
        end if;
      elsif exists (
        select 1 from public.inventory_batches b
        where b.salon_id=p_salon_id and b.variant_id=v_variant and b.id=v_batch
          and b.expires_on is not null and b.expires_on<current_date
      ) then
        if v_accepted+v_damaged+v_recalled>0 or v_expired<>v_received then
          raise exception using errcode='23514',message='inventory_expired_batch_must_be_received_as_expired';
        end if;
      elsif v_expired+v_recalled>0 then
        raise exception using errcode='23514',message='inventory_batch_exception_not_applicable';
      end if;
    elsif v_expired+v_recalled>0 then
      raise exception using errcode='23514',message='inventory_batch_required_for_expiry_or_recall';
    end if;

    if v_damaged+v_expired+v_recalled>0 and p_quarantine_location_id is null then
      raise exception using errcode='23503',message='inventory_transfer_quarantine_endpoint_required';
    end if;

    if v_received>0 then
      update public.inventory_stock_balances b
      set quantity_on_hand=b.quantity_on_hand-v_received,updated_at=clock_timestamp()
      where b.salon_id=p_salon_id and b.branch_id=v_header.source_branch_id
        and b.location_id=v_transit_location and b.custody_account_id=v_transit_custody
        and b.variant_id=v_variant and b.batch_id is not distinct from v_batch
        and b.stock_condition='in_transit' and b.quantity_on_hand>=v_received;
      get diagnostics v_rows=row_count;
      if v_rows<>1 then
        raise exception using errcode='23514',message='inventory_transfer_transit_stock_insufficient';
      end if;

      for v_bucket in
        select x.value
        from jsonb_array_elements(jsonb_build_array(
          jsonb_build_object('quantity',v_accepted,'condition','usable'),
          jsonb_build_object('quantity',v_damaged,'condition','damaged'),
          jsonb_build_object('quantity',v_expired,'condition','expired'),
          jsonb_build_object('quantity',v_recalled,'condition','recalled')
        )) as x(value)
      loop
        v_bucket_quantity := (v_bucket->>'quantity')::numeric;
        if v_bucket_quantity=0 then continue; end if;
        v_stock_condition := v_bucket->>'condition';
        v_line_seq := v_line_seq+1;

        if v_stock_condition='usable' then
          v_receiving_location := p_receiving_location_id;
          v_receiving_custody := p_receiving_custody_account_id;
        else
          v_receiving_location := p_quarantine_location_id;
          v_receiving_custody := p_quarantine_custody_account_id;
        end if;

        insert into public.inventory_stock_balances(
          salon_id,branch_id,location_id,custody_account_id,variant_id,batch_id,
          stock_condition,quantity_on_hand,updated_at
        ) values(
          p_salon_id,v_header.destination_branch_id,v_receiving_location,
          v_receiving_custody,v_variant,v_batch,v_stock_condition,
          v_bucket_quantity,clock_timestamp()
        )
        on conflict(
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
        ) values(
          p_salon_id,v_receipt_header,v_line_seq,v_variant,v_batch,
          v_header.source_branch_id,v_transit_location,v_transit_custody,
          v_header.destination_branch_id,v_receiving_location,v_receiving_custody,
          v_bucket_quantity,v_bucket_quantity,v_unit_cost,'transfer_in',
          'transfer:'||p_movement_id::text||':line:'||v_line_number::text,v_actor
        );

        if v_stock_condition<>'usable' then
          v_quality_event := case v_stock_condition
            when 'damaged' then 'damage'
            when 'expired' then 'expiry'
            else 'recall' end;
          insert into public.inventory_quality_events(
            salon_id,branch_id,variant_id,batch_id,location_id,
            event_type,outcome,quantity,reason,actor_id,metadata
          ) values(
            p_salon_id,v_header.destination_branch_id,v_variant,v_batch,
            v_receiving_location,v_quality_event,'fail',v_bucket_quantity,
            coalesce(v_reason,'Transfer receipt exception'),v_actor,
            jsonb_build_object('transfer_id',p_movement_id,'request_line_number',v_line_number)
          );
          v_total_exception := v_total_exception+v_bucket_quantity;
        else
          v_total_accepted := v_total_accepted+v_bucket_quantity;
        end if;
      end loop;

      insert into public.inventory_branch_costing as current_cost(
        salon_id,branch_id,variant_id,average_unit_cost_minor,quantity_costed,updated_at
      ) values(
        p_salon_id,v_header.destination_branch_id,v_variant,v_unit_cost,v_received,clock_timestamp()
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
    end if;

    v_total_received := v_total_received+v_received;
    v_receipt_details := v_receipt_details||jsonb_build_array(jsonb_build_object(
      'line_number',v_line_number,
      'accepted_quantity',v_accepted,
      'damaged_quantity',v_damaged,
      'expired_quantity',v_expired,
      'recalled_quantity',v_recalled,
      'wrong_item_quantity',v_wrong_item_quantity,
      'wrong_item_description',v_wrong_item_description,
      'discrepancy_reason',v_reason
    ));
  end loop;

  if v_total_received=0 then
    raise exception using errcode='22023',message='inventory_transfer_receipt_requires_expected_goods';
  end if;

  update public.inventory_movement_headers
  set lifecycle_state='completed',completed_by=v_actor,
      completed_at=clock_timestamp(),posted_at=clock_timestamp()
  where salon_id=p_salon_id and id=v_receipt_header and posted_at is null;

  insert into public.inventory_control_events(
    salon_id,branch_id,actor_id,event_type,entity_type,entity_id,
    correlation_id,reason,metadata
  ) values(
    p_salon_id,v_header.destination_branch_id,v_actor,'transfer.receipt_recorded',
    'movement_header',p_movement_id::text,p_movement_id,
    'Destination receipt session for transfer '||p_movement_id::text,
    jsonb_build_object(
      'receipt_movement_id',v_receipt_header,
      'lines',v_receipt_details,
      'total_received_quantity',v_total_received,
      'total_accepted_quantity',v_total_accepted,
      'total_exception_quantity',v_total_exception
    )
  );

  select not exists (
    select 1
    from jsonb_array_elements(v_request_event.metadata->'lines')
      with ordinality as requested(value,ordinal)
    where coalesce((requested.value->>'quantity_base')::numeric,0) >
      coalesce((
        select sum(
          coalesce(nullif(received.value->>'accepted_quantity','')::numeric,0)
          +coalesce(nullif(received.value->>'damaged_quantity','')::numeric,0)
          +coalesce(nullif(received.value->>'expired_quantity','')::numeric,0)
          +coalesce(nullif(received.value->>'recalled_quantity','')::numeric,0)
        )
        from public.inventory_control_events e
        cross join lateral jsonb_array_elements(e.metadata->'lines') as received(value)
        where e.salon_id=p_salon_id and e.entity_type='movement_header'
          and e.entity_id=p_movement_id::text
          and e.event_type='transfer.receipt_recorded'
          and received.value->>'line_number'=requested.ordinal::text
      ),0)
  ) into v_all_received;

  select exists (
    select 1
    from public.inventory_control_events e
    cross join lateral jsonb_array_elements(e.metadata->'lines') as received(value)
    where e.salon_id=p_salon_id and e.entity_type='movement_header'
      and e.entity_id=p_movement_id::text
      and e.event_type='transfer.receipt_recorded'
      and (
        coalesce(nullif(received.value->>'damaged_quantity','')::numeric,0)
        +coalesce(nullif(received.value->>'expired_quantity','')::numeric,0)
        +coalesce(nullif(received.value->>'recalled_quantity','')::numeric,0)
        +coalesce(nullif(received.value->>'wrong_item_quantity','')::numeric,0)
      )>0
  ) into v_has_discrepancy;

  update public.inventory_movement_headers
  set lifecycle_state=case
    when not v_all_received then 'partially_received'
    when v_has_discrepancy then 'reconciling'
    else 'received' end
  where salon_id=p_salon_id and id=p_movement_id;

  v_result := jsonb_build_object(
    'movement_id',p_movement_id,
    'receipt_movement_id',v_receipt_header,
    'state',case
      when not v_all_received then 'partially_received'
      when v_has_discrepancy then 'reconciling'
      else 'received' end,
    'received_quantity',v_total_received,
    'accepted_quantity',v_total_accepted,
    'exception_quantity',v_total_exception,
    'all_requested_quantities_received',v_all_received
  );

  update public.inventory_idempotency
  set state='completed',result=v_result,completed_at=clock_timestamp()
  where id=v_existing.id;
  return v_result;
end
$fn$;

create or replace function public.inventory_receive_transfer_v1(
  p_salon_id uuid,p_movement_id uuid,
  p_receiving_location_id uuid,p_receiving_custody_account_id uuid,
  p_quarantine_location_id uuid,p_quarantine_custody_account_id uuid,
  p_lines jsonb,p_idempotency_key text
) returns jsonb
language sql security invoker set search_path = ''
as $fn$
  select private.inventory_receive_transfer_v1(
    p_salon_id,p_movement_id,p_receiving_location_id,p_receiving_custody_account_id,
    p_quarantine_location_id,p_quarantine_custody_account_id,p_lines,p_idempotency_key
  );
$fn$;

revoke all on function private.inventory_receive_transfer_v1(uuid,uuid,uuid,uuid,uuid,uuid,jsonb,text)
  from public,anon,authenticated,service_role;
grant execute on function private.inventory_receive_transfer_v1(uuid,uuid,uuid,uuid,uuid,uuid,jsonb,text)
  to authenticated;
revoke all on function public.inventory_receive_transfer_v1(uuid,uuid,uuid,uuid,uuid,uuid,jsonb,text)
  from public,anon,service_role;
grant execute on function public.inventory_receive_transfer_v1(uuid,uuid,uuid,uuid,uuid,uuid,jsonb,text)
  to authenticated;

comment on function private.inventory_receive_transfer_v1(uuid,uuid,uuid,uuid,uuid,uuid,jsonb,text) is
  'Records idempotent destination-side partial receipts as child receipt movements. Accepted quantities enter usable destination stock; damaged, expired and recalled quantities enter quarantine custody with quality events; wrong-item observations are audited without being silently booked as the requested variant. Outstanding quantities remain in transit for separate reconciliation.';

commit;
