-- 0060: prevent early execution of future-dated staff transfers.
create or replace function public.review_staff_transfer_for_salon(
  p_actor uuid,p_salon uuid,p_request uuid,p_decision text,p_note text default null
) returns uuid
language plpgsql security definer set search_path=public
as $$
declare
  v_role text;
  v_request public.staff_transfer_requests%rowtype;
  v_effective timestamptz;
begin
  select role into v_role from public.salon_memberships
   where salon_id=p_salon and user_id=p_actor and active;
  if coalesce(v_role,'') not in ('admin','owner') then raise exception 'forbidden'; end if;
  if p_decision not in ('approved','rejected') then raise exception 'invalid_decision'; end if;
  if p_note is not null and char_length(p_note)>1000 then raise exception 'invalid_note'; end if;
  select * into v_request from public.staff_transfer_requests
   where id=p_request and salon_id=p_salon for update;
  if not found then raise exception 'not_found'; end if;
  if v_request.status<>'pending' then raise exception 'invalid_transition'; end if;
  v_effective:=v_request.effective_date::timestamp at time zone 'Africa/Nairobi';

  if p_decision='approved' then
    if v_request.effective_date>(now() at time zone 'Africa/Nairobi')::date then
      raise exception 'effective_date_not_reached';
    end if;
    perform 1 from public.staff_profiles where salon_id=p_salon and user_id=v_request.staff_id
      and active and branch_id=v_request.source_branch_id for update;
    if not found then raise exception 'staff_branch_mismatch'; end if;
    if not exists(select 1 from public.salon_branches where id=v_request.target_branch_id and salon_id=p_salon and active) then
      raise exception 'invalid_target_branch';
    end if;
    if exists(select 1 from public.staff_time_entries e
      where e.salon_id=p_salon and e.staff_id=v_request.staff_id and e.clock_out_at is null) then
      raise exception 'open_shift';
    end if;
    if exists(select 1 from public.appointments a
      where a.salon_id=p_salon and a.staff_id=v_request.staff_id
        and a.status in ('pending','confirmed','arrived','waiting','in_service')
        and a.ends_at>v_effective) then
      raise exception 'future_appointments_conflict';
    end if;
    if exists(select 1 from public.staff_time_off_requests r
      where r.salon_id=p_salon and r.staff_id=v_request.staff_id
        and r.status in ('pending','approved') and r.end_at>v_effective) then
      raise exception 'future_time_off_conflict';
    end if;
    update public.staff_profiles set branch_id=v_request.target_branch_id
     where salon_id=p_salon and user_id=v_request.staff_id and branch_id=v_request.source_branch_id;
    update public.staff_hours set branch_id=v_request.target_branch_id
     where salon_id=p_salon and staff_id=v_request.staff_id and branch_id=v_request.source_branch_id;
  end if;

  update public.staff_transfer_requests set status=p_decision,reviewed_by=p_actor,reviewed_at=now(),
    review_note=nullif(trim(coalesce(p_note,'')),''),updated_at=now()
   where id=v_request.id and salon_id=p_salon;
  insert into public.notifications(user_id,salon_id,title,body)
  values(v_request.staff_id,p_salon,'Staff transfer '||p_decision,
    case when p_decision='approved' then 'Your permanent branch transfer has been approved. Your active branch and weekly hours have been updated.'
    else 'Your permanent branch transfer request was declined. Contact your manager for details.' end);
  insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id,meta)
  values(p_actor,p_salon,'staff.transfer_'||p_decision,'staff_transfer_request',v_request.id::text,
    jsonb_build_object('staff_id',v_request.staff_id,'source_branch_id',v_request.source_branch_id,
      'target_branch_id',v_request.target_branch_id,'effective_date',v_request.effective_date,'review_note',p_note));
  return v_request.id;
end $$;
revoke all on function public.review_staff_transfer_for_salon(uuid,uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function public.review_staff_transfer_for_salon(uuid,uuid,uuid,text,text) to service_role;