-- 0043: safe, atomic customer/manager rescheduling with availability revalidation.
begin;
create or replace function public.reschedule_appointment_for_salon(
 p_actor uuid,p_salon uuid,p_appointment uuid,p_new_start timestamptz,p_reason text default null
) returns timestamptz
language plpgsql security definer set search_path=public
as $$
declare a public.appointments%rowtype;v_role text;v_customer boolean;v_duration integer;v_new_end timestamptz;
begin
 select role into v_role from public.salon_memberships where salon_id=p_salon and user_id=p_actor and active;
 select exists(select 1 from public.salon_customers where salon_id=p_salon and customer_id=p_actor and active) into v_customer;
 select * into a from public.appointments where id=p_appointment and salon_id=p_salon for update;
 if not found then raise exception 'not_found';end if;
 if v_customer and v_role is null then
  if a.customer_id<>p_actor or a.status not in ('pending','confirmed') then raise exception 'forbidden';end if;
  if a.starts_at<now()+make_interval(hours=>public.setting_int_for_salon(p_salon,'cancel_hours',2)) then raise exception 'too_late_to_reschedule';end if;
  if a.payment_status='unpaid' and a.payment_hold_expires_at is not null and a.payment_hold_expires_at<now() then raise exception 'payment_hold_expired';end if;
 elsif v_role='manager' then
  if not exists(select 1 from public.salon_branch_assignments where salon_id=p_salon and user_id=p_actor and branch_id=a.branch_id and active) then raise exception 'forbidden';end if;
 elsif v_role not in ('owner','admin') then raise exception 'forbidden';end if;
 if a.status not in ('pending','confirmed') or a.service_started_at is not null then raise exception 'invalid_status';end if;
 if p_new_start<=now() then raise exception 'start_must_be_future';end if;
 if p_new_start=a.starts_at then raise exception 'same_slot';end if;
 v_duration:=coalesce(a.service_duration_min_snapshot,round(extract(epoch from (a.ends_at-a.starts_at))/60)::integer,30);
 v_new_end:=p_new_start+make_interval(mins=>v_duration);
 if not exists(select 1 from public.get_slots_for_salon(p_salon,a.branch_id,a.service_id,a.staff_id,(p_new_start at time zone 'Africa/Nairobi')::date) s where s.slot=p_new_start) then
  raise exception 'slot_unavailable';
 end if;
 update public.appointments set starts_at=p_new_start,ends_at=v_new_end,updated_at=now() where id=a.id and salon_id=p_salon;
 insert into public.appointment_workflow_events(salon_id,appointment_id,actor_id,event_type,from_status,to_status,reason,metadata)
 values(p_salon,a.id,p_actor,'appointment_rescheduled',a.status,a.status,coalesce(nullif(trim(p_reason),''),'Customer rescheduled'),
  jsonb_build_object('old_start',a.starts_at,'new_start',p_new_start,'old_end',a.ends_at,'new_end',v_new_end,'branch_id',a.branch_id));
 insert into public.notifications(user_id,salon_id,title,body)
 values(a.customer_id,p_salon,'Appointment rescheduled','Your appointment has been moved to '||to_char(p_new_start at time zone 'Africa/Nairobi','DD Mon YYYY HH12:MI AM')||'.'),
       (a.staff_id,p_salon,'Appointment rescheduled','A booking on your schedule has moved to '||to_char(p_new_start at time zone 'Africa/Nairobi','DD Mon YYYY HH12:MI AM')||'.');
 insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id,meta)
 values(p_actor,p_salon,'appointment.rescheduled','appointment',a.id::text,jsonb_build_object('old_start',a.starts_at,'new_start',p_new_start,'branch_id',a.branch_id,'reason',p_reason));
 return v_new_end;
end $$;
revoke all on function public.reschedule_appointment_for_salon(uuid,uuid,uuid,timestamp with time zone,text) from public,anon,authenticated;
grant execute on function public.reschedule_appointment_for_salon(uuid,uuid,uuid,timestamp with time zone,text) to service_role;
commit;