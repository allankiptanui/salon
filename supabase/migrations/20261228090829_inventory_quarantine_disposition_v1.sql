-- Controlled quarantine inspection, release and disposal.
-- A submitter cannot approve their own disposition. Stock changes occur only
-- after an independent branch-authorized reviewer approves the request.
begin;

create or replace function private.inventory_submit_quarantine_disposition_v1(
  p_salon_id uuid,
  p_branch_id uuid,
  p_lines jsonb,
  p_reason text,
  p_idempotency_key text
) returns jsonb
language plpgsql security definer set search_path = ''
as $fn$
declare
  v_actor uuid := (select auth.uid());
  v_item jsonb;
  v_quality public.inventory_quality_events%rowtype;
  v_location public.inventory_locations%rowtype;
  v_custody public.inventory_custody_accounts%rowtype;
  v_condition text;
  v_disposition text;
  v_quantity numeric(18,6);
  v_available numeric(18,6);
  v_available_count integer;
  v_prior_quantity numeric(18,6);
  v_payload jsonb;
  v_digest bytea;
  v_existing public.inventory_idempotency%rowtype;
  v_event_id uuid;
  v_count integer := 0;
  v_result jsonb;
begin
  if v_actor is null or p_salon_id is null or p_branch_id is null
     or p_lines is null or jsonb_typeof(p_lines) is distinct from 'array'
     or jsonb_array_length(p_lines) not between 1 and 100
     or length(btrim(coalesce(p_reason,''))) not between 3 and 1000
     or p_idempotency_key is null or length(p_idempotency_key) not between 16 and 128 then
    raise exception using errcode='22023',message='inventory_quarantine_request_invalid';
  end if;
  if not private.has_inventory_capability_v1(p_salon_id,p_branch_id,'report_quality_issue') then
    raise exception using errcode='42501',message='inventory_quarantine_request_forbidden';
  end if;

  v_payload:=jsonb_build_object('branch_id',p_branch_id,'lines',p_lines,'reason',btrim(p_reason));
  v_digest:=extensions.digest(convert_to(v_payload::text,'UTF8'),'sha256');
  insert into public.inventory_idempotency(
    salon_id,actor_id,operation,idempotency_key,request_sha256,state
  ) values(p_salon_id,v_actor,'quarantine_disposition_submit',p_idempotency_key,v_digest,'processing')
  on conflict(salon_id,actor_id,operation,idempotency_key) do nothing;

  select * into v_existing from public.inventory_idempotency i
  where i.salon_id=p_salon_id and i.actor_id=v_actor
    and i.operation='quarantine_disposition_submit' and i.idempotency_key=p_idempotency_key
  for update;
  if v_existing.request_sha256 is distinct from v_digest then
    raise exception using errcode='22023',message='inventory_idempotency_payload_mismatch';
  end if;
  if v_existing.state='completed' then return v_existing.result; end if;
  if exists(select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.event_type='quarantine.disposition_submitted'
      and e.metadata->>'idempotency_id'=v_existing.id::text) then
    raise exception using errcode='55000',message='inventory_quarantine_request_already_submitted';
  end if;

  for v_item in select x.value from jsonb_array_elements(p_lines) x(value) loop
    v_count:=v_count+1;
    if jsonb_typeof(v_item) is distinct from 'object'
       or coalesce(v_item->>'quality_event_id','') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
       or coalesce(v_item->>'quantity','') !~ '^(0|[1-9][0-9]*)(\.[0-9]{1,6})?$'
       or (v_item->>'quantity')::numeric<=0
       or coalesce(v_item->>'disposition','') not in ('release','dispose')
       or length(btrim(coalesce(v_item->>'inspection_outcome',''))) not between 3 and 1000
       or coalesce(v_item->>'inspection_result','') not in ('pass','fail') then
      raise exception using errcode='22023',message='inventory_quarantine_line_invalid';
    end if;
    v_quantity:=(v_item->>'quantity')::numeric;
    v_disposition:=v_item->>'disposition';

    select * into v_quality from public.inventory_quality_events q
    where q.salon_id=p_salon_id and q.branch_id=p_branch_id
      and q.id=(v_item->>'quality_event_id')::uuid
      and q.event_type in ('quarantine','damage','expiry','recall')
      and q.outcome in ('fail','pending')
    for update;
    if not found or v_quality.location_id is null then
      raise exception using errcode='23503',message='inventory_quarantine_quality_event_missing';
    end if;

    v_condition:=case v_quality.event_type
      when 'damage' then 'damaged'
      when 'expiry' then 'expired'
      when 'recall' then 'recalled'
      else 'quarantined' end;

    select count(*) into v_available_count
    from public.inventory_stock_balances b
    where b.salon_id=p_salon_id and b.branch_id=p_branch_id
      and b.location_id=v_quality.location_id and b.variant_id=v_quality.variant_id
      and b.batch_id is not distinct from v_quality.batch_id
      and b.stock_condition=v_condition and b.quantity_on_hand>=v_quantity;
    if v_available_count=0 then
      raise exception using errcode='23514',message='inventory_quarantine_quantity_exceeds_single_custody_balance';
    end if;

    -- Reserve the source quality-event quantity across already posted and still
    -- pending requests. The row lock above serializes competing submissions.
    select coalesce(sum(q.quantity),0) into v_prior_quantity
    from public.inventory_quality_events q
    where q.salon_id=p_salon_id and q.metadata->>'source_quality_event_id'=v_quality.id::text
      and q.event_type in ('release','disposal');
    select v_prior_quantity + coalesce(sum((x.value->>'quantity')::numeric),0)
      into v_prior_quantity
    from public.inventory_control_events e
    cross join lateral jsonb_array_elements(e.metadata->'lines') x(value)
    where e.salon_id=p_salon_id and e.event_type='quarantine.disposition_submitted'
      and lower(x.value->>'quality_event_id')=v_quality.id::text
      and not exists(
        select 1 from public.inventory_control_events reviewed
        where reviewed.salon_id=e.salon_id
          and reviewed.entity_type='quarantine_disposition'
          and reviewed.entity_id=e.entity_id
          and reviewed.event_type in ('quarantine.disposition_approved','quarantine.disposition_rejected')
      );
    if v_quality.quantity is null or v_prior_quantity+v_quantity>v_quality.quantity then
      raise exception using errcode='23514',message='inventory_quarantine_quality_event_quantity_exceeded';
    end if;

    if v_disposition='release' then
      if v_item->>'inspection_result'<>'pass'
         or v_condition in ('expired','recalled') then
        raise exception using errcode='23514',message='inventory_quarantine_release_blocked';
      end if;
      if v_item->>'destination_location_id' is null
         or v_item->>'destination_custody_account_id' is null then
        raise exception using errcode='22023',message='inventory_quarantine_release_destination_required';
      end if;
      select * into v_location from public.inventory_locations l
      where l.salon_id=p_salon_id and l.branch_id=p_branch_id
        and l.id=(v_item->>'destination_location_id')::uuid
        and l.active and l.location_type in ('stockroom','retail_floor','backbar');
      if not found then
        raise exception using errcode='23503',message='inventory_quarantine_release_location_invalid';
      end if;
      select * into v_custody from public.inventory_custody_accounts c
      where c.salon_id=p_salon_id and c.branch_id=p_branch_id
        and c.id=(v_item->>'destination_custody_account_id')::uuid
        and c.location_id=v_location.id and c.account_type='location' and c.active;
      if not found then
        raise exception using errcode='23503',message='inventory_quarantine_release_custody_invalid';
      end if;
    elsif v_disposition='dispose' and v_item->>'inspection_result'<>'fail' then
      raise exception using errcode='23514',message='inventory_quarantine_disposal_requires_failed_inspection';
    end if;

    if exists(select 1 from jsonb_array_elements(p_lines) x(value)
      where lower(x.value->>'quality_event_id')=v_quality.id::text
      group by lower(x.value->>'quality_event_id') having count(*)>1) then
      raise exception using errcode='22023',message='inventory_quarantine_duplicate_quality_event';
    end if;
  end loop;

  insert into public.inventory_control_events(
    salon_id,branch_id,actor_id,event_type,entity_type,entity_id,correlation_id,reason,metadata
  ) values(p_salon_id,p_branch_id,v_actor,'quarantine.disposition_submitted',
    'quarantine_disposition',v_existing.id::text,v_existing.id,btrim(p_reason),
    jsonb_build_object('idempotency_id',v_existing.id,'lines',p_lines))
  returning id into v_event_id;

  v_result:=jsonb_build_object('request_id',v_existing.id,'event_id',v_event_id,
    'state','awaiting_independent_review','line_count',v_count);
  update public.inventory_idempotency set state='completed',result=v_result,completed_at=clock_timestamp()
  where id=v_existing.id;
  return v_result;
