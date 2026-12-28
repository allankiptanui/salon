create table if not exists public.staff_missed_clock_in_requests (
 id uuid primary key default gen_random_uuid(),
 salon_id uuid not null,
 branch_id uuid not null,
 staff_id uuid not null,
 claimed_clock_in_at timestamptz not null,
 claimed_clock_out_at timestamptz,
 reason text not null check(length(trim(reason))>=8),
 status text not null default 'pending' check(status in ('pending','approved','rejected')),
 review_note text,
 reviewed_by uuid,
 reviewed_at timestamptz,
 created_time_entry_id uuid references public.staff_time_entries(id) on delete restrict,
 created_at timestamptz not null default now(),
 constraint staff_missed_clock_in_request_time_check check(
 claimed_clock_in_at<=now() and claimed_clock_in_at>=now()-interval '7 days' and
 (claimed_clock_out_at is null or (claimed_clock_out_at>claimed_clock_in_at and claimed_clock_out_at<=claimed_clock_in_at+interval '24 hours'))),
 constraint staff_missed_clock_in_request_review_check check(
 (status='pending' and reviewed_by is null and reviewed_at is null and created_time_entry_id is null)
 or (status='approved' and reviewed_by is not null and reviewed_at is not null and created_time_entry_id is not null)
 or (status='rejected' and reviewed_by is not null and reviewed_at is not null and created_time_entry_id is null))
);
create unique index if not exists staff_missed_clock_in_one_pending_per_staff
 on public.staff_missed_clock_in_requests(salon_id,staff_id) where status='pending';
create index if not exists staff_missed_clock_in_branch_status_idx
 on public.staff_missed_clock_in_requests(salon_id,branch_id,status,created_at desc);
alter table public.staff_missed_clock_in_requests enable row level security;
revoke all on public.staff_missed_clock_in_requests from public,anon,authenticated;
grant select,insert,update,delete on public.staff_missed_clock_in_requests to service_role;

create or replace function public.submit_staff_missed_clock_in_for_salon(
 p_actor uuid,p_salon uuid,p_branch uuid,p_clock_in_at timestamptz,p_clock_out_at timestamptz,p_reason text
) returns uuid language plpgsql security definer set search_path=public as $$
declare v_id uuid;
begin
 if not exists(select 1 from public.salon_memberships where salon_id=p_salon and user_id=p_actor and active and role='staff') then raise exception 'forbidden'; end if;
 if not exists(select 1 from public.staff_profiles where salon_id=p_salon and user_id=p_actor and branch_id=p_branch and active) then raise exception 'staff_branch_mismatch'; end if;
 if p_reason is null or length(trim(p_reason))<8 then raise exception 'invalid_reason'; end if;
 if p_clock_in_at is null or p_clock_in_at>now() or p_clock_in_at<now()-interval '7 days'
    or (p_clock_out_at is not null and (p_clock_out_at<=p_clock_in_at or p_clock_out_at>p_clock_in_at+interval '24 hours' or p_clock_out_at>now())) then
   raise exception 'invalid_time_range';
 end if;
 if exists(select 1 from public.staff_time_entries e where e.salon_id=p_salon and e.staff_id=p_actor
   and tstzrange(e.clock_in_at,coalesce(e.clock_out_at,'infinity'::timestamptz),'[)') &&
       tstzrange(p_clock_in_at,coalesce(p_clock_out_at,'infinity'::timestamptz),'[)')) then raise exception 'attendance_overlap'; end if;
 insert into public.staff_missed_clock_in_requests(salon_id,branch_id,staff_id,claimed_clock_in_at,claimed_clock_out_at,reason)
 values(p_salon,p_branch,p_actor,p_clock_in_at,p_clock_out_at,trim(p_reason)) returning id into v_id;
 insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id,meta)
 values(p_actor,p_salon,'staff.missed_clock_in_requested','staff_missed_clock_in_request',v_id::text,
 jsonb_build_object('branch_id',p_branch,'claimed_clock_in_at',p_clock_in_at,'claimed_clock_out_at',p_clock_out_at,'reason',trim(p_reason)));
 insert into public.notifications(user_id,salon_id,title,body)
 select m.user_id,p_salon,'Missed clock-in request','A staff member submitted a missed clock-in request for review.'
 from public.salon_memberships m where m.salon_id=p_salon and m.active and m.role in ('manager','admin','owner')
 and (m.role in ('admin','owner') or exists(select 1 from public.salon_branch_assignments a where a.salon_id=p_salon and a.user_id=m.user_id and a.branch_id=p_branch and a.active));
 return v_id;
