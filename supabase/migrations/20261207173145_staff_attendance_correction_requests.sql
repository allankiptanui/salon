create table if not exists public.staff_attendance_correction_requests (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null,
  branch_id uuid not null,
  staff_id uuid not null,
  time_entry_id uuid not null references public.staff_time_entries(id) on delete restrict,
  proposed_clock_in_at timestamptz not null,
  proposed_clock_out_at timestamptz not null,
  reason text not null check (length(trim(reason)) >= 8),
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  review_note text,
  reviewed_by uuid,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  constraint staff_attendance_correction_requests_review_state check (
    (status='pending' and reviewed_by is null and reviewed_at is null) or
    (status<>'pending' and reviewed_by is not null and reviewed_at is not null)
  ),
  constraint staff_attendance_correction_requests_time_range check (
    proposed_clock_out_at > proposed_clock_in_at and
    proposed_clock_out_at <= proposed_clock_in_at + interval '24 hours'
  )
);
create index if not exists staff_attendance_correction_requests_branch_status_idx
  on public.staff_attendance_correction_requests(salon_id,branch_id,status,created_at desc);
create index if not exists staff_attendance_correction_requests_staff_idx
  on public.staff_attendance_correction_requests(salon_id,staff_id,created_at desc);
alter table public.staff_attendance_correction_requests enable row level security;
revoke all on public.staff_attendance_correction_requests from public, anon, authenticated;
grant select,insert,update,delete on public.staff_attendance_correction_requests to service_role;

create or replace function public.submit_staff_attendance_correction_for_salon(
  p_actor uuid,p_salon uuid,p_entry uuid,p_clock_in_at timestamptz,p_clock_out_at timestamptz,p_reason text
) returns uuid language plpgsql security definer set search_path=public as $$
declare v_entry public.staff_time_entries%rowtype; v_id uuid; v_role text;
begin
  select role into v_role from public.salon_memberships
   where salon_id=p_salon and user_id=p_actor and active;
  if coalesce(v_role,'') <> 'staff' then raise exception 'forbidden'; end if;
  if p_reason is null or length(trim(p_reason))<8 then raise exception 'invalid_correction_reason'; end if;
  if p_clock_in_at is null or p_clock_out_at is null or p_clock_out_at<=p_clock_in_at
     or p_clock_out_at>p_clock_in_at+interval '24 hours' then raise exception 'invalid_time_range'; end if;
  select * into v_entry from public.staff_time_entries
   where id=p_entry and salon_id=p_salon and staff_id=p_actor for update;
  if not found then raise exception 'not_found'; end if;
  if not exists(select 1 from public.staff_profiles sp where sp.salon_id=p_salon
      and sp.user_id=p_actor and sp.branch_id=v_entry.branch_id and sp.active) then
    raise exception 'forbidden';
  end if;
  if exists(select 1 from public.staff_time_breaks b where b.time_entry_id=v_entry.id and b.ended_at is null)
     or v_entry.break_started_at is not null then raise exception 'break_still_open'; end if;
  if p_clock_in_at = v_entry.clock_in_at and p_clock_out_at = v_entry.clock_out_at then
    raise exception 'no_change_requested';
  end if;
  if exists(select 1 from public.staff_attendance_correction_requests r
      where r.time_entry_id=v_entry.id and r.status='pending') then raise exception 'request_pending'; end if;
  insert into public.staff_attendance_correction_requests(
    salon_id,branch_id,staff_id,time_entry_id,proposed_clock_in_at,proposed_clock_out_at,reason
  ) values(p_salon,v_entry.branch_id,p_actor,v_entry.id,p_clock_in_at,p_clock_out_at,trim(p_reason))
  returning id into v_id;
  insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id,meta)
  values(p_actor,p_salon,'staff.attendance_correction_requested','staff_attendance_correction_request',v_id::text,
    jsonb_build_object('branch_id',v_entry.branch_id,'staff_id',p_actor,'time_entry_id',v_entry.id,
      'proposed_clock_in_at',p_clock_in_at,'proposed_clock_out_at',p_clock_out_at,'reason',trim(p_reason)));
  insert into public.notifications(user_id,salon_id,title,body)
  select m.user_id,p_salon,'Attendance correction requested','A staff member submitted an attendance correction for review.'
  from public.salon_memberships m
  where m.salon_id=p_salon and m.active and m.role in ('manager','admin','owner')
    and (m.role in ('admin','owner') or exists(select 1 from public.salon_branch_assignments a
      where a.salon_id=p_salon and a.user_id=m.user_id and a.branch_id=v_entry.branch_id and a.active));
  return v_id;
