-- Snapshot the monetary value of future deposit waivers for auditable reporting.
begin;
alter table public.appointments
  add column if not exists deposit_waived_amount integer;
alter table public.appointments
  drop constraint if exists appointments_deposit_waived_amount_check;
alter table public.appointments
  add constraint appointments_deposit_waived_amount_check
  check (deposit_waived_amount is null or deposit_waived_amount>=0);

create or replace function public.manager_waive_appointment_deposit_for_salon(
  p_actor uuid,p_salon uuid,p_appointment uuid,p_reason text,p_policy text
) returns void language plpgsql security definer set search_path=public
as $waiver$
declare a public.appointments%rowtype; v_role text; v_deposit_amount integer; v_percent integer;
begin
 select role into v_role from public.salon_memberships
  where salon_id=p_salon and user_id=p_actor and active;
 if coalesce(v_role,'') not in ('manager','admin','owner') then raise exception 'forbidden'; end if;
 select * into a from public.appointments where id=p_appointment and salon_id=p_salon for update;
 if not found then raise exception 'not_found'; end if;
 if v_role='manager' and not exists(select 1 from public.salon_branch_assignments
   where salon_id=p_salon and user_id=p_actor and branch_id=a.branch_id and active) then raise exception 'forbidden'; end if;
 if a.status not in ('pending','confirmed') then raise exception 'invalid_status'; end if;
 if a.payment_status in ('deposit_paid','paid') then raise exception 'deposit_already_paid'; end if;
 if length(trim(coalesce(p_reason,'')))<8 then raise exception 'reason_required'; end if;
 if public.setting_int_for_salon(p_salon,'deposit_waiver_enabled',1)<>1 then raise exception 'waiver_policy_disabled'; end if;
 if coalesce(p_policy,'manager_discretion') not in ('manager_discretion','loyalty_reward','service_recovery') then raise exception 'invalid_waiver_policy'; end if;
 if p_policy='loyalty_reward' and (select count(*) from public.appointments x where x.salon_id=p_salon and x.customer_id=a.customer_id and x.status='completed') < public.setting_int_for_salon(p_salon,'deposit_waiver_loyalty_min_visits',5) then raise exception 'waiver_policy_not_met'; end if;
 if p_policy='service_recovery' and not exists(select 1 from public.appointment_reviews r where r.salon_id=p_salon and r.customer_id=a.customer_id and r.status='published' and r.rating<=2 and r.created_at>=now()-interval '90 days') then raise exception 'waiver_policy_not_met'; end if;
 v_percent:=greatest(1,least(100,public.setting_int_for_salon(p_salon,'deposit_percent',30)));
 v_deposit_amount:=ceil(a.price*v_percent/100.0)::integer;
 update public.appointments set deposit_waived_at=now(),deposit_waived_by=p_actor,
   deposit_waiver_reason=trim(p_reason),deposit_waiver_policy=nullif(trim(p_policy),''),
   deposit_waived_amount=v_deposit_amount,
   payment_status='deposit_paid',status=case when status='pending' then 'confirmed' else status end,
   payment_hold_expires_at=null,updated_at=now()
 where id=p_appointment and salon_id=p_salon;
 insert into public.appointment_workflow_events(salon_id,appointment_id,actor_id,event_type,from_status,to_status,reason,metadata)
 values(p_salon,p_appointment,p_actor,'deposit_waived',a.status,
   case when a.status='pending' then 'confirmed' else a.status end,trim(p_reason),
   jsonb_build_object('policy',p_policy,'priority_disclosure_required',true,'deposit_waived_amount',v_deposit_amount));
 insert into public.notifications(user_id,salon_id,title,body)
 values(a.customer_id,p_salon,'Deposit waived',
   'The salon has waived the deposit for your appointment. The remaining service balance is still payable.');
 insert into public.notifications(user_id,salon_id,title,body)
 select m.user_id,p_salon,'Deposit waiver recorded','A manager/admin waived the deposit for an appointment. Review the appointment history for the reason.'
 from public.salon_memberships m where m.salon_id=p_salon and m.active and m.role in ('owner','admin') and m.user_id<>p_actor;
 insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id,meta)
 values(p_actor,p_salon,'appointment.deposit_waived','appointment',p_appointment::text,
   jsonb_build_object('reason',trim(p_reason),'policy',p_policy,'branch_id',a.branch_id,'deposit_waived_amount',v_deposit_amount));
end $waiver$;
revoke all on function public.manager_waive_appointment_deposit_for_salon(uuid,uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function public.manager_waive_appointment_deposit_for_salon(uuid,uuid,uuid,text,text) to service_role;
commit;
