create or replace function public.record_staff_commission_adjustment_for_salon(
  p_actor uuid,
  p_salon uuid,
  p_ledger uuid,
  p_amount integer,
  p_type text,
  p_reason text,
  p_idempotency_key text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  e public.staff_commission_ledger%rowtype;
  v_role text;
  v_existing uuid;
  v_existing_ledger uuid;
  v_existing_amount integer;
  v_existing_type text;
  v_existing_reason text;
  v_reversed integer;
  v_key text;
  v_reason text;
begin
  v_key := pg_catalog.btrim(pg_catalog.coalesce(p_idempotency_key, ''));
  v_reason := pg_catalog.btrim(pg_catalog.coalesce(p_reason, ''));

  if p_actor is null or p_salon is null or p_ledger is null
    or p_amount is null or p_amount = 0
    or p_type is null or p_type not in ('adjustment', 'reversal')
    or pg_catalog.length(v_reason) < 5 or pg_catalog.length(v_reason) > 500
    or pg_catalog.length(v_key) < 8 or pg_catalog.length(v_key) > 100
    or (p_type = 'reversal' and p_amount >= 0) then
    raise exception 'invalid_commission_adjustment';
  end if;

  select m.role into v_role
  from public.salon_memberships m
  join public.profiles p on p.id = m.user_id
  where m.salon_id = p_salon
    and m.user_id = p_actor
    and m.active
    and p.suspended_at is null
    and p.deleted_at is null;

  if v_role is null or v_role not in ('manager', 'admin', 'owner') then
    raise exception 'forbidden';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_salon::text || ':commission-adjustment:' || v_key, 0)
  );

  select * into e
  from public.staff_commission_ledger
  where id = p_ledger and salon_id = p_salon
  for update;

  if not found then
    raise exception 'not_found';
  end if;

  if v_role = 'manager' and not exists (
    select 1 from public.salon_branch_assignments ba
    where ba.salon_id = p_salon
      and ba.user_id = p_actor
      and ba.branch_id = e.branch_id
      and ba.active
  ) then
    raise exception 'forbidden';
  end if;

  select a.id, a.commission_ledger_id, a.adjustment_amount, a.adjustment_type, a.reason
    into v_existing, v_existing_ledger, v_existing_amount, v_existing_type, v_existing_reason
  from public.staff_commission_adjustments a
  where a.salon_id = p_salon and a.idempotency_key = v_key;

  if found then
    if v_existing_ledger is distinct from p_ledger
      or v_existing_amount is distinct from p_amount
      or v_existing_type is distinct from p_type
      or pg_catalog.btrim(v_existing_reason) is distinct from v_reason then
      raise exception 'idempotency_key_conflict';
    end if;
    return v_existing;
  end if;

  if p_type = 'reversal' then
    select pg_catalog.coalesce(sum(pg_catalog.abs(a.adjustment_amount)), 0)::integer
      into v_reversed
    from public.staff_commission_adjustments a
    where a.commission_ledger_id = e.id
      and a.adjustment_type = 'reversal'
      and a.status <> 'rejected';

    if pg_catalog.abs(p_amount) + v_reversed > e.commission_amount then
      raise exception 'commission_reversal_exceeds_accrual';
    end if;
  end if;

  insert into public.staff_commission_adjustments (
    salon_id, branch_id, commission_ledger_id, staff_id,
    adjustment_amount, adjustment_type, reason, status, created_by, idempotency_key
  ) values (
    p_salon, e.branch_id, e.id, e.staff_id,
    p_amount, p_type, v_reason, 'pending', p_actor, v_key
  )
  returning id into v_existing;

  insert into public.audit_logs(actor_id, salon_id, action, entity, entity_id, meta)
  values (
    p_actor, p_salon, 'commission.adjustment.requested',
    'staff_commission_adjustment', v_existing::text,
    pg_catalog.jsonb_build_object(
      'ledger_id', e.id, 'branch_id', e.branch_id, 'staff_id', e.staff_id,
      'amount', p_amount, 'type', p_type, 'reason', v_reason
    )
  );

  return v_existing;
end;
$function$;

