-- Exactly-once posting for approved inventory adjustments.
-- Movement lines are the immutable transaction facts; posted_at is the atomic
-- posting marker and stock_balances is the transactional projection.
begin;

create or replace function private.inventory_post_approved_adjustment_v1(
  p_salon_id uuid,
  p_movement_id uuid
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_actor uuid := (select auth.uid());
  v_header public.inventory_movement_headers%rowtype;
  v_line record;
  v_rows integer;
  v_line_count integer := 0;
  v_total_increased numeric(30,6) := 0;
  v_total_decreased numeric(30,6) := 0;
  v_result jsonb;
begin
  if v_actor is null or p_salon_id is null or p_movement_id is null then
    raise exception using errcode = '22023', message = 'inventory_adjustment_post_invalid';
  end if;

  -- Serialize all attempts to post this movement. The header lock and posted_at
  -- update are in the same transaction as every balance change.
  select h.* into v_header
  from public.inventory_movement_headers h
  where h.salon_id = p_salon_id
    and h.id = p_movement_id
    and h.movement_type = 'adjustment'
  for update;

  if not found then
    raise exception using errcode = 'P0002', message = 'inventory_adjustment_not_found';
  end if;

  if not private.has_inventory_capability_v1(
    p_salon_id, v_header.branch_id, 'approve_adjustment'
  ) then
    raise exception using errcode = '42501', message = 'inventory_adjustment_post_forbidden';
  end if;

  -- A retry after commit is a read-only success, never a second balance write.
  if v_header.posted_at is not null then
    return jsonb_build_object(
      'movement_id', p_movement_id,
      'state', 'completed',
      'posted_at', v_header.posted_at,
      'already_posted', true
    );
  end if;

  if v_header.lifecycle_state <> 'approved'
     or v_header.approved_by is null
     or v_header.requested_by = v_actor then
    raise exception using errcode = '55000', message = 'inventory_adjustment_not_postable';
  end if;

  if not exists (
    select 1 from public.inventory_movement_lines l
    where l.salon_id = p_salon_id and l.header_id = p_movement_id
  ) then
    raise exception using errcode = '22023', message = 'inventory_adjustment_has_no_lines';
  end if;

  -- Stable key ordering reduces deadlock risk when different adjustments touch
  -- overlapping balance identities in opposite line order.
  for v_line in
    select l.*
    from public.inventory_movement_lines l
    where l.salon_id = p_salon_id and l.header_id = p_movement_id
    order by
      coalesce(l.destination_branch_id, l.source_branch_id),
      coalesce(l.destination_location_id, l.source_location_id),
      coalesce(l.destination_custody_account_id, l.source_custody_account_id),
      l.variant_id, l.batch_id nulls first, l.line_number
  loop
    v_line_count := v_line_count + 1;

    if v_line.line_action <> 'correction'
       or ((v_line.source_branch_id is not null)::integer
         + (v_line.destination_branch_id is not null)::integer) <> 1
       or v_line.source_branch_id is not null
          and (v_line.source_location_id is null or v_line.source_custody_account_id is null)
       or v_line.destination_branch_id is not null
          and (v_line.destination_location_id is null or v_line.destination_custody_account_id is null) then
      raise exception using errcode = '23514', message = 'inventory_adjustment_line_shape_invalid';
    end if;

    if not exists (
      select 1 from public.inventory_variants v
      where v.salon_id = p_salon_id and v.id = v_line.variant_id and v.active
    ) then
      raise exception using errcode = '23503', message = 'inventory_adjustment_variant_inactive';
    end if;

    if v_line.destination_branch_id is not null then
      if v_line.destination_branch_id <> v_header.branch_id
         or not exists (
           select 1 from public.inventory_locations loc
           join public.inventory_custody_accounts ca
             on ca.salon_id = loc.salon_id
            and ca.branch_id = loc.branch_id
            and ca.location_id = loc.id
           where loc.salon_id = p_salon_id
             and loc.branch_id = v_line.destination_branch_id
             and loc.id = v_line.destination_location_id
             and loc.active
             and ca.id = v_line.destination_custody_account_id
             and ca.active
             and ca.account_type in ('location','staff')
         ) then
        raise exception using errcode = '23514', message = 'inventory_adjustment_destination_unavailable';
      end if;

      if v_line.batch_id is not null and exists (
        select 1 from public.inventory_batches b
        where b.salon_id = p_salon_id and b.id = v_line.batch_id
          and (b.recalled_at is not null or (b.expires_on is not null and b.expires_on < current_date))
      ) then
        raise exception using errcode = '23514', message = 'inventory_adjustment_batch_unavailable';
      end if;

      insert into public.inventory_stock_balances(
        salon_id, branch_id, location_id, custody_account_id,
        variant_id, batch_id, stock_condition, quantity_on_hand, updated_at
      ) values (
        p_salon_id, v_line.destination_branch_id, v_line.destination_location_id,
        v_line.destination_custody_account_id, v_line.variant_id, v_line.batch_id,
        'usable', v_line.quantity_base, clock_timestamp()
      )
      on conflict (
        salon_id, branch_id, location_id, custody_account_id, variant_id,
        (coalesce(batch_id, '00000000-0000-0000-0000-000000000000'::uuid)),
        stock_condition
      ) do update
      set quantity_on_hand = public.inventory_stock_balances.quantity_on_hand + excluded.quantity_on_hand,
          updated_at = clock_timestamp();

      -- Keep the branch weighted-average costing projection aligned with
      -- quantity added by this adjustment.
      insert into public.inventory_branch_costing as current_cost(
        salon_id, branch_id, variant_id, average_unit_cost_minor,
        quantity_costed, updated_at
      ) values (
        p_salon_id, v_line.destination_branch_id, v_line.variant_id,
        coalesce(v_line.unit_cost_minor, 0), v_line.quantity_base, clock_timestamp()
      )
      on conflict (salon_id, branch_id, variant_id) do update
      set average_unit_cost_minor = case
            when current_cost.quantity_costed + excluded.quantity_costed > 0
            then (
              current_cost.average_unit_cost_minor * current_cost.quantity_costed
              + excluded.average_unit_cost_minor * excluded.quantity_costed
            ) / (current_cost.quantity_costed + excluded.quantity_costed)
            else current_cost.average_unit_cost_minor
          end,
          quantity_costed = current_cost.quantity_costed + excluded.quantity_costed,
          updated_at = clock_timestamp();

      v_total_increased := v_total_increased + v_line.quantity_base;
    else
      if v_line.source_branch_id <> v_header.branch_id
         or not exists (
           select 1 from public.inventory_locations loc
           join public.inventory_custody_accounts ca
             on ca.salon_id = loc.salon_id
            and ca.branch_id = loc.branch_id
            and ca.location_id = loc.id
           where loc.salon_id = p_salon_id
             and loc.branch_id = v_line.source_branch_id
             and loc.id = v_line.source_location_id
             and loc.active
             and ca.id = v_line.source_custody_account_id
             and ca.active
             and ca.account_type in ('location','staff')
         ) then
        raise exception using errcode = '23514', message = 'inventory_adjustment_source_unavailable';
      end if;

      update public.inventory_stock_balances b
      set quantity_on_hand = b.quantity_on_hand - v_line.quantity_base,
          updated_at = clock_timestamp()
      where b.salon_id = p_salon_id
        and b.branch_id = v_line.source_branch_id
        and b.location_id = v_line.source_location_id
        and b.custody_account_id = v_line.source_custody_account_id
        and b.variant_id = v_line.variant_id
        and b.batch_id is not distinct from v_line.batch_id
        and b.stock_condition = 'usable'
        and b.quantity_on_hand >= v_line.quantity_base;

      get diagnostics v_rows = row_count;
      if v_rows <> 1 then
        raise exception using errcode = '23514', message = 'inventory_adjustment_insufficient_stock';
      end if;

      update public.inventory_branch_costing
      set quantity_costed = greatest(0, quantity_costed - v_line.quantity_base),
          updated_at = clock_timestamp()
      where salon_id = p_salon_id
        and branch_id = v_line.source_branch_id
        and variant_id = v_line.variant_id;

      v_total_decreased := v_total_decreased + v_line.quantity_base;
    end if;
  end loop;

  update public.inventory_movement_headers
  set lifecycle_state = 'completed',
      completed_by = v_actor,
      completed_at = clock_timestamp(),
      posted_at = clock_timestamp()
  where salon_id = p_salon_id and id = p_movement_id and posted_at is null;

  get diagnostics v_rows = row_count;
  if v_rows <> 1 then
    raise exception using errcode = '55000', message = 'inventory_adjustment_post_race';
  end if;

  insert into public.inventory_control_events(
    salon_id, branch_id, actor_id, event_type, entity_type, entity_id,
    correlation_id, reason, metadata
  ) values (
    p_salon_id, v_header.branch_id, v_actor, 'adjustment.posted',
    'movement_header', p_movement_id::text, p_movement_id,
    'Approved inventory adjustment posted',
    jsonb_build_object(
      'line_count', v_line_count,
      'quantity_increased_base', v_total_increased,
      'quantity_decreased_base', v_total_decreased,
      'approved_by', v_header.approved_by,
      'requested_by', v_header.requested_by
    )
  );

  v_result := jsonb_build_object(
    'movement_id', p_movement_id,
    'state', 'completed',
    'line_count', v_line_count,
    'quantity_increased_base', v_total_increased,
    'quantity_decreased_base', v_total_decreased,
    'posted_by', v_actor
  );
  return v_result;
end;
$fn$;

create or replace function public.inventory_post_approved_adjustment_v1(
  p_salon_id uuid, p_movement_id uuid
) returns jsonb
language sql
security invoker
set search_path = ''
as $fn$
  select private.inventory_post_approved_adjustment_v1(p_salon_id, p_movement_id);
$fn$;

revoke all on function private.inventory_post_approved_adjustment_v1(uuid,uuid)
  from public, anon, authenticated, service_role;
grant execute on function private.inventory_post_approved_adjustment_v1(uuid,uuid)
  to authenticated;
revoke all on function public.inventory_post_approved_adjustment_v1(uuid,uuid)
  from public, anon, service_role;
grant execute on function public.inventory_post_approved_adjustment_v1(uuid,uuid)
  to authenticated;

comment on function private.inventory_post_approved_adjustment_v1(uuid,uuid) is
  'Atomically posts an approved adjustment under a header row lock, prevents negative usable stock, updates the stock projection and marks the immutable movement header completed. Retries after commit are read-only successes.';

commit;
