-- 0027: configurable manager refund limits and branch-scoped refund authority.
begin;
create or replace function public.save_salon_settings(p_actor uuid,p_salon uuid,p_values jsonb)
returns void language plpgsql security definer set search_path=public as $function$
declare k text; v text;
begin
 if not public.has_salon_membership(p_actor,p_salon,array['owner','admin']) then raise exception 'forbidden'; end if;
 for k,v in select key,value from jsonb_each_text(p_values) loop
   if k not in ('salon_name','salon_phone','salon_address','opening_hours','lead_minutes','cancel_hours','deposit_percent','payment_hold_minutes','manager_refund_limit') then raise exception 'invalid_setting'; end if;
   if k='lead_minutes' and not(v ~ '^[0-9]+$' and v::integer between 0 and 1440) then raise exception 'invalid_setting'; end if;
   if k='cancel_hours' and not(v ~ '^[0-9]+$' and v::integer between 0 and 72) then raise exception 'invalid_setting'; end if;
   if k='deposit_percent' and not(v ~ '^[0-9]+$' and v::integer between 1 and 100) then raise exception 'invalid_setting'; end if;
   if k='payment_hold_minutes' and not(v ~ '^[0-9]+$' and v::integer between 1 and 60) then raise exception 'invalid_setting'; end if;
   if k='manager_refund_limit' and not(v ~ '^[0-9]+$' and v::integer between 0 and 1000000) then raise exception 'invalid_setting'; end if;
   if k in ('salon_name','salon_phone','salon_address') and length(v)>120 then raise exception 'invalid_setting'; end if;
   if k='opening_hours' and length(v)>200 then raise exception 'invalid_setting'; end if;
   insert into public.salon_settings(salon_id,key,value,updated_by) values(p_salon,k,v,p_actor)
   on conflict(salon_id,key) do update set value=excluded.value,updated_at=now(),updated_by=p_actor;
 end loop;
 insert into public.audit_logs(actor_id,salon_id,action,entity,meta) values(p_actor,p_salon,'settings.update','settings',p_values);
end;
$function$;

create or replace function public.record_salon_payment_refund(p_actor uuid,p_salon uuid,p_payment_id uuid,p_reason text,p_refund_reference text)
returns void language plpgsql security definer set search_path=public as $function$
declare v_payment public.salon_payments%rowtype; v_role text; v_limit integer; v_paid integer; v_refunded boolean;
begin
 select role into v_role from public.salon_memberships where salon_id=p_salon and user_id=p_actor and active;
 if coalesce(v_role,'') not in ('owner','admin','manager') then raise exception 'forbidden'; end if;
 select * into v_payment from public.salon_payments where id=p_payment_id and salon_id=p_salon for update;
 if not found then raise exception 'not_found'; end if;
 if v_role='manager' then
   if not exists(select 1 from public.salon_branch_assignments where salon_id=p_salon and user_id=p_actor and branch_id=v_payment.branch_id and active) then raise exception 'forbidden'; end if;
   v_limit:=public.setting_int_for_salon(p_salon,'manager_refund_limit',0);
   if v_payment.amount>v_limit then raise exception 'refund_limit_exceeded'; end if;
 end if;
 if length(trim(coalesce(p_reason,'')))<5 or length(p_reason)>500 or length(trim(coalesce(p_refund_reference,'')))<3 or length(p_refund_reference)>100 then raise exception 'invalid_refund_details'; end if;
 if v_payment.status='refunded' then return; end if;
 if v_payment.status<>'succeeded' then raise exception 'payment_not_refundable'; end if;
 update public.salon_payments set status='refunded',refund_reason=trim(p_reason),refund_reference=trim(p_refund_reference),
   refunded_by=p_actor,refunded_at=now(),updated_at=now() where id=v_payment.id;
 select coalesce(sum(sp.amount),0)::integer into v_paid from public.salon_payments sp
 where sp.salon_id=p_salon and sp.appointment_id=v_payment.appointment_id and sp.status='succeeded';
 select exists(select 1 from public.salon_payments where salon_id=p_salon and appointment_id=v_payment.appointment_id and status='refunded') into v_refunded;
 update public.appointments set payment_status=case when v_paid>=price then 'paid' when v_paid>0 then 'deposit_paid' when v_refunded then 'refunded' else 'unpaid' end,
   updated_at=now() where id=v_payment.appointment_id and salon_id=p_salon;
 insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id,meta)
 values(p_actor,p_salon,'payment.refund.recorded','payment',v_payment.id::text,
 jsonb_build_object('appointment_id',v_payment.appointment_id,'amount',v_payment.amount,'reason',p_reason,'refund_reference',p_refund_reference,'actor_role',v_role));
end;
$function$;
revoke all on function public.save_salon_settings(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.save_salon_settings(uuid,uuid,jsonb) to service_role;
revoke all on function public.record_salon_payment_refund(uuid,uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function public.record_salon_payment_refund(uuid,uuid,uuid,text,text) to service_role;
commit;
