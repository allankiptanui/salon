create or replace function public.record_salon_balance_payment(
  p_actor uuid,
  p_salon uuid,
  p_appointment uuid,
  p_method text,
  p_reference text,
  p_idempotency_key text
)
returns table(payment_id uuid, amount integer, status text)
language plpgsql
security definer
set search_path = public
as $function$
declare
  a public.appointments%rowtype;
  v_existing public.salon_payments%rowtype;
  v_paid integer;
  v_due integer;
begin
  if not public.has_salon_membership(p_actor,p_salon,array['owner','admin','manager','receptionist']) then
    raise exception 'forbidden';
  end if;
  if p_method is null or p_method not in ('cash','card','mpesa') then
    raise exception 'invalid_payment_method';
  end if;
  if public.has_salon_membership(p_actor,p_salon,array['receptionist']) and p_method <> 'card' then
    raise exception 'forbidden';
  end if;
  if length(coalesce(p_idempotency_key,''))<8 or length(p_idempotency_key)>100 then
    raise exception 'invalid_idempotency_key';
  end if;
  if p_method='mpesa' and length(coalesce(trim(p_reference),''))<5 then
    raise exception 'mpesa_receipt_required';
  end if;

  select * into a from public.appointments
  where id=p_appointment and salon_id=p_salon for update;
  if not found then raise exception 'not_found'; end if;

  select * into v_existing from public.salon_payments
  where salon_id=p_salon and customer_id=a.customer_id
    and appointment_id=p_appointment and idempotency_key=p_idempotency_key;
  if found then
    if v_existing.phone_number is not null or v_existing.provider <> p_method then
      raise exception 'idempotency_key_conflict';
    end if;
    return query select v_existing.id,v_existing.amount,v_existing.status;
    return;
  end if;
  if a.payment_status<>'deposit_paid' then raise exception 'deposit_required'; end if;

  select coalesce(sum(sp.amount),0)::integer into v_paid
  from public.salon_payments sp
  where sp.salon_id=p_salon and sp.appointment_id=p_appointment and sp.status='succeeded';
  v_due:=greatest(0,a.price-v_paid);
  if v_due<1 then raise exception 'already_paid'; end if;

  insert into public.salon_payments as inserted(
    salon_id,branch_id,appointment_id,customer_id,provider,currency,amount,
    phone_number,status,idempotency_key,mpesa_receipt_number,completed_at
  ) values (
    p_salon,a.branch_id,a.id,a.customer_id,p_method,'KES',v_due,
    null,'succeeded',p_idempotency_key,
    case when p_method='mpesa' then trim(p_reference) else null end,now()
  ) returning inserted.id,inserted.amount,inserted.status
    into payment_id,amount,status;

  update public.appointments set payment_status='paid',updated_at=now()
  where id=a.id and salon_id=p_salon;
  insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id,meta)
  values(p_actor,p_salon,'payment.balance.received','appointment',a.id::text,
    jsonb_build_object('payment_id',payment_id,'amount',amount,'method',p_method,'reference',p_reference));
  return next;
end;
$function$;

revoke all on function public.record_salon_balance_payment(uuid,uuid,uuid,text,text,text) from public, anon, authenticated;
grant execute on function public.record_salon_balance_payment(uuid,uuid,uuid,text,text,text) to service_role;
