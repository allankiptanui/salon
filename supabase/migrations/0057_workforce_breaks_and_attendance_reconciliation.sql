-- 0057: detailed break intervals, scheduled overtime net of unpaid breaks,
-- and manager-approved attendance corrections.
begin;

create table if not exists public.staff_time_breaks (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  branch_id uuid not null references public.salon_branches(id),
  staff_id uuid not null references public.staff_profiles(user_id),
  time_entry_id uuid not null references public.staff_time_entries(id) on delete cascade,
  started_at timestamptz not null,
  ended_at timestamptz,
  started_by uuid not null references public.profiles(id),
  ended_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  constraint staff_time_breaks_valid_range check (ended_at is null or ended_at > started_at)
);

create index if not exists staff_time_breaks_entry_started_idx
  on public.staff_time_breaks(time_entry_id, started_at);
create index if not exists staff_time_breaks_scope_started_idx
  on public.staff_time_breaks(salon_id, branch_id, staff_id, started_at desc);
create unique index if not exists staff_time_breaks_one_open_per_entry
  on public.staff_time_breaks(time_entry_id) where ended_at is null;

alter table public.staff_time_breaks enable row level security;
revoke all on public.staff_time_breaks from anon, authenticated;

create or replace function public.record_staff_time_for_salon(
  p_actor uuid,p_salon uuid,p_staff uuid,p_branch uuid,p_action text,p_reason text default null
) returns uuid
language plpgsql security definer set search_path=public
as $$
declare
  v_role text;
  v_id uuid;
  v_entry public.staff_time_entries%rowtype;
  v_break public.staff_time_breaks%rowtype;
  v_scheduled_end timestamptz;
  v_unpaid_overtime_break_minutes numeric := 0;
  v_actual_overtime integer;
  v_escalated_count integer := 0;
