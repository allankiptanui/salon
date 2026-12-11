-- 0020: configurable deposit and payment-hold policy defaults.
begin;
create or replace function public.save_salon_settings(p_actor uuid,p_salon uuid,p_values jsonb)
returns void language plpgsql security definer set search_path=public as $function$
declare k text; v text;
begin
 if not public.has_salon_membership(p_actor,p_salon,array['owner','admin']) then raise exception 'forbidden'; end if;
 for k,v in select key,value from jsonb_each_text(p_values) loop
   if k not in ('salon_name','salon_phone','salon_address','opening_hours','lead_minutes','cancel_hours','deposit_percent','payment_hold_minutes') then raise exception 'invalid_setting'; end if;
   if k='lead_minutes' and not(v ~ '^[0-9]+$' and v::integer between 0 and 1440) then raise exception 'invalid_setting'; end if;
   if k='cancel_hours' and not(v ~ '^[0-9]+$' and v::integer between 0 and 72) then raise exception 'invalid_setting'; end if;
   if k='deposit_percent' and not(v ~ '^[0-9]+$' and v::integer between 1 and 100) then raise exception 'invalid_setting'; end if;
   if k='payment_hold_minutes' and not(v ~ '^[0-9]+$' and v::integer between 1 and 60) then raise exception 'invalid_setting'; end if;
   if k in ('salon_name','salon_phone','salon_address') and length(v)>120 then raise exception 'invalid_setting'; end if;
   if k='opening_hours' and length(v)>200 then raise exception 'invalid_setting'; end if;
   insert into public.salon_settings(salon_id,key,value,updated_by) values(p_salon,k,v,p_actor)
   on conflict(salon_id,key) do update set value=excluded.value,updated_at=now(),updated_by=p_actor;
 end loop;
 insert into public.audit_logs(actor_id,salon_id,action,entity,meta) values(p_actor,p_salon,'settings.update','settings',p_values);
end;
$function$;
create or replace function public.manage_appointment_payment_hold()
returns trigger language plpgsql set search_path=public as $function$
declare v_hold_minutes integer;
begin
 v_hold_minutes:=public.setting_int_for_salon(new.salon_id,'payment_hold_minutes',10);
 if tg_op='INSERT' then
   if new.status='pending' and new.payment_status='unpaid' then
     new.payment_hold_expires_at:=coalesce(new.payment_hold_expires_at,now()+make_interval(mins=>v_hold_minutes));
   end if;
 else
   if new.payment_status in ('deposit_paid','paid') or new.status in ('confirmed','completed','cancelled','no_show') then new.payment_hold_expires_at:=null; end if;
   if old.payment_hold_expires_at is not null and old.status='pending' and new.status='confirmed' and new.payment_status='unpaid' then raise exception 'deposit_required'; end if;
 end if;
 return new;
end;
$function$;
revoke all on function public.save_salon_settings(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.save_salon_settings(uuid,uuid,jsonb) to service_role;
commit;
