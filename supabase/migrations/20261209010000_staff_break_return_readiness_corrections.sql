-- Auditable break return requests, explicit booking readiness, and break-end corrections.
begin;

alter table public.staff_time_entries
  add column if not exists ready_for_bookings_at timestamptz;
alter table public.staff_time_entries
  alter column ready_for_bookings_at set default now();

-- Existing open shifts that are not currently on a break remain ready.
update public.staff_time_entries e
   set ready_for_bookings_at = coalesce(e.ready_for_bookings_at, e.clock_in_at)
 where e.clock_out_at is null
   and e.break_started_at is null
   and not exists (
     select 1 from public.staff_time_breaks b
      where b.time_entry_id = e.id and b.ended_at is null
   );

create table if not exists public.staff_break_return_requests (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  branch_id uuid not null references public.salon_branches(id),
  staff_id uuid not null references public.profiles(id),
  break_id uuid not null references public.staff_time_breaks(id),
  requested_by uuid not null references public.profiles(id),
  request_type text not null check (request_type in ('customer','urgent')),
  reason text not null,
  status text not null default 'pending'
    check (status in ('pending','accepted','declined','expired','cancelled')),
  responded_at timestamptz,
  created_at timestamptz not null default now(),
  constraint staff_break_return_reason_check check (length(trim(reason)) >= 8),
  constraint staff_break_return_response_check check (
    (status = 'pending' and responded_at is null)
    or status <> 'pending'
  )
);

create unique index if not exists staff_break_return_one_pending_per_break
  on public.staff_break_return_requests(break_id) where status = 'pending';
create index if not exists staff_break_return_branch_created_idx
  on public.staff_break_return_requests(salon_id, branch_id, created_at desc);

create table if not exists public.staff_break_correction_requests (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  branch_id uuid not null references public.salon_branches(id),
  staff_id uuid not null references public.profiles(id),
  break_id uuid not null references public.staff_time_breaks(id),
  time_entry_id uuid not null references public.staff_time_entries(id),
  original_ended_at timestamptz,
  proposed_ended_at timestamptz not null,
  reason text not null,
  status text not null default 'pending'
    check (status in ('pending','approved','rejected')),
  requested_at timestamptz not null default now(),
  reviewed_by uuid references public.profiles(id),
  reviewed_at timestamptz,
  review_note text,
  constraint staff_break_correction_reason_check check (length(trim(reason)) >= 8),
  constraint staff_break_correction_review_check check (
    (status = 'pending' and reviewed_by is null and reviewed_at is null)
    or status <> 'pending'
  )
);

create unique index if not exists staff_break_correction_one_pending_per_break
  on public.staff_break_correction_requests(break_id) where status = 'pending';
create index if not exists staff_break_correction_branch_pending_idx
  on public.staff_break_correction_requests(salon_id, branch_id, requested_at desc)
  where status = 'pending';

alter table public.staff_break_return_requests enable row level security;
alter table public.staff_break_correction_requests enable row level security;
revoke all on public.staff_break_return_requests from anon, authenticated;
revoke all on public.staff_break_correction_requests from anon, authenticated;
grant select on public.staff_break_return_requests, public.staff_break_correction_requests to service_role;

-- Break rows are the source of truth. A newly started break suspends booking readiness;
-- ending the break expires outstanding return requests but does not restore readiness.
create or replace function public.sync_staff_break_readiness_and_requests()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_request public.staff_break_return_requests%rowtype;
begin
  if tg_op = 'INSERT' then
    update public.staff_time_entries
       set ready_for_bookings_at = null
     where id = new.time_entry_id;
    return new;
  end if;

  if tg_op = 'UPDATE' and old.ended_at is null and new.ended_at is not null then
    for v_request in
      select * from public.staff_break_return_requests
       where break_id = new.id and status = 'pending'
       for update
    loop
      update public.staff_break_return_requests
         set status = 'expired', responded_at = now()
       where id = v_request.id;
      insert into public.notifications(user_id, salon_id, title, body)
      values(v_request.requested_by, new.salon_id, 'Break return request expired',
        'The stylist ended the break before responding, so the return request expired.');
      insert into public.audit_logs(actor_id, salon_id, action, entity, entity_id, meta)
      values(coalesce(new.ended_by,new.staff_id), new.salon_id, 'workforce.break_return_expired',
        'staff_break_return_request', v_request.id::text,
        jsonb_build_object('branch_id',new.branch_id,'break_id',new.id,'staff_id',new.staff_id));
    end loop;
  end if;
  return new;
