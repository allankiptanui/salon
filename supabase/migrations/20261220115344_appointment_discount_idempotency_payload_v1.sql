CREATE OR REPLACE FUNCTION public.apply_appointment_discount_for_salon(p_actor uuid, p_salon uuid, p_appointment uuid, p_rule uuid, p_reason text, p_idempotency_key text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  a public.appointments%rowtype;
  r public.discount_rules%rowtype;
  v_role text;
  v_amount integer;
  v_gross integer;
  v_net integer;
  v_existing public.appointment_discounts%rowtype;
  v_id uuid;
begin
  if length(trim(coalesce(p_reason,'')))<5 or length(p_reason)>500 then raise exception 'invalid_discount_reason'; end if;
  if length(coalesce(p_idempotency_key,''))<8 or length(p_idempotency_key)>100 then raise exception 'invalid_idempotency_key'; end if;

  select m.role into v_role from public.salon_memberships m
  join public.profiles p on p.id=m.user_id
  where m.salon_id=p_salon and m.user_id=p_actor and m.active
    and p.suspended_at is null and p.deleted_at is null;
  if v_role is null or v_role not in ('manager','admin','owner') then raise exception 'forbidden'; end if;

  select * into a from public.appointments where id=p_appointment and salon_id=p_salon for update;
  if not found then raise exception 'not_found'; end if;
  if v_role='manager' and not exists (
    select 1 from public.salon_branch_assignments ba
    where ba.salon_id=p_salon and ba.user_id=p_actor and ba.branch_id=a.branch_id and ba.active
  ) then raise exception 'forbidden'; end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_salon::text || ':appointment-discount:' || p_idempotency_key, 0)
  );

  select * into v_existing from public.appointment_discounts
    where salon_id=p_salon and idempotency_key=p_idempotency_key;
  if found then
    if v_existing.appointment_id is distinct from p_appointment
       or v_existing.rule_id is distinct from p_rule
       or v_existing.reason is distinct from trim(p_reason) then
      raise exception 'idempotency_key_conflict';
    end if;
    return v_existing.id;
  end if;
  if exists(select 1 from public.appointment_discounts where appointment_id=p_appointment) then raise exception 'discount_already_applied'; end if;
  if a.status not in ('pending','confirmed') then raise exception 'appointment_not_discountable'; end if;
  if exists(select 1 from public.salon_payments where appointment_id=a.id and salon_id=p_salon and status='succeeded') then
    raise exception 'payment_already_received';
  end if;

  select * into r from public.discount_rules
  where id=p_rule and salon_id=p_salon and active
    and starts_at<=now() and (ends_at is null or ends_at>now())
    and (branch_id is null or branch_id=a.branch_id)
    and (service_id is null or service_id=a.service_id);
  if not found then raise exception 'discount_rule_unavailable'; end if;
  v_gross:=coalesce(a.gross_price,a.price);
  v_amount:=case when r.discount_type='percentage'
    then round(v_gross*r.discount_value/100.0)::integer
    else least(v_gross,round(r.discount_value)::integer) end;
  if r.max_discount_amount is not null then v_amount:=least(v_amount,r.max_discount_amount); end if;
  if v_amount<1 or v_amount>=v_gross then raise exception 'discount_amount_invalid'; end if;
  v_net:=v_gross-v_amount;

  insert into public.appointment_discounts(
    salon_id,branch_id,appointment_id,rule_id,actor_id,reason,gross_price,discount_amount,net_price,rule_snapshot,idempotency_key
  ) values (
    p_salon,a.branch_id,a.id,r.id,p_actor,trim(p_reason),v_gross,v_amount,v_net,
    jsonb_build_object('name',r.name,'discount_type',r.discount_type,'discount_value',r.discount_value,
      'max_discount_amount',r.max_discount_amount,'branch_id',r.branch_id,'service_id',r.service_id),
    p_idempotency_key
  ) returning id into v_id;

  update public.appointments set gross_price=v_gross,discount_amount=v_amount,discount_rule_id=r.id,
    discounted_at=now(),discounted_by=p_actor,price=v_net,updated_at=now()
  where id=a.id and salon_id=p_salon;

  insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id,meta)
  values(p_actor,p_salon,'discount.applied','appointment_discount',v_id::text,
    jsonb_build_object('appointment_id',a.id,'branch_id',a.branch_id,'rule_id',r.id,
      'gross_price',v_gross,'discount_amount',v_amount,'net_price',v_net,'reason',trim(p_reason)));
  return v_id;
end $function$
;