end $$;

create or replace function public.review_staff_missed_clock_in_for_salon(
 p_actor uuid,p_salon uuid,p_request uuid,p_decision text,p_note text default null
) returns jsonb language plpgsql security definer set search_path=public as $$
declare v_role text; v_req public.staff_missed_clock_in_requests%rowtype; v_entry uuid;
begin
 select role into v_role from public.salon_memberships where salon_id=p_salon and user_id=p_actor and active;
 if coalesce(v_role,'') not in ('manager','admin','owner') then raise exception 'forbidden'; end if;
 if p_decision not in ('approved','rejected') then raise exception 'invalid_decision'; end if;
 if p_decision='rejected' and (p_note is null or length(trim(p_note))<8) then raise exception 'review_note_required'; end if;
 select * into v_req from public.staff_missed_clock_in_requests where id=p_request and salon_id=p_salon for update;
 if not found then raise exception 'not_found'; end if;
 if v_req.status<>'pending' then raise exception 'invalid_transition'; end if;
 if v_role='manager' and not exists(select 1 from public.salon_branch_assignments a where a.salon_id=p_salon and a.user_id=p_actor and a.branch_id=v_req.branch_id and a.active) then raise exception 'forbidden'; end if;
 if p_actor=v_req.staff_id then raise exception 'self_review_forbidden'; end if;
 if p_decision='approved' then
   if exists(select 1 from public.staff_time_entries e where e.salon_id=p_salon and e.staff_id=v_req.staff_id
     and tstzrange(e.clock_in_at,coalesce(e.clock_out_at,'infinity'::timestamptz),'[)') &&
         tstzrange(v_req.claimed_clock_in_at,coalesce(v_req.claimed_clock_out_at,'infinity'::timestamptz),'[)')) then raise exception 'attendance_overlap'; end if;
   insert into public.staff_time_entries(salon_id,branch_id,staff_id,clock_in_at,clock_out_at,break_minutes,recorded_by,correction_reason,approved_by,approved_at)
   values(v_req.salon_id,v_req.branch_id,v_req.staff_id,v_req.claimed_clock_in_at,v_req.claimed_clock_out_at,0,p_actor,
     'Missed clock-in approved: '||v_req.reason,p_actor,now()) returning id into v_entry;
 end if;
 update public.staff_missed_clock_in_requests set status=p_decision,review_note=nullif(trim(coalesce(p_note,'')),''),reviewed_by=p_actor,reviewed_at=now(),created_time_entry_id=v_entry where id=v_req.id;
 insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id,meta)
 values(p_actor,p_salon,'staff.missed_clock_in_'||p_decision,'staff_missed_clock_in_request',v_req.id::text,
 jsonb_build_object('branch_id',v_req.branch_id,'staff_id',v_req.staff_id,'claimed_clock_in_at',v_req.claimed_clock_in_at,
 'claimed_clock_out_at',v_req.claimed_clock_out_at,'review_note',p_note,'created_time_entry_id',v_entry));
 insert into public.notifications(user_id,salon_id,title,body)
 values(v_req.staff_id,p_salon,case when p_decision='approved' then 'Missed clock-in approved' else 'Missed clock-in declined' end,
 case when p_decision='approved' then 'Your missed clock-in was verified and added to your attendance record.'
 else 'Your missed clock-in request was declined. Review note: '||trim(p_note) end);
 return jsonb_build_object('id',v_req.id,'status',p_decision,'time_entry_id',v_entry);
end $$;
revoke all on function public.submit_staff_missed_clock_in_for_salon(uuid,uuid,uuid,timestamptz,timestamptz,text) from public,anon,authenticated;
revoke all on function public.review_staff_missed_clock_in_for_salon(uuid,uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function public.submit_staff_missed_clock_in_for_salon(uuid,uuid,uuid,timestamptz,timestamptz,text) to service_role;
grant execute on function public.review_staff_missed_clock_in_for_salon(uuid,uuid,uuid,text,text) to service_role;