create or replace function public.record_staff_commission_payout_for_salon(
  p_actor uuid,
  p_salon uuid,
  p_ledger uuid,
  p_adjustment uuid,
  p_method text,
  p_reference text,
  p_idempotency_key text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_role text;
  e public.staff_commission_ledger%rowtype;
  a public.staff_commission_adjustments%rowtype;
  v_payout uuid;
  v_amount integer;
  v_direction text;
  v_branch uuid;
  v_staff uuid;
  v_appointment uuid;
  v_service uuid;
  v_cash_session uuid;
  v_existing_ledger uuid;
  v_existing_adjustment uuid;
  v_existing_method text;
  v_existing_reference text;
  v_key text;
  v_reference text;
begin
  v_key := pg_catalog.btrim(pg_catalog.coalesce(p_idempotency_key, ''));
  v_reference := pg_catalog.btrim(pg_catalog.coalesce(p_reference, ''));

  if p_actor is null or p_salon is null
    or (p_ledger is null) = (p_adjustment is null)
    or p_method is null or p_method not in ('cash', 'bank', 'other')
    or pg_catalog.length(v_reference) < 3 or pg_catalog.length(v_reference) > 120
    or pg_catalog.length(v_key) < 8 or pg_catalog.length(v_key) > 100 then
    raise exception 'invalid_payout_details';
  end if;

  select m.role into v_role
  from public.salon_memberships m
  join public.profiles p on p.id = m.user_id
  where m.salon_id = p_salon
    and m.user_id = p_actor
    and m.active
    and p.suspended_at is null
    and p.deleted_at is null;

  if v_role is null or v_role not in ('admin', 'owner') then
    raise exception 'forbidden';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_salon::text || ':commission-payout:' || v_key, 0)
  );

  select p.id, p.commission_ledger_id, p.commission_adjustment_id, p.method, p.reference
    into v_payout, v_existing_ledger, v_existing_adjustment, v_existing_method, v_existing_reference
  from public.staff_commission_payouts p
  where p.salon_id = p_salon and p.idempotency_key = v_key;

  if found then
    if v_existing_ledger is distinct from p_ledger
      or v_existing_adjustment is distinct from p_adjustment
      or v_existing_method is distinct from p_method
      or pg_catalog.btrim(v_existing_reference) is distinct from v_reference then
      raise exception 'payout_idempotency_conflict';
    end if;
    return v_payout;
  end if;

  if p_ledger is not null then
    select * into e
    from public.staff_commission_ledger
    where id = p_ledger and salon_id = p_salon
    for update;

    if not found then
      raise exception 'not_found';
    end if;

    select p.id into v_payout
    from public.staff_commission_payouts p
    where p.salon_id = p_salon and p.commission_ledger_id = p_ledger;

    if found then
      raise exception 'payout_already_recorded';
    end if;

    if e.status <> 'approved' then
      raise exception 'invalid_payout_transition';
    end if;

    v_amount := e.commission_amount;
    v_direction := 'outgoing';
    v_branch := e.branch_id;
    v_staff := e.staff_id;
    v_appointment := e.appointment_id;
    v_service := e.service_id;
  else
    select * into a
    from public.staff_commission_adjustments
    where id = p_adjustment and salon_id = p_salon
    for update;

    if not found then
      raise exception 'not_found';
    end if;

    select p.id into v_payout
    from public.staff_commission_payouts p
    where p.salon_id = p_salon and p.commission_adjustment_id = p_adjustment;

    if found then
      raise exception 'payout_already_recorded';
    end if;

    if a.status <> 'approved' then
      raise exception 'invalid_payout_transition';
    end if;

    select l.appointment_id, l.service_id
      into v_appointment, v_service
    from public.staff_commission_ledger l
    where l.id = a.commission_ledger_id and l.salon_id = p_salon;

    v_amount := pg_catalog.abs(a.adjustment_amount);
    v_direction := case when a.adjustment_amount < 0 then 'recovery' else 'outgoing' end;
    v_branch := a.branch_id;
    v_staff := a.staff_id;
  end if;

  insert into public.staff_commission_payouts (
    salon_id, branch_id, staff_id, commission_ledger_id, commission_adjustment_id,
    appointment_id, service_id, amount, direction, method, reference, paid_by, idempotency_key
  ) values (
    p_salon, v_branch, v_staff, p_ledger, p_adjustment,
    v_appointment, v_service, v_amount, v_direction, p_method, v_reference, p_actor, v_key
  )
  returning id into v_payout;

  if p_method = 'cash' then
    select s.id into v_cash_session
    from public.cash_drawer_sessions s
    where s.salon_id = p_salon
      and s.branch_id = v_branch
      and s.closed_at is null
    order by s.opened_at desc
    limit 1
    for update;

    if not found then
      raise exception 'cash_drawer_not_open';
    end if;

    insert into public.cash_drawer_entries (
      salon_id, branch_id, session_id, entry_type, direction, amount,
      idempotency_key, reference, category, note, created_by
    ) values (
      p_salon, v_branch, v_cash_session,
      case when v_direction = 'outgoing' then 'expense' else 'adjustment' end,
      case when v_direction = 'outgoing' then 'out' else 'in' end,
      v_amount, 'commission-payout:' || v_payout::text, v_reference,
      case when v_direction = 'outgoing' then 'commission_payout' else 'commission_recovery' end,
      case when v_direction = 'outgoing' then 'Commission payout ' else 'Commission recovery ' end || v_payout::text,
      p_actor
    ) on conflict(session_id, idempotency_key) where idempotency_key is not null do nothing;
  end if;

  if p_ledger is not null then
    update public.staff_commission_ledger
    set status = 'paid', paid_at = now(), paid_by = p_actor, payout_id = v_payout
    where id = p_ledger and salon_id = p_salon;
  else
    update public.staff_commission_adjustments
    set status = 'paid', paid_at = now(), paid_by = p_actor, payout_id = v_payout
    where id = p_adjustment and salon_id = p_salon;
  end if;

  insert into public.audit_logs(actor_id, salon_id, action, entity, entity_id, meta)
  values (
    p_actor, p_salon, 'commission.payout.recorded',
    'staff_commission_payout', v_payout::text,
    pg_catalog.jsonb_build_object(
      'branch_id', v_branch, 'staff_id', v_staff, 'amount', v_amount,
      'direction', v_direction, 'method', p_method, 'reference', v_reference,
      'commission_ledger_id', p_ledger, 'commission_adjustment_id', p_adjustment
    )
  );

  insert into public.notifications(user_id, salon_id, title, body)
  values (
    v_staff, p_salon, 'Commission payout recorded',
    case when v_direction = 'recovery'
      then 'A commission recovery of KES ' || v_amount || ' was recorded.'
      else 'A commission payout of KES ' || v_amount || ' was recorded.'
    end
  );

  return v_payout;
end;
$function$;

revoke all on function public.record_staff_commission_adjustment_for_salon(uuid, uuid, uuid, integer, text, text, text) from public, anon, authenticated;
grant execute on function public.record_staff_commission_adjustment_for_salon(uuid, uuid, uuid, integer, text, text, text) to service_role;

revoke all on function public.record_staff_commission_payout_for_salon(uuid, uuid, uuid, uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.record_staff_commission_payout_for_salon(uuid, uuid, uuid, uuid, text, text, text) to service_role;