begin
  select role into v_role from public.salon_memberships
   where salon_id=p_salon and user_id=p_actor and active;

  if p_actor=p_staff then
    if coalesce(v_role,'')<>'staff' then raise exception 'forbidden'; end if;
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
    begin
      insert into public.staff_time_entries(salon_id,branch_id,staff_id,recorded_by)
      values(p_salon,p_branch,p_staff,p_actor) returning id into v_id;
    exception when unique_violation then
      raise exception 'shift_already_open';
    end;

  elsif p_action='clock_out' then
    select * into v_entry from public.staff_time_entries
      where salon_id=p_salon and staff_id=p_staff and clock_out_at is null for update;
    if not found then raise exception 'no_open_shift'; end if;
    if v_entry.break_started_at is not null or exists(
      select 1 from public.staff_time_breaks where time_entry_id=v_entry.id and ended_at is null
    ) then raise exception 'break_still_open'; end if;

    update public.staff_time_entries set clock_out_at=now()
      where id=v_entry.id returning * into v_entry;
    v_id:=v_entry.id;

    select ((v_entry.clock_in_at at time zone 'Africa/Nairobi')::date + h.end_time)
             at time zone 'Africa/Nairobi'
      into v_scheduled_end
      from public.staff_hours h
     where h.salon_id=p_salon and h.staff_id=p_staff
       and h.weekday=extract(dow from (v_entry.clock_in_at at time zone 'Africa/Nairobi'))::integer
     order by (h.branch_id=p_branch) desc nulls last
     limit 1;

    if v_scheduled_end is not null then
      select coalesce(sum(greatest(0,
        extract(epoch from (least(b.ended_at,v_entry.clock_out_at)-greatest(b.started_at,v_scheduled_end)))/60
      )),0)
        into v_unpaid_overtime_break_minutes
        from public.staff_time_breaks b
       where b.time_entry_id=v_entry.id and b.ended_at is not null
         and b.started_at<v_entry.clock_out_at and b.ended_at>v_scheduled_end;

      v_actual_overtime:=greatest(0,floor(
        extract(epoch from (v_entry.clock_out_at-v_scheduled_end))/60-v_unpaid_overtime_break_minutes
      )::integer);

      update public.staff_overtime_requests
         set actual_minutes=v_actual_overtime
       where salon_id=p_salon and staff_id=p_staff and time_entry_id=v_entry.id;

      update public.staff_overtime_requests
         set status='needs_admin_approval',
             reviewed_by=null,
             reviewed_at=null,
             review_note=concat_ws(' ',nullif(review_note,''),'Actual overtime exceeded the requested minutes; admin review required.')
       where salon_id=p_salon and staff_id=p_staff and time_entry_id=v_entry.id
         and status in ('pending','approved') and v_actual_overtime>requested_minutes;
      get diagnostics v_escalated_count = row_count;

      if v_escalated_count>0 then
        insert into public.notifications(user_id,salon_id,title,body)
        values(p_staff,p_salon,'Overtime escalated','Actual overtime exceeded the requested amount. An admin must review the additional time.');
        insert into public.notifications(user_id,salon_id,title,body)
        select m.user_id,p_salon,'Overtime requires admin review','Actual overtime exceeded the requested amount. Review the workforce record.'
          from public.salon_memberships m
         where m.salon_id=p_salon and m.active and m.role in ('admin','owner') and m.user_id<>p_actor;
      end if;
    end if;

  elsif p_action='break_start' then
    select * into v_entry from public.staff_time_entries
     where salon_id=p_salon and staff_id=p_staff and clock_out_at is null for update;
    if not found then raise exception 'no_open_shift'; end if;
    if v_entry.break_started_at is not null then raise exception 'no_open_shift_or_break_already_open'; end if;

    update public.staff_time_entries set break_started_at=now() where id=v_entry.id;
    insert into public.staff_time_breaks(salon_id,branch_id,staff_id,time_entry_id,started_at,started_by)
    values(p_salon,p_branch,p_staff,v_entry.id,now(),p_actor);
    v_id:=v_entry.id;

  elsif p_action='break_end' then
    select * into v_entry from public.staff_time_entries
     where salon_id=p_salon and staff_id=p_staff and clock_out_at is null for update;
    if not found or v_entry.break_started_at is null then raise exception 'no_open_break'; end if;

    select * into v_break from public.staff_time_breaks
     where time_entry_id=v_entry.id and ended_at is null for update;
    if not found then raise exception 'no_open_break'; end if;

    update public.staff_time_breaks set ended_at=now(),ended_by=p_actor
     where id=v_break.id returning * into v_break;
    update public.staff_time_entries set
      break_minutes=break_minutes+greatest(0,round(extract(epoch from (v_break.ended_at-v_break.started_at))/60)::integer),
      break_started_at=null
     where id=v_entry.id;
    v_id:=v_entry.id;

  else
    raise exception 'invalid_action';
  end if;

  insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id,meta)
  values(p_actor,p_salon,'staff.'||p_action,'staff_time_entry',v_id::text,
    jsonb_build_object('staff_id',p_staff,'branch_id',p_branch,'reason',p_reason));
  return v_id;
end $$;

create or replace function public.correct_staff_time_entry_for_salon(
  p_actor uuid,p_salon uuid,p_entry uuid,p_clock_in_at timestamptz,p_clock_out_at timestamptz,p_reason text
) returns uuid
language plpgsql security definer set search_path=public
as $$
declare
  v_role text;
  v_entry public.staff_time_entries%rowtype;
  v_scheduled_end timestamptz;
  v_unpaid_overtime_break_minutes numeric := 0;
  v_actual_overtime integer;
  v_old jsonb;
