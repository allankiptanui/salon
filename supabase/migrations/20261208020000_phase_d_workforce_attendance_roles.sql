-- Phase D: extend the existing attendance ledger to every operational workforce role.
-- Existing stylist time entries remain the source of truth; this does not create a parallel ledger.
begin;

alter table public.staff_time_entries drop constraint if exists staff_time_entries_staff_id_fkey;
alter table public.staff_time_entries
  add constraint staff_time_entries_staff_id_fkey foreign key (staff_id) references public.profiles(id);

alter table public.staff_time_breaks drop constraint if exists staff_time_breaks_staff_id_fkey;
alter table public.staff_time_breaks
  add constraint staff_time_breaks_staff_id_fkey foreign key (staff_id) references public.profiles(id);

create or replace function public.record_workforce_time_for_salon(
  p_actor uuid,p_salon uuid,p_staff uuid,p_branch uuid,p_action text,p_reason text default null
) returns uuid
language plpgsql security definer set search_path=public
as $$
declare
  v_role text;
  v_id uuid;
  v_entry public.staff_time_entries%rowtype;
  v_break public.staff_time_breaks%rowtype;
  v_break_count integer;
  v_break_duration integer;
  v_title text;
  v_body text;
begin
  select role into v_role from public.salon_memberships
   where salon_id=p_salon and user_id=p_actor and active;
  if not found or p_actor<>p_staff then raise exception 'forbidden'; end if;
  if v_role not in ('staff','receptionist','manager','admin','owner') then raise exception 'forbidden'; end if;

  if not exists(select 1 from public.salon_branches
    where id=p_branch and salon_id=p_salon and active) then raise exception 'staff_branch_mismatch'; end if;

  if v_role in ('staff') then
    if not exists(select 1 from public.staff_profiles
      where salon_id=p_salon and user_id=p_staff and branch_id=p_branch and active) then
      raise exception 'staff_branch_mismatch';
    end if;
  elsif v_role in ('manager','receptionist') then
    if not exists(select 1 from public.salon_branch_assignments
      where salon_id=p_salon and user_id=p_staff and branch_id=p_branch and active) then
      raise exception 'staff_branch_mismatch';
    end if;
  elsif v_role in ('admin','owner') then
    null;
  end if;

  if p_action='clock_in' then
    if exists(select 1 from public.staff_time_entries
      where salon_id=p_salon and staff_id=p_staff and clock_out_at is null) then
      raise exception 'shift_already_open';
    end if;
    insert into public.staff_time_entries(salon_id,branch_id,staff_id,recorded_by)
    values(p_salon,p_branch,p_staff,p_actor) returning id into v_id;
    v_title:='Workforce clock-in recorded';
    v_body:=format('%s clocked in at %s.',v_role,p_branch);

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
    v_title:='Workforce clock-out recorded';
    v_body:=format('%s clocked out from %s.',v_role,p_branch);

  elsif p_action='break_start' then
    select * into v_entry from public.staff_time_entries
      where salon_id=p_salon and staff_id=p_staff and clock_out_at is null for update;
    if not found then raise exception 'no_open_shift'; end if;
    if v_entry.break_started_at is not null then raise exception 'break_already_open'; end if;
    select count(*) into v_break_count from public.staff_time_breaks where time_entry_id=v_entry.id;
    if v_break_count>=2 or v_entry.break_minutes>=40 then raise exception 'break_limit_reached'; end if;
    update public.staff_time_entries set break_started_at=now() where id=v_entry.id;
    insert into public.staff_time_breaks(salon_id,branch_id,staff_id,time_entry_id,started_at,started_by)
    values(p_salon,p_branch,p_staff,v_entry.id,now(),p_actor);
    v_id:=v_entry.id;
    v_title:='Workforce break started';
    v_body:=format('%s started a break at %s.',v_role,p_branch);

  elsif p_action='break_end' then
    select * into v_entry from public.staff_time_entries
      where salon_id=p_salon and staff_id=p_staff and clock_out_at is null for update;
    if not found or v_entry.break_started_at is null then raise exception 'no_open_break'; end if;
    select * into v_break from public.staff_time_breaks
      where time_entry_id=v_entry.id and ended_at is null for update;
    if not found then raise exception 'no_open_break'; end if;
    v_break_duration:=greatest(0,round(extract(epoch from (now()-v_break.started_at))/60)::integer);
    if v_entry.break_minutes+v_break_duration>40 then raise exception 'break_limit_exceeded'; end if;
    update public.staff_time_breaks set ended_at=now(),ended_by=p_actor where id=v_break.id;
    update public.staff_time_entries set
      break_minutes=break_minutes+v_break_duration,
      break_started_at=null where id=v_entry.id;
    v_id:=v_entry.id;
    v_title:='Workforce break ended';
    v_body:=format('%s ended a break at %s.',v_role,p_branch);
  else
    raise exception 'invalid_action';
  end if;

  -- Notify branch managers for staff/receptionist activity; notify admins for manager activity.
  if v_role in ('staff','receptionist') then
    insert into public.notifications(user_id,salon_id,title,body)
    select distinct a.user_id,p_salon,v_title,v_body
      from public.salon_branch_assignments a
      join public.salon_memberships m on m.salon_id=a.salon_id and m.user_id=a.user_id
     where a.salon_id=p_salon and a.branch_id=p_branch and a.active and m.active and m.role='manager'
       and a.user_id<>p_actor;
    insert into public.notifications(user_id,salon_id,title,body)
    select distinct m.user_id,p_salon,v_title,v_body from public.salon_memberships m
     where m.salon_id=p_salon and m.active and m.role in ('admin','owner') and m.user_id<>p_actor;
  elsif v_role='manager' then
    insert into public.notifications(user_id,salon_id,title,body)
    select m.user_id,p_salon,v_title,v_body from public.salon_memberships m
     where m.salon_id=p_salon and m.active and m.role in ('admin','owner') and m.user_id<>p_actor;
  end if;

  insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id,meta)
  values(p_actor,p_salon,'workforce.'||p_action,'staff_time_entry',v_id::text,
    jsonb_build_object('workforce_role',v_role,'staff_id',p_staff,'branch_id',p_branch,'reason',p_reason));
  return v_id;
end $$;

revoke all on function public.record_workforce_time_for_salon(uuid,uuid,uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function public.record_workforce_time_for_salon(uuid,uuid,uuid,uuid,text,text) to service_role;

commit;
