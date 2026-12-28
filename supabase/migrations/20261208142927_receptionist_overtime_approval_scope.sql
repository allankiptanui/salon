-- Restrict ordinary overtime approvals to assigned branch reception; admin handles escalations only.
begin;
create or replace function public.review_staff_overtime_with_status_for_salon(
  p_actor uuid,
  p_salon uuid,
  p_request uuid,
  p_decision text,
  p_note text
) returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_request public.staff_overtime_requests%rowtype;
  v_role text;
  v_final text;
begin
  if p_decision is null or p_decision not in ('approved', 'rejected', 'needs_admin_approval') then
    raise exception 'invalid_decision';
  end if;

  select m.role into v_role
    from public.salon_memberships m
   where m.salon_id = p_salon and m.user_id = p_actor and m.active;

  if v_role not in ('receptionist', 'admin') or v_role is null then
    raise exception 'forbidden';
  end if;

  select * into v_request
    from public.staff_overtime_requests
   where id = p_request and salon_id = p_salon
   for update;
  if not found then raise exception 'not_found'; end if;

  if v_role = 'receptionist' then
    if not exists (
      select 1 from public.salon_branch_assignments a
       where a.salon_id = p_salon and a.user_id = p_actor
         and a.branch_id = v_request.branch_id and a.active
    ) then raise exception 'forbidden'; end if;
    if v_request.status <> 'pending' then raise exception 'invalid_decision'; end if;
    if p_decision = 'needs_admin_approval' then raise exception 'invalid_decision'; end if;
  elsif v_request.status not in ('pending', 'needs_admin_approval') then
    raise exception 'invalid_decision';
  end if;

  v_final := p_decision;
  if v_role = 'receptionist' and p_decision = 'approved'
     and v_request.requested_minutes > 120 then
    v_final := 'needs_admin_approval';
  elsif v_role in ('admin', 'owner') and p_decision = 'needs_admin_approval' then
    raise exception 'invalid_decision';
  end if;

  update public.staff_overtime_requests
     set status = v_final,
         reviewed_by = p_actor,
         review_note = nullif(trim(coalesce(p_note, '')), ''),
         reviewed_at = now(),
         approved_at = case when v_final = 'approved' then now() else approved_at end,
         overtime_ended_at = case when v_final = 'rejected' then coalesce(overtime_ended_at, now()) else overtime_ended_at end,
         actual_minutes = case when v_final = 'rejected' then 0 else actual_minutes end
   where id = p_request and salon_id = p_salon;

  insert into public.audit_logs(actor_id, salon_id, action, entity, entity_id, meta)
  values(p_actor, p_salon, 'staff.overtime_reviewed', 'staff_overtime_request', p_request::text,
    jsonb_build_object('branch_id', v_request.branch_id, 'staff_id', v_request.staff_id,
      'from', v_request.status, 'to', v_final, 'requested_minutes', v_request.requested_minutes));

  insert into public.notifications(user_id, salon_id, title, body)
  values(v_request.staff_id, p_salon, 'Overtime request updated',
    case when v_final = 'needs_admin_approval'
      then 'Your overtime request has been escalated for admin approval.'
      else 'Your overtime request was ' || v_final || '.'
    end);

  if v_final = 'needs_admin_approval' then
    insert into public.notifications(user_id, salon_id, title, body)
    select m.user_id, p_salon, 'Overtime requires admin approval',
      'A branch overtime request requires admin review. Review it in Workforce.'
      from public.salon_memberships m
     where m.salon_id = p_salon and m.active and m.role in ('admin', 'owner') and m.user_id <> p_actor;
  end if;

  return v_final;
end;
$$;


revoke all on function public.review_staff_overtime_with_status_for_salon(uuid,uuid,uuid,text,text) from public, anon, authenticated;
grant execute on function public.review_staff_overtime_with_status_for_salon(uuid,uuid,uuid,text,text) to service_role;
commit;
