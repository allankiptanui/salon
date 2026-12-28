-- 0059: admin-approved permanent staff transfers with booking/attendance safeguards.
begin;

create table if not exists public.staff_transfer_requests (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  staff_id uuid not null references public.staff_profiles(user_id),
  source_branch_id uuid not null references public.salon_branches(id),
  target_branch_id uuid not null references public.salon_branches(id),
  requested_by uuid not null references public.profiles(id),
  effective_date date not null,
  reason text not null check (char_length(trim(reason)) between 8 and 1000),
  status text not null default 'pending' check (status in ('pending','approved','rejected','cancelled')),
  reviewed_by uuid references public.profiles(id),
  reviewed_at timestamptz,
  review_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint staff_transfer_distinct_branches check (source_branch_id <> target_branch_id)
);

create index if not exists staff_transfer_review_idx
  on public.staff_transfer_requests(salon_id,status,created_at desc);
create index if not exists staff_transfer_staff_idx
  on public.staff_transfer_requests(salon_id,staff_id,created_at desc);

alter table public.staff_transfer_requests enable row level security;
revoke all on public.staff_transfer_requests from anon,authenticated;

create or replace function public.request_staff_transfer_for_salon(
  p_actor uuid,p_salon uuid,p_staff uuid,p_source_branch uuid,p_target_branch uuid,
  p_effective_date date,p_reason text
) returns uuid
language plpgsql security definer set search_path=public
as $$
declare
  v_role text;
  v_staff_branch uuid;
  v_id uuid;
begin
  select role into v_role from public.salon_memberships
   where salon_id=p_salon and user_id=p_actor and active;
  if coalesce(v_role,'') not in ('manager','admin','owner') then raise exception 'forbidden'; end if;
  if p_effective_date is null or p_effective_date < (now() at time zone 'Africa/Nairobi')::date then
    raise exception 'invalid_effective_date';
  end if;
  if p_reason is null or char_length(trim(p_reason))<8 or char_length(trim(p_reason))>1000 then
    raise exception 'invalid_reason';
  end if;
  if p_source_branch=p_target_branch then raise exception 'same_branch'; end if;
  if v_role='manager' and not exists(
    select 1 from public.salon_branch_assignments
    where salon_id=p_salon and user_id=p_actor and branch_id=p_source_branch and active
  ) then raise exception 'forbidden'; end if;
  if not exists(select 1 from public.salon_branches where id=p_source_branch and salon_id=p_salon and active)
     or not exists(select 1 from public.salon_branches where id=p_target_branch and salon_id=p_salon and active) then
    raise exception 'invalid_branch';
  end if;
  select branch_id into v_staff_branch from public.staff_profiles
   where salon_id=p_salon and user_id=p_staff and active for update;
  if not found or v_staff_branch is distinct from p_source_branch then raise exception 'staff_branch_mismatch'; end if;
  if not exists(select 1 from public.salon_memberships where salon_id=p_salon and user_id=p_staff and role='staff' and active) then
    raise exception 'staff_membership_inactive';
  end if;
  if exists(select 1 from public.staff_transfer_requests where salon_id=p_salon and staff_id=p_staff and status='pending') then
    raise exception 'transfer_already_pending';
  end if;
  insert into public.staff_transfer_requests(
    salon_id,staff_id,source_branch_id,target_branch_id,requested_by,effective_date,reason
  ) values(p_salon,p_staff,p_source_branch,p_target_branch,p_actor,p_effective_date,trim(p_reason))
  returning id into v_id;
  insert into public.notifications(user_id,salon_id,title,body)
  select m.user_id,p_salon,'Staff transfer approval required',
    'A branch manager submitted a permanent staff transfer for admin review.'
  from public.salon_memberships m where m.salon_id=p_salon and m.role in ('admin','owner') and m.active;
  insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id,meta)
  values(p_actor,p_salon,'staff.transfer_requested','staff_transfer_request',v_id::text,
    jsonb_build_object('staff_id',p_staff,'source_branch_id',p_source_branch,'target_branch_id',p_target_branch,'effective_date',p_effective_date));
  return v_id;
end $$;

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
        and a.starts_at>=v_effective) then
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

revoke all on function public.request_staff_transfer_for_salon(uuid,uuid,uuid,uuid,uuid,date,text) from public,anon,authenticated;
grant execute on function public.request_staff_transfer_for_salon(uuid,uuid,uuid,uuid,uuid,date,text) to service_role;
revoke all on function public.review_staff_transfer_for_salon(uuid,uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function public.review_staff_transfer_for_salon(uuid,uuid,uuid,text,text) to service_role;

commit;