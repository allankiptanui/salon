-- 0023: enforce assigned branch access for manager appointment status changes.
begin;
create or replace function public.set_appointment_status_for_salon(p_actor uuid,p_salon uuid,p_id uuid,p_status text)
returns void language plpgsql security definer set search_path=public as $function$
declare a public.appointments%rowtype; m_role text; is_customer boolean;
begin
 select role into m_role from public.salon_memberships where salon_id=p_salon and user_id=p_actor and active;
 select exists(select 1 from public.salon_customers where salon_id=p_salon and customer_id=p_actor and active) into is_customer;
 if not exists(select 1 from public.profiles where id=p_actor and suspended_at is null and deleted_at is null) then raise exception 'forbidden'; end if;
 select * into a from public.appointments where id=p_id and salon_id=p_salon for update;
 if not found then raise exception 'not_found'; end if;
 if is_customer and m_role is null then
   if a.customer_id<>p_actor or p_status<>'cancelled' then raise exception 'forbidden'; end if;
   if a.starts_at<now()+make_interval(hours=>public.setting_int_for_salon(p_salon,'cancel_hours',2)) then raise exception 'too_late_to_cancel'; end if;
 elsif m_role='staff' then
   if a.staff_id<>p_actor then raise exception 'forbidden'; end if;
 elsif m_role='manager' then
   if not exists(select 1 from public.salon_branch_assignments where salon_id=p_salon and user_id=p_actor and branch_id=a.branch_id and active) then raise exception 'forbidden'; end if;
 elsif coalesce(m_role,'') not in ('owner','admin') then raise exception 'forbidden';
 end if;
 if not ((a.status='pending' and p_status in ('confirmed','cancelled')) or (a.status='confirmed' and p_status in ('completed','no_show','cancelled'))) then raise exception 'invalid_transition'; end if;
 if p_status='confirmed' and a.payment_status='unpaid' then raise exception 'deposit_required'; end if;
 if p_status in ('completed','no_show') and a.starts_at>now() then raise exception 'too_early'; end if;
 update public.appointments set status=p_status,updated_at=now() where id=p_id and salon_id=p_salon;
 insert into public.notifications(user_id,salon_id,title,body) values(a.customer_id,p_salon,'Appointment '||replace(p_status,'_',' '),'Your appointment status is now '||replace(p_status,'_',' ')||'.');
 insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id,meta) values(p_actor,p_salon,'appointment.'||p_status,'appointment',p_id::text,jsonb_build_object('from',a.status,'branch_id',a.branch_id));
end;
$function$;
revoke all on function public.set_appointment_status_for_salon(uuid,uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.set_appointment_status_for_salon(uuid,uuid,uuid,text) to service_role;
commit;