begin
  select role into v_role from public.salon_memberships
   where salon_id=p_salon and user_id=p_actor and active;
  if coalesce(v_role,'') not in ('manager','admin','owner') then raise exception 'forbidden'; end if;
  if p_reason is null or length(trim(p_reason))<8 then raise exception 'invalid_correction_reason'; end if;
  if p_clock_in_at is null or p_clock_out_at is null or p_clock_out_at<=p_clock_in_at
     or p_clock_out_at>p_clock_in_at+interval '24 hours' then
    raise exception 'invalid_time_range';
  end if;

  select * into v_entry from public.staff_time_entries
   where id=p_entry and salon_id=p_salon for update;
  if not found then raise exception 'not_found'; end if;
  if v_role='manager' and not exists(
    select 1 from public.salon_branch_assignments
     where salon_id=p_salon and user_id=p_actor and branch_id=v_entry.branch_id and active
  ) then raise exception 'forbidden'; end if;
  if exists(select 1 from public.staff_time_breaks where time_entry_id=v_entry.id and ended_at is null)
     or v_entry.break_started_at is not null then raise exception 'break_still_open'; end if;
  if exists(select 1 from public.staff_time_entries
     where salon_id=p_salon and staff_id=v_entry.staff_id and clock_out_at is null and id<>v_entry.id)
     and v_entry.clock_out_at is null then raise exception 'another_open_shift'; end if;

  v_old:=jsonb_build_object(
    'clock_in_at',v_entry.clock_in_at,'clock_out_at',v_entry.clock_out_at,
    'break_minutes',v_entry.break_minutes,'correction_reason',v_entry.correction_reason
  );

  update public.staff_time_entries set
    clock_in_at=p_clock_in_at,
    clock_out_at=p_clock_out_at,
    correction_reason=trim(p_reason),
    approved_by=p_actor,
    approved_at=now()
   where id=v_entry.id returning * into v_entry;

  select ((v_entry.clock_in_at at time zone 'Africa/Nairobi')::date + h.end_time)
           at time zone 'Africa/Nairobi'
    into v_scheduled_end
    from public.staff_hours h
   where h.salon_id=p_salon and h.staff_id=v_entry.staff_id
     and h.weekday=extract(dow from (v_entry.clock_in_at at time zone 'Africa/Nairobi'))::integer
   order by (h.branch_id=v_entry.branch_id) desc nulls last
   limit 1;

  if v_scheduled_end is not null then
    select coalesce(sum(greatest(0,
      extract(epoch from (least(b.ended_at,v_entry.clock_out_at)-greatest(b.started_at,v_scheduled_end)))/60
    )),0)
      into v_unpaid_overtime_break_minutes
      from public.staff_time_breaks b
     where b.time_entry_id=v_entry.id and b.ended_at is not null
       and b.started_at<v_entry.clock_out_at and b.ended_at>v_scheduled_end;
    v_actual_overtime:=greatest(0,floor(
      extract(epoch from (v_entry.clock_out_at-v_scheduled_end))/60-v_unpaid_overtime_break_minutes
    )::integer);
    update public.staff_overtime_requests
       set actual_minutes=v_actual_overtime
     where time_entry_id=v_entry.id and salon_id=p_salon;

    update public.staff_overtime_requests
       set status='needs_admin_approval',reviewed_by=null,reviewed_at=null,
           review_note=concat_ws(' ',nullif(review_note,''),'Corrected attendance shows overtime above the requested amount; admin review required.')
     where time_entry_id=v_entry.id and salon_id=p_salon
       and status in ('pending','approved') and v_actual_overtime>requested_minutes;
  end if;

  insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id,meta)
  values(p_actor,p_salon,'staff.attendance_corrected','staff_time_entry',v_entry.id::text,
    jsonb_build_object('reason',trim(p_reason),'before',v_old,
      'after',jsonb_build_object('clock_in_at',v_entry.clock_in_at,'clock_out_at',v_entry.clock_out_at),
      'branch_id',v_entry.branch_id,'staff_id',v_entry.staff_id));

  insert into public.notifications(user_id,salon_id,title,body)
  values(v_entry.staff_id,p_salon,'Attendance record corrected',
    'A manager corrected your clock-in or clock-out record. Reason: '||trim(p_reason));
  return v_entry.id;
end $$;

revoke all on function public.correct_staff_time_entry_for_salon(uuid,uuid,uuid,timestamptz,timestamptz,text) from public,anon,authenticated;
grant execute on function public.correct_staff_time_entry_for_salon(uuid,uuid,uuid,timestamptz,timestamptz,text) to service_role;
revoke all on function public.record_staff_time_for_salon(uuid,uuid,uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function public.record_staff_time_for_salon(uuid,uuid,uuid,uuid,text,text) to service_role;

commit;