end
$fn$;

create or replace function private.inventory_review_quarantine_disposition_v1(
  p_salon_id uuid,
  p_request_id uuid,
  p_decision text,
  p_reason text default null
) returns jsonb
language plpgsql security definer set search_path = ''
as $fn$
declare
  v_actor uuid := (select auth.uid());
  v_request public.inventory_control_events%rowtype;
  v_line jsonb;
  v_quality public.inventory_quality_events%rowtype;
  v_batch public.inventory_batches%rowtype;
  v_header uuid;
  v_seq integer:=0;
  v_branch uuid;
  v_capability text;
  v_condition text;
  v_quantity numeric(18,6);
  v_balance public.inventory_stock_balances%rowtype;
  v_rows integer;
  v_price bigint;
  v_amount bigint:=0;
  v_line_value bigint;
  v_average_cost numeric(20,6);
  v_costed_quantity numeric(18,6);
  v_reviewer uuid;
  v_result jsonb;
begin
  if v_actor is null or p_salon_id is null or p_request_id is null
     or p_decision is null or p_decision not in ('approve','reject')
     or (p_decision='reject' and length(btrim(coalesce(p_reason,'')))<3)
     or (p_reason is not null and length(p_reason)>1000) then
    raise exception using errcode='22023',message='inventory_quarantine_review_invalid';
  end if;

  select * into v_request from public.inventory_control_events e
  where e.salon_id=p_salon_id and e.event_type='quarantine.disposition_submitted'
    and e.entity_type='quarantine_disposition' and e.entity_id=p_request_id::text
  for update;
  if not found then
    raise exception using errcode='P0002',message='inventory_quarantine_request_not_found';
  end if;
  v_branch:=v_request.branch_id;
  if exists(select 1 from public.inventory_control_events e
    where e.salon_id=p_salon_id and e.entity_type='quarantine_disposition'
      and e.entity_id=p_request_id::text
      and e.event_type in ('quarantine.disposition_approved','quarantine.disposition_rejected')) then
    raise exception using errcode='55000',message='inventory_quarantine_request_already_reviewed';
  end if;
  if v_actor=v_request.actor_id then
    raise exception using errcode='42501',message='inventory_quarantine_submitter_cannot_review';
  end if;

  for v_line in select x.value from jsonb_array_elements(v_request.metadata->'lines') x(value) loop
    v_capability:=case when v_line->>'disposition'='release' then 'release_quarantine' else 'writeoff_stock' end;
    if not private.has_inventory_capability_v1(p_salon_id,v_branch,v_capability) then
      raise exception using errcode='42501',message='inventory_quarantine_review_forbidden';
    end if;
    select * into v_quality from public.inventory_quality_events q
    where q.salon_id=p_salon_id and q.id=(v_line->>'quality_event_id')::uuid;
    if not found then raise exception using errcode='23503',message='inventory_quarantine_quality_event_missing'; end if;
    select coalesce(max(ph.amount_minor),0) into v_price
    from public.inventory_price_history ph
    where ph.salon_id=p_salon_id and ph.variant_id=v_quality.variant_id
      and ph.price_type='purchase' and ph.effective_at<=clock_timestamp();
    v_line_value:=ceil((v_line->>'quantity')::numeric*v_price)::bigint;
    v_amount:=least(9223372036854775807::numeric,v_amount::numeric+v_line_value)::bigint;
  end loop;

  if p_decision='reject' then
    insert into public.inventory_control_events(
      salon_id,branch_id,actor_id,event_type,entity_type,entity_id,correlation_id,reason,metadata
    ) values(p_salon_id,v_branch,v_actor,'quarantine.disposition_rejected',
      'quarantine_disposition',p_request_id::text,p_request_id,btrim(p_reason),'{}'::jsonb);
    return jsonb_build_object('request_id',p_request_id,'state','rejected');
  end if;

  -- The salon's owner-configured approval policy is applied independently for
  -- each disposition type. A manager with zero authority fails closed.
  for v_line in select x.value from jsonb_array_elements(v_request.metadata->'lines') x(value) loop
    v_capability:=case when v_line->>'disposition'='release' then 'release_quarantine' else 'writeoff_stock' end;
    if not private.inventory_can_approve_v1(
      p_salon_id,v_branch,v_capability,v_request.actor_id,v_amount
    ) then
      raise exception using errcode='42501',message='inventory_quarantine_approval_threshold_not_met';
    end if;
  end loop;

  insert into public.inventory_control_events(
    salon_id,branch_id,actor_id,event_type,entity_type,entity_id,correlation_id,reason,metadata
  ) values(p_salon_id,v_branch,v_actor,'quarantine.disposition_approved',
    'quarantine_disposition',p_request_id::text,p_request_id,
    coalesce(nullif(btrim(p_reason),''),'Quarantine disposition approved'),
    jsonb_build_object('approved_request_event_id',v_request.id));

  insert into public.inventory_movement_headers(
    salon_id,branch_id,movement_type,lifecycle_state,reason,requested_by,requested_at,
    completed_by,completed_at,posted_at
  ) values(p_salon_id,v_branch,
    case when not exists(select 1 from jsonb_array_elements(v_request.metadata->'lines') x(value)
      where x.value->>'disposition'<>'dispose') then 'wastage' else 'adjustment' end,
    'draft','Approved quarantine release/disposal request '||p_request_id::text,
    v_request.actor_id,clock_timestamp(),null,null,null)
  returning id into v_header;

  for v_line in select x.value from jsonb_array_elements(v_request.metadata->'lines') x(value) loop
    select * into v_quality from public.inventory_quality_events q
    where q.salon_id=p_salon_id and q.id=(v_line->>'quality_event_id')::uuid;
    v_quantity:=(v_line->>'quantity')::numeric;
    v_condition:=case v_quality.event_type
      when 'damage' then 'damaged'
      when 'expiry' then 'expired'
      when 'recall' then 'recalled'
      else 'quarantined' end;

    if v_line->>'disposition'='release' then
      if v_line->>'inspection_result'<>'pass' or v_condition in ('expired','recalled') then
        raise exception using errcode='23514',message='inventory_quarantine_release_blocked';
      end if;
      if v_quality.batch_id is not null then
        select * into v_batch from public.inventory_batches b
        where b.salon_id=p_salon_id and b.id=v_quality.batch_id
        for update;
        if not found or v_batch.recalled_at is not null
           or (v_batch.expires_on is not null and v_batch.expires_on<current_date) then
          raise exception using errcode='23514',message='inventory_quarantine_batch_not_releasable';
        end if;
      end if;
    end if;

    select * into v_balance from public.inventory_stock_balances b
    where b.salon_id=p_salon_id and b.branch_id=v_branch
      and b.location_id=v_quality.location_id and b.variant_id=v_quality.variant_id
      and b.batch_id is not distinct from v_quality.batch_id
      and b.stock_condition=v_condition and b.quantity_on_hand>=v_quantity
    order by b.id
    limit 1 for update;
    if not found then
      raise exception using errcode='23514',message='inventory_quarantine_balance_insufficient';
    end if;

    update public.inventory_stock_balances
    set quantity_on_hand=quantity_on_hand-v_quantity,updated_at=clock_timestamp()
    where salon_id=p_salon_id and id=v_balance.id and quantity_on_hand>=v_quantity;
    get diagnostics v_rows=row_count;
    if v_rows<>1 then raise exception using errcode='23514',message='inventory_quarantine_balance_race'; end if;

    v_seq:=v_seq+1;
    if v_line->>'disposition'='release' then
      insert into public.inventory_stock_balances(
        salon_id,branch_id,location_id,custody_account_id,variant_id,batch_id,
        stock_condition,quantity_on_hand,updated_at
      ) values(p_salon_id,v_branch,(v_line->>'destination_location_id')::uuid,
        (v_line->>'destination_custody_account_id')::uuid,v_quality.variant_id,v_quality.batch_id,
        'usable',v_quantity,clock_timestamp())
      on conflict(
        salon_id,branch_id,location_id,custody_account_id,variant_id,
        (coalesce(batch_id,'00000000-0000-0000-0000-000000000000'::uuid)),stock_condition
      ) do update set quantity_on_hand=public.inventory_stock_balances.quantity_on_hand+excluded.quantity_on_hand,
        updated_at=clock_timestamp();

      insert into public.inventory_movement_lines(
        salon_id,header_id,line_number,variant_id,batch_id,
        source_branch_id,source_location_id,source_custody_account_id,
        destination_branch_id,destination_location_id,destination_custody_account_id,
        quantity,quantity_base,line_action,source_reference,created_by
      ) values(p_salon_id,v_header,v_seq,v_quality.variant_id,v_quality.batch_id,
        v_branch,v_quality.location_id,v_balance.custody_account_id,
        v_branch,(v_line->>'destination_location_id')::uuid,
        (v_line->>'destination_custody_account_id')::uuid,
        v_quantity,v_quantity,'release_quarantine',
        'quality-event:'||v_quality.id::text,v_actor);
      insert into public.inventory_quality_events(
        salon_id,branch_id,variant_id,batch_id,location_id,event_type,outcome,quantity,reason,actor_id,metadata
      ) values(p_salon_id,v_branch,v_quality.variant_id,v_quality.batch_id,v_quality.location_id,
        'release','pass',v_quantity,btrim(v_line->>'inspection_outcome'),v_actor,
        jsonb_build_object('request_id',p_request_id,'source_quality_event_id',v_quality.id));
    else
      -- Disposal removes costed inventory as well as physical quantity. Keep
      -- the weighted-average unit cost but reduce the branch's costed quantity.
      select c.average_unit_cost_minor,c.quantity_costed
        into v_average_cost,v_costed_quantity
      from public.inventory_branch_costing c
      where c.salon_id=p_salon_id and c.branch_id=v_branch
        and c.variant_id=v_quality.variant_id
      for update;
      if not found or v_costed_quantity<v_quantity then
        raise exception using errcode='23514',message='inventory_quarantine_disposal_costing_insufficient';
      end if;
      update public.inventory_branch_costing
      set quantity_costed=quantity_costed-v_quantity,updated_at=clock_timestamp()
      where salon_id=p_salon_id and branch_id=v_branch and variant_id=v_quality.variant_id;

      insert into public.inventory_movement_lines(
        salon_id,header_id,line_number,variant_id,batch_id,
        source_branch_id,source_location_id,source_custody_account_id,
        quantity,quantity_base,unit_cost_minor,line_action,source_reference,created_by
      ) values(p_salon_id,v_header,v_seq,v_quality.variant_id,v_quality.batch_id,
        v_branch,v_quality.location_id,v_balance.custody_account_id,
        v_quantity,v_quantity,v_average_cost,'writeoff',
        'quality-event:'||v_quality.id::text,v_actor);
      insert into public.inventory_quality_events(
        salon_id,branch_id,variant_id,batch_id,location_id,event_type,outcome,quantity,reason,actor_id,metadata
      ) values(p_salon_id,v_branch,v_quality.variant_id,v_quality.batch_id,v_quality.location_id,
        'disposal','fail',v_quantity,btrim(v_line->>'inspection_outcome'),v_actor,
        jsonb_build_object('request_id',p_request_id,'source_quality_event_id',v_quality.id));
    end if;
  end loop;

  update public.inventory_movement_headers
  set lifecycle_state='completed',completed_by=v_actor,completed_at=clock_timestamp(),
      posted_at=clock_timestamp(),updated_at=clock_timestamp()
  where salon_id=p_salon_id and id=v_header;

  insert into public.inventory_control_events(
    salon_id,branch_id,actor_id,event_type,entity_type,entity_id,correlation_id,reason,metadata
  ) values(p_salon_id,v_branch,v_actor,'quarantine.disposition_posted',
    'quarantine_disposition',p_request_id::text,p_request_id,
    'Approved quarantine disposition posted',
    jsonb_build_object('movement_id',v_header,'line_count',v_seq));

  return jsonb_build_object('request_id',p_request_id,'movement_id',v_header,
    'state','posted','line_count',v_seq);
