-- 0056: calculate overtime from the scheduled finish, not total shift duration.
begin;

alter table public.staff_overtime_requests
  drop constraint if exists staff_overtime_requests_actual_minutes_check;
alter table public.staff_overtime_requests
  add constraint staff_overtime_requests_actual_minutes_check
  check (actual_minutes is null or actual_minutes >= 0);

create or replace function public.record_staff_time_for_salon(
  p_actor uuid,p_salon uuid,p_staff uuid,p_branch uuid,p_action text,p_reason text default null
) returns uuid
language plpgsql security definer set search_path=public
as $$
declare
  v_role text;
  v_id uuid;
  v_entry public.staff_time_entries%rowtype;
  v_scheduled_end timestamptz;
  v_actual_overtime integer;
  v_escalated_count integer;
begin
  select role into v_role from public.salon_memberships
   where salon_id=p_salon and user_id=p_actor and active;

  if p_actor=p_staff then
    if v_role<>'staff' then raise exception 'forbidden'; end if;
  elsif coalesce(v_role,'') not in ('manager','admin','owner') then
    raise exception 'forbidden';
  end if;

  if v_role='manager' and not exists(
    select 1 from public.salon_branch_assignments
    where salon_id=p_salon and user_id=p_actor and branch_id=p_branch and active
  ) then raise exception 'forbidden'; end if;

  if not exists(
    select 1 from public.staff_profiles
    where salon_id=p_salon and user_id=p_staff and branch_id=p_branch and active
  ) then raise exception 'staff_branch_mismatch'; end if;

  if p_action='clock_in' then
    if exists(select 1 from public.staff_time_entries
      where salon_id=p_salon and staff_id=p_staff and clock_out_at is null) then
      raise exception 'shift_already_open';
    end if;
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

    -- Overtime is time worked after the scheduled local finish, not
    -- total worked time minus scheduled duration (which misses late arrivals).
    select ((v_entry.clock_in_at at time zone 'Africa/Nairobi')::date + h.end_time)
             at time zone 'Africa/Nairobi'
      into v_scheduled_end
      from public.staff_hours h
     where h.salon_id=p_salon and h.staff_id=p_staff
       and h.branch_id=p_branch
       and h.weekday=extract(dow from (v_entry.clock_in_at at time zone 'Africa/Nairobi'))::integer;

    if v_scheduled_end is not null then
      v_actual_overtime:=greatest(0,floor(extract(epoch from (v_entry.clock_out_at-v_scheduled_end))/60)::integer);
      update public.staff_overtime_requests
         set actual_minutes=v_actual_overtime
       where salon_id=p_salon and staff_id=p_staff and time_entry_id=v_entry.id;

      -- If actual overtime exceeds the approved/requested amount, escalate
      -- instead of silently treating the extra time as authorised.
      update public.staff_overtime_requests
         set status='needs_admin_approval',
             reviewed_by=null,
             reviewed_at=null,
             review_note=concat_ws(' ',nullif(review_note,''),'Actual overtime exceeded the requested minutes; admin review required.')
       where salon_id=p_salon and staff_id=p_staff and time_entry_id=v_entry.id
         and status='approved' and v_actual_overtime>requested_minutes
      ;
      get diagnostics v_escalated_count = row_count;

      if coalesce(v_escalated_count,0)>0 then
        insert into public.notifications(user_id,salon_id,title,body)
        values(p_staff,p_salon,'Overtime escalated','Actual overtime exceeded the approved request. An admin must review the additional time.');
        insert into public.notifications(user_id,salon_id,title,body)
        select m.user_id,p_salon,'Overtime requires admin review','Actual overtime exceeded the approved request. Review the workforce record.'
          from public.salon_memberships m
         where m.salon_id=p_salon and m.active and m.role in ('admin','owner') and m.user_id<>p_actor;
      end if;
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

  else
    raise exception 'invalid_action';
  end if;

  insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id,meta)
  values(p_actor,p_salon,'staff.'||p_action,'staff_time_entry',v_id::text,
    jsonb_build_object('staff_id',p_staff,'branch_id',p_branch,'reason',p_reason));
  return v_id;
end $$;

create or replace function public.submit_staff_overtime_for_salon(
  p_actor uuid,p_salon uuid,p_branch uuid,p_minutes integer,p_reason text,p_time_entry uuid default null
) returns uuid
language plpgsql security definer set search_path=public
as $$
declare
  v_role text;
  v_entry public.staff_time_entries%rowtype;
  v_id uuid;
begin
  select role into v_role from public.salon_memberships
   where salon_id=p_salon and user_id=p_actor and active;
  if coalesce(v_role,'')<>'staff' then raise exception 'forbidden'; end if;
  if p_minutes not between 1 and 720 or length(trim(coalesce(p_reason,'')))<8 then
    raise exception 'invalid_request';
  end if;
  if p_time_entry is null then raise exception 'open_shift_required'; end if;

  select * into v_entry from public.staff_time_entries
   where id=p_time_entry and salon_id=p_salon and staff_id=p_actor
     and branch_id=p_branch and clock_out_at is null
   for update;
  if not found then raise exception 'invalid_time_entry'; end if;

  if exists(select 1 from public.staff_overtime_requests
    where salon_id=p_salon and staff_id=p_actor and time_entry_id=p_time_entry
      and status in ('pending','approved','needs_admin_approval')) then
    raise exception 'overtime_request_exists';
  end if;

  insert into public.staff_overtime_requests(salon_id,branch_id,staff_id,time_entry_id,requested_minutes,reason)
  values(p_salon,v_entry.branch_id,p_actor,p_time_entry,p_minutes,trim(p_reason))
  returning id into v_id;

  insert into public.notifications(user_id,salon_id,title,body)
  select m.user_id,p_salon,'Overtime approval requested','A staff member submitted an overtime request for your branch.'
    from public.salon_branch_assignments m
   where m.salon_id=p_salon and m.branch_id=v_entry.branch_id and m.active and m.user_id<>p_actor;
  return v_id;
end $$;

revoke all on function public.submit_staff_overtime_for_salon(uuid,uuid,uuid,integer,text,uuid) from public,anon,authenticated;
grant execute on function public.submit_staff_overtime_for_salon(uuid,uuid,uuid,integer,text,uuid) to service_role;

revoke all on function public.record_staff_time_for_salon(uuid,uuid,uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function public.record_staff_time_for_salon(uuid,uuid,uuid,uuid,text,text) to service_role;

commit;
