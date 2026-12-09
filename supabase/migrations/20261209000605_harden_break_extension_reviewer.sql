begin;

create unique index if not exists staff_break_extension_one_emergency_per_shift
  on public.staff_break_extension_requests(time_entry_id)
  where request_kind='emergency_exception';

create or replace function public.review_staff_break_extension_for_salon(
  p_actor uuid,p_salon uuid,p_request uuid,p_decision text,p_note text default null
) returns text
language plpgsql security definer set search_path = public
as $$
declare
  v_request public.staff_break_extension_requests%rowtype;
  v_role text;
begin
  if p_decision not in ('approved','rejected') then raise exception 'invalid_decision'; end if;
  if p_decision='rejected' and length(trim(coalesce(p_note,'')))<8 then raise exception 'review_note_required'; end if;
  select role into v_role from public.salon_memberships
   where salon_id=p_salon and user_id=p_actor and active;
  select * into v_request from public.staff_break_extension_requests
   where id=p_request and salon_id=p_salon for update;
  if not found then raise exception 'request_not_found'; end if;
  if v_request.status<>'pending' then raise exception 'invalid_transition'; end if;
  if coalesce(v_role,'')<>v_request.reviewer_role then raise exception 'wrong_reviewer_role'; end if;
  if not exists(select 1 from public.salon_branch_assignments
    where salon_id=p_salon and user_id=p_actor and branch_id=v_request.branch_id and active) then
    raise exception 'forbidden';
  end if;
  if p_decision='approved' and v_request.request_kind='extension' then
    update public.staff_time_breaks
       set planned_minutes=planned_minutes+v_request.request_minutes,
           expected_end_at=greatest(coalesce(expected_end_at,now()),now())
             + make_interval(mins=>v_request.request_minutes)
     where id=v_request.break_id and ended_at is null;
    if not found then raise exception 'break_not_active'; end if;
  end if;
  update public.staff_break_extension_requests set status=p_decision,reviewed_by=p_actor,
    reviewed_at=now(),review_note=nullif(trim(coalesce(p_note,'')),'') where id=p_request;
  insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id,meta)
  values(p_actor,p_salon,'workforce.break_extension_reviewed','staff_break_extension_request',
    p_request::text,jsonb_build_object('branch_id',v_request.branch_id,'staff_id',v_request.staff_id,
      'break_id',v_request.break_id,'decision',p_decision,'request_kind',v_request.request_kind,
      'request_minutes',v_request.request_minutes,'reviewer_role',v_request.reviewer_role));
  insert into public.notifications(user_id,salon_id,title,body)
  values(v_request.staff_id,p_salon,
    case when v_request.request_kind='emergency_exception' then 'Emergency break exception reviewed'
      else 'Break extension '||p_decision end,
    case when v_request.request_kind='emergency_exception' and p_decision='approved'
      then 'Your emergency exception was approved and recorded for audit. Actual break time above 40 minutes remains unpaid.'
      when v_request.request_kind='emergency_exception'
      then 'Your emergency exception was not approved. The recorded break duration remains unchanged.'
      when p_decision='approved' then 'Your additional break time is approved. The break timer has been extended.'
      else 'Your additional break time was declined. End your break when ready.' end);
  return p_decision;
end;
$$;

revoke all on function public.review_staff_break_extension_for_salon(uuid,uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function public.review_staff_break_extension_for_salon(uuid,uuid,uuid,text,text) to service_role;

commit;