end
$fn$;

create or replace function public.inventory_submit_quarantine_disposition_v1(
  p_salon_id uuid,p_branch_id uuid,p_lines jsonb,p_reason text,p_idempotency_key text
) returns jsonb language sql security invoker set search_path=''
as $fn$ select private.inventory_submit_quarantine_disposition_v1(
  p_salon_id,p_branch_id,p_lines,p_reason,p_idempotency_key); $fn$;

create or replace function public.inventory_review_quarantine_disposition_v1(
  p_salon_id uuid,p_request_id uuid,p_decision text,p_reason text default null
) returns jsonb language sql security invoker set search_path=''
as $fn$ select private.inventory_review_quarantine_disposition_v1(
  p_salon_id,p_request_id,p_decision,p_reason); $fn$;

revoke all on function private.inventory_submit_quarantine_disposition_v1(uuid,uuid,jsonb,text,text)
  from public,anon,authenticated,service_role;
grant execute on function private.inventory_submit_quarantine_disposition_v1(uuid,uuid,jsonb,text,text)
  to authenticated;
revoke all on function private.inventory_review_quarantine_disposition_v1(uuid,uuid,text,text)
  from public,anon,authenticated,service_role;
grant execute on function private.inventory_review_quarantine_disposition_v1(uuid,uuid,text,text)
  to authenticated;
revoke all on function public.inventory_submit_quarantine_disposition_v1(uuid,uuid,jsonb,text,text)
  from public,anon,service_role;
grant execute on function public.inventory_submit_quarantine_disposition_v1(uuid,uuid,jsonb,text,text)
  to authenticated;
revoke all on function public.inventory_review_quarantine_disposition_v1(uuid,uuid,text,text)
  from public,anon,service_role;
grant execute on function public.inventory_review_quarantine_disposition_v1(uuid,uuid,text,text)
  to authenticated;

comment on function private.inventory_submit_quarantine_disposition_v1(uuid,uuid,jsonb,text,text) is
  'Submits an idempotent inspection-backed quarantine release or disposal request; does not change stock.';
comment on function private.inventory_review_quarantine_disposition_v1(uuid,uuid,text,text) is
  'Independently reviews and atomically posts an approved quarantine release or disposal; expired and recalled batches cannot be released.';

commit;
