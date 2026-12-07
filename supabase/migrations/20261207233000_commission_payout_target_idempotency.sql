-- Return an existing payout when the same ledger item is submitted again with a new client key.
begin;
create or replace function public.record_staff_commission_payout_for_salon(
  p_actor uuid,p_salon uuid,p_ledger uuid,p_adjustment uuid,p_method text,p_reference text,p_idempotency_key text
) returns uuid language plpgsql security definer set search_path=public
as $targetidem$
declare v_role text; e public.staff_commission_ledger%rowtype; a public.staff_commission_adjustments%rowtype;
  v_payout uuid; v_amount integer; v_direction text; v_branch uuid; v_staff uuid; v_appointment uuid; v_service uuid; v_cash_session uuid; v_existing_ledger uuid; v_existing_adjustment uuid;
begin
  if (p_ledger is null)=(p_adjustment is null) then raise exception 'invalid_payout_target'; end if;
  if p_method not in ('cash','bank','other') or length(trim(coalesce(p_reference,'')))<3
    or length(p_reference)>120 or length(coalesce(p_idempotency_key,''))<8 or length(p_idempotency_key)>100 then
    raise exception 'invalid_payout_details';
  end if;
  select m.role into v_role from public.salon_memberships m
    where m.salon_id=p_salon and m.user_id=p_actor and m.active;
  if v_role is null or v_role not in ('admin','owner') then raise exception 'forbidden'; end if;
  select id,commission_ledger_id,commission_adjustment_id
    into v_payout,v_existing_ledger,v_existing_adjustment
    from public.staff_commission_payouts
    where salon_id=p_salon and idempotency_key=p_idempotency_key;
  if found then
    if v_existing_ledger is distinct from p_ledger or v_existing_adjustment is distinct from p_adjustment then
      raise exception 'payout_idempotency_conflict';
    end if;
    return v_payout;
  end if;
  if p_ledger is not null then
    select id into v_payout from public.staff_commission_payouts where commission_ledger_id=p_ledger;
  else
    select id into v_payout from public.staff_commission_payouts where commission_adjustment_id=p_adjustment;
  end if;
  if found then return v_payout; end if;
  if p_ledger is not null then
    select * into e from public.staff_commission_ledger where id=p_ledger and salon_id=p_salon for update;
    if not found then raise exception 'not_found'; end if;
    if e.status<>'approved' then raise exception 'invalid_payout_transition'; end if;
    v_amount:=e.commission_amount;v_direction:='outgoing';v_branch:=e.branch_id;v_staff:=e.staff_id;
    v_appointment:=e.appointment_id;v_service:=e.service_id;
  else
    select * into a from public.staff_commission_adjustments where id=p_adjustment and salon_id=p_salon for update;
    if not found then raise exception 'not_found'; end if;
    if a.status<>'approved' then raise exception 'invalid_payout_transition'; end if;
    select appointment_id,service_id into v_appointment,v_service
      from public.staff_commission_ledger where id=a.commission_ledger_id;
    v_amount:=abs(a.adjustment_amount);v_direction:=case when a.adjustment_amount<0 then 'recovery' else 'outgoing' end;
    v_branch:=a.branch_id;v_staff:=a.staff_id;
  end if;
  insert into public.staff_commission_payouts(
    salon_id,branch_id,staff_id,commission_ledger_id,commission_adjustment_id,appointment_id,service_id,
    amount,direction,method,reference,paid_by,idempotency_key
  ) values(p_salon,v_branch,v_staff,p_ledger,p_adjustment,v_appointment,v_service,
    v_amount,v_direction,p_method,trim(p_reference),p_actor,p_idempotency_key)
  returning id into v_payout;
  if p_method='cash' then
    select id into v_cash_session from public.cash_drawer_sessions
      where salon_id=p_salon and branch_id=v_branch and closed_at is null
      order by opened_at desc limit 1 for update;
    if not found then raise exception 'cash_drawer_not_open'; end if;
    insert into public.cash_drawer_entries(
      salon_id,branch_id,session_id,entry_type,direction,amount,idempotency_key,reference,category,note,created_by
    ) values(
      p_salon,v_branch,v_cash_session,
      case when v_direction='outgoing' then 'expense' else 'adjustment' end,
      case when v_direction='outgoing' then 'out' else 'in' end,
      v_amount,'commission-payout:'||v_payout::text,trim(p_reference),
      case when v_direction='outgoing' then 'commission_payout' else 'commission_recovery' end,
      case when v_direction='outgoing' then 'Commission payout ' else 'Commission recovery ' end||v_payout::text,p_actor
    ) on conflict(session_id,idempotency_key) where idempotency_key is not null do nothing;
  end if;
  if p_ledger is not null then
    update public.staff_commission_ledger set status='paid',paid_at=now(),paid_by=p_actor,payout_id=v_payout where id=p_ledger;
  else
    update public.staff_commission_adjustments set status='paid',paid_at=now(),paid_by=p_actor,payout_id=v_payout where id=p_adjustment;
  end if;
  insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id,meta)
  values(p_actor,p_salon,'commission.payout.recorded','staff_commission_payout',v_payout::text,
    jsonb_build_object('branch_id',v_branch,'staff_id',v_staff,'amount',v_amount,'direction',v_direction,
      'method',p_method,'reference',trim(p_reference),'commission_ledger_id',p_ledger,'commission_adjustment_id',p_adjustment));
  insert into public.notifications(user_id,salon_id,title,body)
  values(v_staff,p_salon,'Commission payout recorded',
    case when v_direction='recovery' then 'A commission recovery of KES '||v_amount||' was recorded.'
      else 'A commission payout of KES '||v_amount||' was recorded.' end);
  return v_payout;
end $targetidem$;
commit;
commit;
commit;
