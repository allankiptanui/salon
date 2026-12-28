-- 0037: add break tracking and calculate actual overtime against scheduled hours.
begin;
alter table public.staff_time_entries add column if not exists break_started_at timestamptz;

create or replace function public.record_staff_time_for_salon(
  p_actor uuid,p_salon uuid,p_staff uuid,p_branch uuid,p_action text,p_reason text default null
) returns uuid
language plpgsql security definer set search_path=public
as $$
declare v_role text; v_id uuid; v_entry public.staff_time_entries%rowtype;
  v_expected integer; v_worked integer; v_actual_overtime integer;
begin
  select role into v_role from public.salon_memberships where salon_id=p_salon and user_id=p_actor and active;
  if p_actor=p_staff then
    if v_role<>'staff' then raise exception 'forbidden'; end if;
  elsif coalesce(v_role,'') not in ('manager','admin','owner') then raise exception 'forbidden'; end if;
  if v_role='manager' and not exists(select 1 from public.salon_branch_assignments
    where salon_id=p_salon and user_id=p_actor and branch_id=p_branch and active) then raise exception 'forbidden'; end if;
  if not exists(select 1 from public.staff_profiles where salon_id=p_salon and user_id=p_staff and branch_id=p_branch and active) then
    raise exception 'staff_branch_mismatch';
  end if;
  if p_action='clock_in' then
    insert into public.staff_time_entries(salon_id,branch_id,staff_id,recorded_by)
    values(p_salon,p_branch,p_staff,p_actor) returning id into v_id;
  elsif p_action='clock_out' then
    select * into v_entry from public.staff_time_entries
      where salon_id=p_salon and staff_id=p_staff and clock_out_at is null for update;
    if not found then raise exception 'no_open_shift'; end if;
    if v_entry.break_started_at is not null then raise exception 'break_still_open'; end if;
    update public.staff_time_entries set clock_out_at=now()
      where id=v_entry.id returning * into v_entry;
    v_id:=v_entry.id;
    v_worked:=greatest(0,round(extract(epoch from (v_entry.clock_out_at-v_entry.clock_in_at))/60)::integer-v_entry.break_minutes);
    select round(extract(epoch from (h.end_time-h.start_time))/60)::integer into v_expected
      from public.staff_hours h where h.salon_id=p_salon and h.staff_id=p_staff
      and h.branch_id=p_branch and h.weekday=extract(dow from (v_entry.clock_in_at at time zone 'Africa/Nairobi'))::integer;
    if v_expected is not null then
      v_actual_overtime:=greatest(0,v_worked-v_expected);
      update public.staff_overtime_requests set actual_minutes=v_actual_overtime
        where salon_id=p_salon and staff_id=p_staff and time_entry_id=v_entry.id;
    end if;
  elsif p_action='break_start' then
    update public.staff_time_entries set break_started_at=now()
      where salon_id=p_salon and staff_id=p_staff and clock_out_at is null and break_started_at is null
      returning id into v_id;
    if v_id is null then raise exception 'no_open_shift_or_break_already_open'; end if;
  elsif p_action='break_end' then
    update public.staff_time_entries set
      break_minutes=break_minutes+greatest(0,round(extract(epoch from (now()-break_started_at))/60)::integer),
      break_started_at=null
      where salon_id=p_salon and staff_id=p_staff and clock_out_at is null and break_started_at is not null
      returning id into v_id;
    if v_id is null then raise exception 'no_open_break'; end if;
  else raise exception 'invalid_action'; end if;
  insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id,meta)
  values(p_actor,p_salon,'staff.'||p_action,'staff_time_entry',v_id::text,
    jsonb_build_object('staff_id',p_staff,'branch_id',p_branch,'reason',p_reason));
  return v_id;
end $$;
revoke all on function public.record_staff_time_for_salon(uuid,uuid,uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function public.record_staff_time_for_salon(uuid,uuid,uuid,uuid,text,text) to service_role;
commit;