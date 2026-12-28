create or replace function public.request_cash_refund_for_salon(
 p_actor uuid,p_salon uuid,p_payment uuid,p_reason text
) returns table(request_id uuid,status text,amount integer)
language plpgsql security definer set search_path=public as $$
declare
  v_payment public.salon_payments%rowtype;
  v_role text;
  v_limit integer;
  v_request_id uuid;
begin
  if length(trim(coalesce(p_reason,'')))<5 or length(p_reason)>500 then
    raise exception 'invalid_refund_reason';
  end if;

  select * into v_payment
  from public.salon_payments
  where id=p_payment and salon_id=p_salon
  for update;
  if not found then raise exception 'not_found'; end if;
  if v_payment.provider<>'cash' or v_payment.status<>'succeeded' then
    raise exception 'cash_payment_not_refundable';
  end if;

  select sm.role into v_role
  from public.salon_memberships sm
  where sm.salon_id=p_salon and sm.user_id=p_actor and sm.active;
  if coalesce(v_role,'') not in ('owner','admin','manager') then
    raise exception 'forbidden';
  end if;
  if v_role='manager' and not public.cash_actor_can_access_branch(
    p_actor,p_salon,v_payment.branch_id,array['manager']
  ) then raise exception 'forbidden'; end if;

  if exists(
    select 1 from public.cash_refund_requests cr
    where cr.payment_id=v_payment.id and cr.status='pending'
  ) then raise exception 'refund_already_pending'; end if;

  if v_role='manager' then
    v_limit:=public.setting_int_for_salon(p_salon,'manager_refund_limit',0);
    if v_payment.amount>v_limit then
      insert into public.cash_refund_requests(
        salon_id,branch_id,payment_id,amount,reason,requested_by
      ) values(
        p_salon,v_payment.branch_id,v_payment.id,v_payment.amount,trim(p_reason),p_actor
      ) returning id into v_request_id;

      insert into public.notifications(user_id,salon_id,title,body)
      select m.user_id,p_salon,'Cash refund approval required',
        'A manager requested approval for a cash refund of KES '||v_payment.amount::text||'. Review the branch cash dashboard.'
      from public.salon_memberships m
      where m.salon_id=p_salon and m.active and m.role in ('owner','admin');

      insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id,meta)
      values(p_actor,p_salon,'cash.refund.requested','cash_refund_request',v_request_id::text,
        jsonb_build_object('payment_id',v_payment.id,'amount',v_payment.amount,'branch_id',v_payment.branch_id));

      return query select v_request_id,'pending'::text,v_payment.amount;
      return;
    end if;
  end if;

  raise exception 'refund_requires_drawer_action';
end;
$$;

revoke all on function public.request_cash_refund_for_salon(uuid,uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.request_cash_refund_for_salon(uuid,uuid,uuid,text) to service_role;