end $$;

create or replace function public.review_staff_attendance_correction_for_salon(
  p_actor uuid,p_salon uuid,p_request uuid,p_decision text,p_note text default null
) returns jsonb language plpgsql security definer set search_path=public as $$
declare v_role text; v_req public.staff_attendance_correction_requests%rowtype; v_entry_id uuid;
begin
  select role into v_role from public.salon_memberships
   where salon_id=p_salon and user_id=p_actor and active;
  if coalesce(v_role,'') not in ('manager','admin','owner') then raise exception 'forbidden'; end if;
  if p_decision not in ('approved','rejected') then raise exception 'invalid_decision'; end if;
  if p_decision='rejected' and (p_note is null or length(trim(p_note))<8) then raise exception 'review_note_required'; end if;
  select * into v_req from public.staff_attendance_correction_requests
   where id=p_request and salon_id=p_salon for update;
  if not found then raise exception 'not_found'; end if;
  if v_req.status<>'pending' then raise exception 'invalid_transition'; end if;
  if v_role='manager' and not exists(select 1 from public.salon_branch_assignments a
      where a.salon_id=p_salon and a.user_id=p_actor and a.branch_id=v_req.branch_id and a.active) then
    raise exception 'forbidden';
  end if;
  if p_actor=v_req.staff_id then raise exception 'self_review_forbidden'; end if;
  if p_decision='approved' then
    select public.correct_staff_time_entry_for_salon(
      p_actor,p_salon,v_req.time_entry_id,v_req.proposed_clock_in_at,v_req.proposed_clock_out_at,
      'Staff request approved: '||v_req.reason
    ) into v_entry_id;
  end if;
  update public.staff_attendance_correction_requests set status=p_decision,review_note=nullif(trim(coalesce(p_note,'')), ''),
    reviewed_by=p_actor,reviewed_at=now() where id=v_req.id;
  insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id,meta)
  values(p_actor,p_salon,'staff.attendance_correction_'||p_decision,'staff_attendance_correction_request',v_req.id::text,
    jsonb_build_object('branch_id',v_req.branch_id,'staff_id',v_req.staff_id,'time_entry_id',v_req.time_entry_id,
      'review_note',p_note,'approved_entry_id',v_entry_id));
  insert into public.notifications(user_id,salon_id,title,body)
  values(v_req.staff_id,p_salon,
    case when p_decision='approved' then 'Attendance correction approved' else 'Attendance correction declined' end,
    case when p_decision='approved' then 'Your attendance correction was approved and applied.'
      else 'Your attendance correction was declined. Review note: '||trim(p_note) end);
  return jsonb_build_object('id',v_req.id,'status',p_decision,'time_entry_id',v_req.time_entry_id);
end $$;
revoke all on function public.submit_staff_attendance_correction_for_salon(uuid,uuid,uuid,timestamptz,timestamptz,text) from public,anon,authenticated;
revoke all on function public.review_staff_attendance_correction_for_salon(uuid,uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function public.submit_staff_attendance_correction_for_salon(uuid,uuid,uuid,timestamptz,timestamptz,text) to service_role;
grant execute on function public.review_staff_attendance_correction_for_salon(uuid,uuid,uuid,text,text) to service_role;