end;
$$;

drop trigger if exists staff_break_readiness_after_insert on public.staff_time_breaks;
create trigger staff_break_readiness_after_insert
after insert on public.staff_time_breaks
for each row execute function public.sync_staff_break_readiness_and_requests();

drop trigger if exists staff_break_return_expiry_after_end on public.staff_time_breaks;
create trigger staff_break_return_expiry_after_end
after update of ended_at on public.staff_time_breaks
for each row execute function public.sync_staff_break_readiness_and_requests();

create or replace function public.request_staff_break_return_for_salon(
  p_actor uuid, p_salon uuid, p_break uuid, p_request_type text, p_reason text
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_break public.staff_time_breaks%rowtype;
  v_role text;
  v_entry_id uuid;
  v_id uuid;
begin
  if p_request_type not in ('customer','urgent')
     or length(trim(coalesce(p_reason,''))) < 8 then
    raise exception 'invalid_request';
  end if;

  select role into v_role from public.salon_memberships
   where salon_id = p_salon and user_id = p_actor and active;
  if v_role not in ('receptionist','manager') or v_role is null then raise exception 'forbidden'; end if;
  if p_request_type = 'urgent' and v_role <> 'manager' then raise exception 'urgent_manager_only'; end if;

  select time_entry_id into v_entry_id
    from public.staff_time_breaks
   where id = p_break and salon_id = p_salon;
  if not found then raise exception 'break_not_active'; end if;
  perform 1 from public.staff_time_entries
   where id = v_entry_id and salon_id = p_salon and clock_out_at is null
   for update;
  if not found then raise exception 'break_not_active'; end if;
  select * into v_break from public.staff_time_breaks
   where id = p_break and salon_id = p_salon and ended_at is null
   for update;
  if not found then raise exception 'break_not_active'; end if;

  if not exists (
    select 1 from public.salon_branch_assignments a
     where a.salon_id = p_salon and a.user_id = p_actor
       and a.branch_id = v_break.branch_id and a.active
  ) then raise exception 'forbidden'; end if;

  insert into public.staff_break_return_requests(
    salon_id, branch_id, staff_id, break_id, requested_by, request_type, reason
  ) values (
    p_salon, v_break.branch_id, v_break.staff_id, v_break.id, p_actor, p_request_type, trim(p_reason)
  ) returning id into v_id;

  insert into public.notifications(user_id, salon_id, title, body)
  values (
    v_break.staff_id, p_salon,
    case when p_request_type = 'urgent' then 'Urgent return request' else 'Customer return request' end,
    case when p_request_type = 'urgent'
      then 'Your manager has requested an urgent return from break. Respond in Workforce; your break will not end automatically.'
      else 'Reception has received a customer request for you to return. Respond in Workforce; your break will not end automatically.'
    end
  );

  insert into public.audit_logs(actor_id, salon_id, action, entity, entity_id, meta)
  values(p_actor, p_salon, 'workforce.break_return_requested',
    'staff_break_return_request', v_id::text,
    jsonb_build_object('branch_id',v_break.branch_id,'staff_id',v_break.staff_id,
      'break_id',v_break.id,'request_type',p_request_type));
  return v_id;
end;
$$;

create or replace function public.respond_staff_break_return_for_salon(
  p_actor uuid, p_salon uuid, p_request uuid, p_decision text
) returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_request public.staff_break_return_requests%rowtype;
  v_break_id uuid;
  v_entry_id uuid;
  v_break_ended_at timestamptz;
begin
  if p_decision not in ('accepted','declined') then raise exception 'invalid_decision'; end if;

  select break_id into v_break_id
    from public.staff_break_return_requests
   where id = p_request and salon_id = p_salon and staff_id = p_actor;
  if not found then raise exception 'not_found'; end if;
  select time_entry_id into v_entry_id from public.staff_time_breaks
   where id = v_break_id and salon_id = p_salon;
  if not found then raise exception 'not_found'; end if;

  perform 1 from public.staff_time_entries
   where id = v_entry_id and salon_id = p_salon for update;
  select ended_at into v_break_ended_at from public.staff_time_breaks
   where id = v_break_id and salon_id = p_salon for update;
  if not found then raise exception 'not_found'; end if;

  select * into v_request from public.staff_break_return_requests
   where id = p_request and salon_id = p_salon and staff_id = p_actor
   for update;
  if not found then raise exception 'not_found'; end if;
  if v_request.status <> 'pending' then raise exception 'invalid_transition'; end if;
  if v_break_ended_at is not null then
    update public.staff_break_return_requests
       set status = 'expired', responded_at = now() where id = p_request;
    insert into public.notifications(user_id, salon_id, title, body)
    values(v_request.requested_by, p_salon, 'Break return request expired',
      'The stylist ended the break before responding, so the return request expired.');
    insert into public.audit_logs(actor_id, salon_id, action, entity, entity_id, meta)
    values(p_actor, p_salon, 'workforce.break_return_expired',
      'staff_break_return_request', p_request::text,
      jsonb_build_object('branch_id',v_request.branch_id,'break_id',v_request.break_id));
    return 'expired';
  end if;

  update public.staff_break_return_requests
     set status = p_decision, responded_at = now()
   where id = p_request;

  insert into public.notifications(user_id, salon_id, title, body)
  values(v_request.requested_by, p_salon, 'Break return request ' || p_decision,
    'The stylist has ' || p_decision || ' the request. The break remains active until the stylist ends it.');
  insert into public.audit_logs(actor_id, salon_id, action, entity, entity_id, meta)
  values(p_actor, p_salon, 'workforce.break_return_responded',
    'staff_break_return_request', p_request::text,
    jsonb_build_object('branch_id',v_request.branch_id,'decision',p_decision,
      'break_id',v_request.break_id));
  return p_decision;
end;
$$;

create or replace function public.confirm_staff_ready_for_bookings_for_salon(
  p_actor uuid, p_salon uuid, p_time_entry uuid
) returns timestamptz
language plpgsql
security definer
set search_path = public
as $$
declare
  v_entry public.staff_time_entries%rowtype;
  v_ready timestamptz;
begin
  select * into v_entry
    from public.staff_time_entries
   where id = p_time_entry and salon_id = p_salon and staff_id = p_actor
     and clock_out_at is null
   for update;
  if not found then raise exception 'open_shift_not_found'; end if;
  if v_entry.break_started_at is not null or exists (
    select 1 from public.staff_time_breaks b
     where b.time_entry_id = v_entry.id and b.ended_at is null
  ) then raise exception 'break_still_active'; end if;
  if not exists (
    select 1 from public.staff_time_breaks b
     where b.time_entry_id = v_entry.id and b.ended_at is not null
  ) then raise exception 'break_not_completed'; end if;
  if v_entry.ready_for_bookings_at is not null then
    return v_entry.ready_for_bookings_at;
  end if;

  v_ready := now();
  update public.staff_time_entries
     set ready_for_bookings_at = v_ready
   where id = v_entry.id;
  insert into public.audit_logs(actor_id, salon_id, action, entity, entity_id, meta)
  values(p_actor, p_salon, 'workforce.break_readiness_confirmed',
    'staff_time_entry', p_time_entry::text,
    jsonb_build_object('branch_id',v_entry.branch_id,'ready_for_bookings_at',v_ready));
  return v_ready;
end;
$$;

create or replace function public.submit_staff_break_correction_for_salon(
  p_actor uuid, p_salon uuid, p_break uuid, p_proposed_ended_at timestamptz, p_reason text
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_break public.staff_time_breaks%rowtype;
  v_entry public.staff_time_entries%rowtype;
  v_entry_id uuid;
  v_id uuid;
begin
  if length(trim(coalesce(p_reason,''))) < 8 then raise exception 'invalid_reason'; end if;
  if p_proposed_ended_at is null or p_proposed_ended_at > now() then raise exception 'invalid_time'; end if;

  select time_entry_id into v_entry_id from public.staff_time_breaks
   where id = p_break and salon_id = p_salon and staff_id = p_actor;
  if not found then raise exception 'not_found'; end if;
  select * into v_entry from public.staff_time_entries
   where id = v_entry_id and salon_id = p_salon and staff_id = p_actor
   for update;
  if not found then raise exception 'not_found'; end if;
  select * into v_break from public.staff_time_breaks
   where id = p_break and salon_id = p_salon and staff_id = p_actor
   for update;
  if not found then raise exception 'not_found'; end if;

  if p_proposed_ended_at <= v_break.started_at
     or p_proposed_ended_at < v_entry.clock_in_at
     or (v_entry.clock_out_at is not null and p_proposed_ended_at > v_entry.clock_out_at) then
    raise exception 'invalid_time';
  end if;
  if exists (
    select 1 from public.staff_time_breaks other_break
     where other_break.time_entry_id = v_entry.id and other_break.id <> v_break.id
       and tstzrange(other_break.started_at,coalesce(other_break.ended_at,now()),'[)')
           && tstzrange(v_break.started_at,p_proposed_ended_at,'[)')
  ) then raise exception 'invalid_time_overlap'; end if;
  if v_break.ended_at is not distinct from p_proposed_ended_at then raise exception 'no_change'; end if;

  insert into public.staff_break_correction_requests(
    salon_id, branch_id, staff_id, break_id, time_entry_id,
    original_ended_at, proposed_ended_at, reason
  ) values (
    p_salon, v_break.branch_id, p_actor, v_break.id, v_entry.id,
    v_break.ended_at, p_proposed_ended_at, trim(p_reason)
  ) returning id into v_id;

  insert into public.notifications(user_id, salon_id, title, body)
  select distinct a.user_id, p_salon, 'Break correction awaiting review',
    'A stylist submitted a break-end timestamp correction for your branch.'
    from public.salon_branch_assignments a
    join public.salon_memberships m on m.salon_id = a.salon_id and m.user_id = a.user_id
   where a.salon_id = p_salon and a.branch_id = v_break.branch_id
     and a.active and m.active and m.role in ('receptionist','manager')
     and a.user_id <> p_actor;

  insert into public.audit_logs(actor_id, salon_id, action, entity, entity_id, meta)
  values(p_actor, p_salon, 'workforce.break_correction_requested',
    'staff_break_correction_request', v_id::text,
    jsonb_build_object('branch_id',v_break.branch_id,'break_id',v_break.id,
      'original_ended_at',v_break.ended_at,'proposed_ended_at',p_proposed_ended_at));
  return v_id;
end;
$$;

create or replace function public.review_staff_break_correction_for_salon(
  p_actor uuid, p_salon uuid, p_request uuid, p_decision text, p_note text default null
) returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_request public.staff_break_correction_requests%rowtype;
  v_role text;
  v_break public.staff_time_breaks%rowtype;
  v_entry public.staff_time_entries%rowtype;
  v_entry_id uuid;
  v_break_id uuid;
  v_total integer;
begin
  if p_decision not in ('approved','rejected') then raise exception 'invalid_decision'; end if;
  if p_decision = 'rejected' and length(trim(coalesce(p_note,''))) < 8 then
    raise exception 'review_note_required';
  end if;

  select role into v_role from public.salon_memberships
   where salon_id = p_salon and user_id = p_actor and active;
  if v_role not in ('receptionist','manager') or v_role is null then raise exception 'forbidden'; end if;

  select time_entry_id,break_id into v_entry_id,v_break_id
    from public.staff_break_correction_requests
   where id = p_request and salon_id = p_salon;
  if not found then raise exception 'not_found'; end if;

  select * into v_entry from public.staff_time_entries
   where id = v_entry_id and salon_id = p_salon for update;
  if not found then raise exception 'not_found'; end if;
  select * into v_break from public.staff_time_breaks
   where id = v_break_id and salon_id = p_salon for update;
  if not found then raise exception 'not_found'; end if;
  select * into v_request from public.staff_break_correction_requests
   where id = p_request and salon_id = p_salon for update;
  if not found then raise exception 'not_found'; end if;

  if v_request.status <> 'pending' then raise exception 'invalid_transition'; end if;
  if v_request.staff_id = p_actor then raise exception 'self_review_forbidden'; end if;
  if not exists (
    select 1 from public.salon_branch_assignments a
     where a.salon_id = p_salon and a.user_id = p_actor
       and a.branch_id = v_request.branch_id and a.active
  ) then raise exception 'forbidden'; end if;

  if p_decision = 'approved' then
    if v_request.proposed_ended_at <= v_break.started_at
       or v_request.proposed_ended_at > now()
       or v_request.proposed_ended_at < v_entry.clock_in_at
       or (v_entry.clock_out_at is not null and v_request.proposed_ended_at > v_entry.clock_out_at) then
      raise exception 'invalid_time';
    end if;
    if exists (
      select 1 from public.staff_time_breaks other_break
       where other_break.time_entry_id = v_entry.id and other_break.id <> v_break.id
         and tstzrange(other_break.started_at,coalesce(other_break.ended_at,now()),'[)')
             && tstzrange(v_break.started_at,v_request.proposed_ended_at,'[)')
    ) then raise exception 'invalid_time_overlap'; end if;

    update public.staff_time_breaks
       set ended_at = v_request.proposed_ended_at,
           ended_by = p_actor,
           overrun_minutes = greatest(0,
             round(extract(epoch from (v_request.proposed_ended_at - started_at))/60)::integer - planned_minutes),
           overrun_flagged_at = case
             when round(extract(epoch from (v_request.proposed_ended_at - started_at))/60)::integer > planned_minutes
             then now() else null end
     where id = v_request.break_id;

    select coalesce(floor(sum(extract(epoch from upper(merged_interval)-lower(merged_interval)))/60)::integer,0)
      into v_total
      from unnest((
        select range_agg(tstzrange(
          greatest(b.started_at,v_entry.clock_in_at),
          least(b.ended_at,coalesce(v_entry.clock_out_at,now())),
          '[)'
        ))
          from public.staff_time_breaks b
         where b.time_entry_id = v_request.time_entry_id
           and b.ended_at is not null
           and least(b.ended_at,coalesce(v_entry.clock_out_at,now())) > greatest(b.started_at,v_entry.clock_in_at)
      )) as merged(merged_interval);

    update public.staff_time_entries
       set break_minutes = v_total,
           break_started_at = case when break_started_at = v_break.started_at then null else break_started_at end
     where id = v_request.time_entry_id;
  end if;

  update public.staff_break_correction_requests
     set status = p_decision, reviewed_by = p_actor, reviewed_at = now(),
         review_note = nullif(trim(coalesce(p_note,'')),'')
   where id = p_request;

  insert into public.audit_logs(actor_id, salon_id, action, entity, entity_id, meta)
  values(p_actor, p_salon, 'workforce.break_correction_reviewed',
    'staff_break_correction_request', p_request::text,
    jsonb_build_object('branch_id',v_request.branch_id,'staff_id',v_request.staff_id,
      'break_id',v_request.break_id,'decision',p_decision,
      'original_ended_at',v_request.original_ended_at,
      'proposed_ended_at',v_request.proposed_ended_at,
      'recalculated_break_minutes',case when p_decision='approved' then v_total else null end));

  insert into public.notifications(user_id, salon_id, title, body)
  values(v_request.staff_id, p_salon, 'Break correction ' || p_decision,
    case when p_decision='approved'
      then 'Your break-end correction was approved. Your recorded break total has been recalculated. Confirm readiness for bookings in Workforce if you are returning from this break.'
      else 'Your break-end correction was rejected. Review the manager or receptionist note in Workforce.'
    end);
  return p_decision;
end;
$$;

-- Walk-in creation uses a separate atomic RPC rather than get_slots_for_salon.
-- Enforce the same readiness rule inside that transaction as well as in its availability API.
create or replace function public.book_walk_in_appointment_for_salon(
  p_actor uuid, p_salon uuid, p_branch uuid, p_customer uuid, p_service uuid,
  p_staff uuid, p_start timestamptz, p_notes text, p_key text
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text;
  v_service public.salon_services%rowtype;
  v_id uuid;
  v_existing public.appointments%rowtype;
  v_hold integer;
  v_local_start timestamp;
  v_local_end timestamp;
begin
  select role into v_role from public.salon_memberships
   where salon_id=p_salon and user_id=p_actor and active;
  if coalesce(v_role,'') not in ('owner','admin','manager','receptionist') then raise exception 'forbidden'; end if;
  if not exists(select 1 from public.profiles where id=p_actor and suspended_at is null and deleted_at is null) then raise exception 'forbidden'; end if;
  if v_role in ('manager','receptionist') and not exists(
    select 1 from public.salon_branch_assignments
     where salon_id=p_salon and user_id=p_actor and branch_id=p_branch and active
  ) then raise exception 'forbidden'; end if;
  if not exists(select 1 from public.salon_branches where id=p_branch and salon_id=p_salon and active) then raise exception 'branch_not_found'; end if;
  if not exists(select 1 from public.salon_customers where salon_id=p_salon and customer_id=p_customer and active) then raise exception 'customer_not_found'; end if;
  if length(coalesce(p_key,''))<8 or length(p_key)>100 then raise exception 'invalid_idempotency_key'; end if;

  select * into v_existing from public.appointments
   where salon_id=p_salon and customer_id=p_customer and idempotency_key=p_key;
  if found then
    if v_existing.service_id<>p_service or v_existing.staff_id<>p_staff or v_existing.starts_at<>p_start then
      raise exception 'idempotency_key_conflict';
    end if;
    return v_existing.id;
  end if;

  select * into v_service from public.salon_services
   where id=p_service and salon_id=p_salon and (branch_id=p_branch or branch_id is null)
     and active and deleted_at is null;
  if not found then raise exception 'service_unavailable'; end if;
  if not exists(
    select 1 from public.staff_profiles sp
    join public.salon_memberships sm on sm.salon_id=sp.salon_id and sm.user_id=sp.user_id
      and sm.active and sm.role='staff'
    join public.staff_services ss on ss.salon_id=sp.salon_id and ss.staff_id=sp.user_id
      and ss.service_id=p_service
    where sp.salon_id=p_salon and sp.branch_id=p_branch and sp.user_id=p_staff and sp.active
  ) then raise exception 'stylist_unavailable'; end if;

  if exists(
    select 1 from public.staff_time_entries t
     where t.salon_id=p_salon and t.branch_id=p_branch and t.staff_id=p_staff
       and t.clock_out_at is null and t.ready_for_bookings_at is null
  ) then raise exception 'stylist_unavailable'; end if;

  if p_start<now()-interval '5 minutes' or p_start>now()+interval '2 hours' then raise exception 'walk_in_time_invalid'; end if;
  v_local_start:=p_start at time zone 'Africa/Nairobi';
  v_local_end:=v_local_start+make_interval(mins=>v_service.duration_min);
  if not exists(
    select 1 from public.staff_hours h
     where h.salon_id=p_salon and h.branch_id=p_branch and h.staff_id=p_staff
       and h.weekday=extract(dow from v_local_start)::integer
       and v_local_start::time>=h.start_time and v_local_end::time<=h.end_time
  ) then raise exception 'stylist_off_shift'; end if;
  if exists(
    select 1 from public.staff_time_entries t
     where t.salon_id=p_salon and t.branch_id=p_branch and t.staff_id=p_staff
       and (t.clock_in_at at time zone 'Africa/Nairobi')::date=(p_start at time zone 'Africa/Nairobi')::date
       and t.clock_in_at=(select max(t2.clock_in_at) from public.staff_time_entries t2
         where t2.salon_id=p_salon and t2.branch_id=p_branch and t2.staff_id=p_staff
           and (t2.clock_in_at at time zone 'Africa/Nairobi')::date=(p_start at time zone 'Africa/Nairobi')::date)
       and t.clock_out_at is not null
       and p_start+make_interval(mins=>v_service.duration_min)>t.clock_out_at
  ) then raise exception 'stylist_off_shift'; end if;
  if exists(
    select 1 from public.staff_time_off_requests r
     where r.salon_id=p_salon and r.branch_id=p_branch and r.staff_id=p_staff
       and r.status='approved'
       and tstzrange(r.start_at,r.end_at,'[)')&&tstzrange(p_start,p_start+make_interval(mins=>v_service.duration_min),'[)')
  ) then raise exception 'stylist_unavailable'; end if;
  if exists(
    select 1 from public.appointments a where a.salon_id=p_salon and a.branch_id=p_branch
      and a.staff_id=p_staff and a.status in ('pending','confirmed','arrived','waiting','in_service')
      and tstzrange(a.starts_at,a.ends_at)&&tstzrange(p_start,p_start+make_interval(mins=>v_service.duration_min))
  ) then raise exception 'slot_unavailable'; end if;

  v_hold:=greatest(1,least(60,public.setting_int_for_salon(p_salon,'payment_hold_minutes',10)));
  begin
    insert into public.appointments(
      customer_id,staff_id,service_id,starts_at,ends_at,price,notes,idempotency_key,
      salon_id,branch_id,payment_hold_expires_at,service_duration_min_snapshot
    ) values(
      p_customer,p_staff,p_service,p_start,p_start+make_interval(mins=>v_service.duration_min),v_service.price,
      left('Walk-in · '||coalesce(p_notes,''),500),p_key,p_salon,p_branch,
      now()+make_interval(mins=>v_hold),v_service.duration_min
    ) on conflict(customer_id,idempotency_key) where idempotency_key is not null
      do nothing returning id into v_id;
  exception when exclusion_violation then raise exception 'slot_unavailable';
  end;
  if v_id is null then
    select id into v_id from public.appointments
     where salon_id=p_salon and customer_id=p_customer and idempotency_key=p_key;
  end if;
  if v_id is null then raise exception 'slot_unavailable'; end if;

  insert into public.notifications(user_id,salon_id,title,body)
  values(p_customer,p_salon,'Walk-in booking created',
    v_service.name||' at '||to_char(p_start at time zone 'Africa/Nairobi','DD Mon YYYY HH24:MI')
    ||'. Pay the configured deposit within '||v_hold::text||' minutes to secure the appointment.'),
    (p_staff,p_salon,'Walk-in appointment added','A walk-in booking was added to your schedule.');
  insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id,meta)
  values(p_actor,p_salon,'appointment.walk_in_created','appointment',v_id::text,
    jsonb_build_object('branch_id',p_branch,'customer_id',p_customer,'staff_id',p_staff,'service_id',p_service,
      'payment_hold_expires_at',now()+make_interval(mins=>v_hold)));
  return v_id;
end;
$$;

-- Booking slots remain unavailable after a break ends until the stylist explicitly confirms readiness.
create or replace function public.get_slots_for_salon(
  p_salon uuid, p_branch uuid, p_service uuid, p_staff uuid, p_date date
) returns table(slot timestamptz)
language sql
stable
security definer
set search_path = public
as $$
  with svc as (
    select duration_min from public.salon_services
     where id=p_service and salon_id=p_salon and active and deleted_at is null
       and (branch_id is null or branch_id=p_branch)
  ), hrs as (
    select (p_date+h.start_time) at time zone 'Africa/Nairobi' as s,
      least(
        (p_date+h.end_time) at time zone 'Africa/Nairobi',
        coalesce((
          select case when latest.clock_out_at is null
            then (p_date+h.end_time) at time zone 'Africa/Nairobi'
            else least(latest.clock_out_at,(p_date+h.end_time) at time zone 'Africa/Nairobi')
          end
          from (
            select t.clock_out_at from public.staff_time_entries t
             where t.salon_id=h.salon_id and t.branch_id=h.branch_id and t.staff_id=h.staff_id
               and (t.clock_in_at at time zone 'Africa/Nairobi')::date=p_date
             order by t.clock_in_at desc limit 1
          ) latest
        ),(p_date+h.end_time) at time zone 'Africa/Nairobi')
      ) as e
    from public.staff_hours h
    join public.staff_profiles sp on sp.user_id=h.staff_id and sp.salon_id=h.salon_id and sp.active
    join public.staff_services ss on ss.salon_id=h.salon_id and ss.staff_id=h.staff_id and ss.service_id=p_service
    where h.salon_id=p_salon and h.branch_id=p_branch and h.staff_id=p_staff
      and h.weekday=extract(dow from p_date)::integer and sp.branch_id=p_branch
  ), grid as (
    select g as slot,g+make_interval(mins=>(select duration_min from svc)) as slot_end,hrs.e
      from hrs,generate_series(hrs.s,hrs.e,interval '30 minutes') g
     where exists(select 1 from svc)
  )
  select grid.slot from grid
   where grid.slot_end<=grid.e
     and grid.slot>now()+make_interval(mins=>public.setting_int_for_salon(p_salon,'lead_minutes',60))
     and not exists (
       select 1 from public.appointments a
        where a.salon_id=p_salon and a.branch_id=p_branch and a.staff_id=p_staff
          and a.status in ('pending','confirmed','arrived','waiting','in_service')
          and tstzrange(a.starts_at,a.ends_at,'[)')&&tstzrange(grid.slot,grid.slot_end,'[)')
     )
     and not exists (
       select 1 from public.staff_time_off_requests r
        where r.salon_id=p_salon and r.branch_id=p_branch and r.staff_id=p_staff
          and r.status='approved'
          and tstzrange(r.start_at,r.end_at,'[)')&&tstzrange(grid.slot,grid.slot_end,'[)')
     )
     and not exists (
       select 1 from public.staff_time_entries active_shift
        where active_shift.salon_id=p_salon and active_shift.branch_id=p_branch
          and active_shift.staff_id=p_staff and active_shift.clock_out_at is null
          and active_shift.ready_for_bookings_at is null
          and p_date=(now() at time zone 'Africa/Nairobi')::date
     )
   order by grid.slot;
$$;

-- Final database-level guard closes the race between availability lookup and booking insert.
-- Lock the active attendance row in the same order used by break start/end RPCs.
create or replace function public.enforce_staff_booking_readiness()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_booking_day date;
begin
  v_booking_day := (new.starts_at at time zone 'Africa/Nairobi')::date;
  if v_booking_day = (now() at time zone 'Africa/Nairobi')::date then
    perform 1 from public.staff_time_entries t
     where t.salon_id = new.salon_id and t.branch_id = new.branch_id
       and t.staff_id = new.staff_id and t.clock_out_at is null
       and (t.clock_in_at at time zone 'Africa/Nairobi')::date = v_booking_day
     for update;

    if exists (
      select 1 from public.staff_time_entries t
       where t.salon_id = new.salon_id and t.branch_id = new.branch_id
         and t.staff_id = new.staff_id and t.clock_out_at is null
         and t.ready_for_bookings_at is null
         and (t.clock_in_at at time zone 'Africa/Nairobi')::date = v_booking_day
    ) then
      raise exception 'slot_unavailable';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists appointments_require_staff_booking_readiness on public.appointments;
create trigger appointments_require_staff_booking_readiness
before insert or update of staff_id,branch_id,starts_at on public.appointments
for each row execute function public.enforce_staff_booking_readiness();

revoke all on function public.enforce_staff_booking_readiness() from public, anon, authenticated;

revoke all on function public.get_slots_for_salon(uuid,uuid,uuid,uuid,date) from public, anon, authenticated;
grant execute on function public.get_slots_for_salon(uuid,uuid,uuid,uuid,date) to service_role;
revoke all on function public.sync_staff_break_readiness_and_requests() from public, anon, authenticated;
revoke all on function public.request_staff_break_return_for_salon(uuid,uuid,uuid,text,text) from public, anon, authenticated;
revoke all on function public.respond_staff_break_return_for_salon(uuid,uuid,uuid,text) from public, anon, authenticated;
revoke all on function public.confirm_staff_ready_for_bookings_for_salon(uuid,uuid,uuid) from public, anon, authenticated;
revoke all on function public.submit_staff_break_correction_for_salon(uuid,uuid,uuid,timestamptz,text) from public, anon, authenticated;
revoke all on function public.review_staff_break_correction_for_salon(uuid,uuid,uuid,text,text) from public, anon, authenticated;
grant execute on function public.request_staff_break_return_for_salon(uuid,uuid,uuid,text,text) to service_role;
grant execute on function public.respond_staff_break_return_for_salon(uuid,uuid,uuid,text) to service_role;
grant execute on function public.confirm_staff_ready_for_bookings_for_salon(uuid,uuid,uuid) to service_role;
grant execute on function public.submit_staff_break_correction_for_salon(uuid,uuid,uuid,timestamptz,text) to service_role;
grant execute on function public.review_staff_break_correction_for_salon(uuid,uuid,uuid,text,text) to service_role;

commit;
