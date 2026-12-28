-- Correct the commission attribution validator for the current staff_services schema.
-- Active service assignments are represented by the presence of a staff_services row;
-- this table intentionally has no active boolean column.
begin;
create or replace function public.record_appointment_service_attribution_for_salon(
  p_actor uuid,p_salon uuid,p_appointment uuid,p_service uuid,p_staff uuid,p_gross_amount integer,p_reason text
) returns uuid language plpgsql security definer set search_path=public
as $patch$
declare a public.appointments%rowtype; v_role text; v_id uuid; v_total integer;
begin
  if p_gross_amount is null or p_gross_amount<0 or length(trim(coalesce(p_reason,'')))<5 or length(p_reason)>500 then
    raise exception 'invalid_commission_attribution';
  end if;
  select m.role into v_role from public.salon_memberships m
    join public.profiles p on p.id=m.user_id
    where m.salon_id=p_salon and m.user_id=p_actor and m.active
      and p.suspended_at is null and p.deleted_at is null;
  if v_role is null or v_role not in ('manager','admin','owner') then raise exception 'forbidden'; end if;
  select * into a from public.appointments where id=p_appointment and salon_id=p_salon for update;
  if not found then raise exception 'not_found'; end if;
  if a.status in ('completed','cancelled','no_show') then raise exception 'appointment_locked'; end if;
  if v_role='manager' and not exists(select 1 from public.salon_branch_assignments ba
    where ba.salon_id=p_salon and ba.user_id=p_actor and ba.branch_id=a.branch_id and ba.active) then raise exception 'forbidden'; end if;
  if not exists(select 1 from public.salon_services s where s.id=p_service and s.salon_id=p_salon and s.active and s.deleted_at is null
    and (s.branch_id is null or s.branch_id=a.branch_id)) then raise exception 'service_unavailable'; end if;
  if not exists(select 1 from public.staff_profiles sp join public.staff_services ss
    on ss.salon_id=sp.salon_id and ss.staff_id=sp.user_id
    where sp.salon_id=p_salon and sp.user_id=p_staff and sp.active and sp.branch_id=a.branch_id
      and ss.service_id=p_service) then raise exception 'staff_service_unavailable'; end if;
  select coalesce(sum(x.gross_amount),0)::integer into v_total
    from public.appointment_service_attributions x
    where x.appointment_id=a.id and not (x.service_id=p_service and x.staff_id=p_staff);
  if v_total+p_gross_amount>coalesce(a.gross_price,a.price) then raise exception 'commission_attribution_overflow'; end if;
  insert into public.appointment_service_attributions(salon_id,branch_id,appointment_id,service_id,staff_id,gross_amount,recorded_by,reason)
  values(p_salon,a.branch_id,a.id,p_service,p_staff,p_gross_amount,p_actor,trim(p_reason))
  on conflict(appointment_id,service_id,staff_id) do update
    set gross_amount=excluded.gross_amount,recorded_by=excluded.recorded_by,reason=excluded.reason
  returning id into v_id;
  insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id,meta)
  values(p_actor,p_salon,'commission.attribution.recorded','appointment_service_attribution',v_id::text,
    jsonb_build_object('appointment_id',a.id,'branch_id',a.branch_id,'service_id',p_service,'staff_id',p_staff,'gross_amount',p_gross_amount,'reason',trim(p_reason)));
  return v_id;
end $patch$;
revoke all on function public.record_appointment_service_attribution_for_salon(uuid,uuid,uuid,uuid,uuid,integer,text) from public,anon,authenticated;
grant execute on function public.record_appointment_service_attribution_for_salon(uuid,uuid,uuid,uuid,uuid,integer,text) to service_role;
commit;
