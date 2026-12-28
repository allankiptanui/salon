-- 0033: admin escalation for overtime and auditable commission accruals.
begin;

create or replace function public.review_staff_overtime_for_salon(
  p_actor uuid,p_salon uuid,p_request uuid,p_decision text,p_note text
) returns void
language plpgsql security definer set search_path=public
as $$
declare r public.staff_overtime_requests%rowtype; v_role text; v_final text;
begin
  select role into v_role from public.salon_memberships where salon_id=p_salon and user_id=p_actor and active;
  select * into r from public.staff_overtime_requests where id=p_request and salon_id=p_salon for update;
  if not found then raise exception 'not_found'; end if;
  if v_role='manager' then
    if not exists(select 1 from public.salon_branch_assignments where salon_id=p_salon and user_id=p_actor and branch_id=r.branch_id and active) then raise exception 'forbidden'; end if;
    if r.status<>'pending' then raise exception 'forbidden'; end if;
  elsif v_role in ('admin','owner') then
    if r.status not in ('pending','needs_admin_approval') then raise exception 'invalid_decision'; end if;
  else raise exception 'forbidden'; end if;
  if p_decision not in ('approved','rejected','needs_admin_approval') then raise exception 'invalid_decision'; end if;
  v_final:=p_decision;
  if v_role='manager' and p_decision='approved' and r.requested_minutes>120 then v_final:='needs_admin_approval'; end if;
  if v_role='manager' and p_decision='needs_admin_approval' then v_final:='needs_admin_approval'; end if;
  update public.staff_overtime_requests set status=v_final,reviewed_by=p_actor,review_note=nullif(trim(p_note),''),reviewed_at=now()
   where id=p_request and salon_id=p_salon;
  insert into public.notifications(user_id,salon_id,title,body)
  values(r.staff_id,p_salon,'Overtime request updated',
    case when v_final='needs_admin_approval' then 'Your overtime request has been escalated for admin approval.'
    else 'Your overtime request was '||v_final||'.' end);
  if v_final='needs_admin_approval' then
    insert into public.notifications(user_id,salon_id,title,body)
    select m.user_id,p_salon,'Overtime requires admin approval','A branch manager escalated an overtime request. Review it in Workforce.'
    from public.salon_memberships m where m.salon_id=p_salon and m.active and m.role in ('admin','owner') and m.user_id<>p_actor;
  end if;
end $$;

create or replace function public.accrue_staff_commission_on_completion()
returns trigger language plpgsql security definer set search_path=public
as $$
declare r public.staff_commission_rules%rowtype; v_amount integer;
begin
  if new.status<>'completed' or old.status='completed' or new.staff_id is null then return new; end if;
  select * into r from public.staff_commission_rules
  where salon_id=new.salon_id and active
    and (branch_id is null or branch_id=new.branch_id)
    and (service_id is null or service_id=new.service_id)
    and effective_from<=current_date and (effective_to is null or effective_to>=current_date)
  order by (service_id is not null) desc,(branch_id is not null) desc,effective_from desc,created_at desc
  limit 1;
  if not found then return new; end if;
  v_amount:=case when r.calculation='fixed' then round(r.rate)::integer else round(new.price*r.rate/100)::integer end;
  insert into public.staff_commission_ledger(salon_id,branch_id,staff_id,appointment_id,rule_id,basis_amount,commission_amount,currency,status)
  values(new.salon_id,new.branch_id,new.staff_id,new.id,r.id,new.price,greatest(v_amount,0),r.currency,'accrued')
  on conflict(salon_id,appointment_id,staff_id) do nothing;
  return new;
end $$;

drop trigger if exists appointments_commission_accrual on public.appointments;
create trigger appointments_commission_accrual
after update of status on public.appointments
for each row execute function public.accrue_staff_commission_on_completion();

revoke all on function public.review_staff_overtime_for_salon(uuid,uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function public.review_staff_overtime_for_salon(uuid,uuid,uuid,text,text) to service_role;
revoke all on function public.accrue_staff_commission_on_completion() from public,anon,authenticated;

commit;