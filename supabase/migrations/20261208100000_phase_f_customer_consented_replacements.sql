begin;

create table if not exists public.appointment_replacement_requests (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  appointment_id uuid not null references public.appointments(id) on delete cascade,
  branch_id uuid not null,
  original_staff_id uuid not null references public.profiles(id),
  proposed_staff_id uuid references public.profiles(id),
  requested_by uuid not null references public.profiles(id),
  stylist_reason text not null check (char_length(trim(stylist_reason)) between 8 and 1000),
  customer_status text not null default 'not_requested'
    check (customer_status in ('not_requested','pending','accepted','declined')),
  manager_status text not null default 'pending'
    check (manager_status in ('pending','approved','rejected')),
  customer_responded_at timestamptz,
  manager_decided_by uuid references public.profiles(id),
  manager_decided_at timestamptz,
  decision_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint appointment_replacement_branch_fk foreign key (salon_id,branch_id)
    references public.salon_branches(salon_id,id)
);
create index if not exists appointment_replacement_inbox_idx
  on public.appointment_replacement_requests(salon_id,branch_id,manager_status,created_at desc);
create unique index if not exists appointment_replacement_one_open_per_appointment
  on public.appointment_replacement_requests(appointment_id)
  where manager_status='pending' and customer_status in ('not_requested','pending','accepted');

alter table public.appointment_replacement_requests enable row level security;
revoke all on public.appointment_replacement_requests from public,anon,authenticated;
grant all on public.appointment_replacement_requests to service_role;

create or replace function public.request_appointment_replacement_for_salon(
 p_actor uuid,p_salon uuid,p_appointment uuid,p_reason text
) returns uuid language plpgsql security definer set search_path=public as $$
declare a public.appointments%rowtype; v_id uuid;
begin
 if length(trim(coalesce(p_reason,'')))<8 or length(p_reason)>1000 then raise exception 'reason_required'; end if;
 select * into a from public.appointments where id=p_appointment and salon_id=p_salon for update;
 if not found then raise exception 'not_found'; end if;
 if a.staff_id<>p_actor then raise exception 'forbidden'; end if;
 if not exists(select 1 from public.salon_memberships where salon_id=p_salon and user_id=p_actor and role='staff' and active) then raise exception 'forbidden'; end if;
 if a.status not in ('pending','confirmed') or a.starts_at<=now() then raise exception 'appointment_not_eligible'; end if;
 if exists(select 1 from public.appointment_replacement_requests r
   where r.appointment_id=a.id and r.manager_status='pending'
   and r.customer_status in ('not_requested','pending','accepted')) then raise exception 'replacement_already_open'; end if;
 insert into public.appointment_replacement_requests(
  salon_id,appointment_id,branch_id,original_staff_id,requested_by,stylist_reason
 ) values(p_salon,a.id,a.branch_id,p_actor, p_actor,trim(p_reason)) returning id into v_id;
 insert into public.notifications(user_id,salon_id,title,body)
 select m.user_id,p_salon,'Stylist appointment replacement requested',
   'A stylist has requested a replacement for an upcoming appointment. Check the branch replacement queue.'
 from public.salon_memberships m
 join public.salon_branch_assignments ba on ba.salon_id=m.salon_id and ba.user_id=m.user_id and ba.branch_id=a.branch_id and ba.active
 where m.salon_id=p_salon and m.active and m.role in ('manager','admin') and m.user_id<>p_actor;
 insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id,meta)
 values(p_actor,p_salon,'appointment.replacement_requested','appointment_replacement_request',v_id::text,
  jsonb_build_object('appointment_id',a.id,'branch_id',a.branch_id,'reason',trim(p_reason)));
 return v_id;
end;
$$;

create or replace function public.propose_appointment_replacement_for_salon(
 p_actor uuid,p_salon uuid,p_request uuid,p_candidate uuid
) returns void language plpgsql security definer set search_path=public as $$
declare r public.appointment_replacement_requests%rowtype; a public.appointments%rowtype; v_role text;
begin
 select role into v_role from public.salon_memberships where salon_id=p_salon and user_id=p_actor and active;
 if coalesce(v_role,'') not in ('receptionist','manager','admin') then raise exception 'forbidden'; end if;
 select * into r from public.appointment_replacement_requests where id=p_request and salon_id=p_salon for update;
 if not found or r.manager_status<>'pending' or r.customer_status<>'not_requested' then raise exception 'request_not_open'; end if;
 select * into a from public.appointments where id=r.appointment_id and salon_id=p_salon for update;
 if not found or a.status not in ('pending','confirmed') or a.staff_id<>r.original_staff_id then raise exception 'appointment_changed'; end if;
 if a.created_at < now()-interval '90 minutes' or a.starts_at < now()+interval '60 minutes' then raise exception 'replacement_window_closed'; end if;
 if v_role='receptionist' and not exists(select 1 from public.salon_branch_assignments where salon_id=p_salon and user_id=p_actor and branch_id=a.branch_id and active) then raise exception 'branch_forbidden'; end if;
 if v_role='manager' and not exists(select 1 from public.salon_branch_assignments where salon_id=p_salon and user_id=p_actor and branch_id=a.branch_id and active) then raise exception 'branch_forbidden'; end if;
 if p_candidate=a.staff_id or not exists(
   select 1 from public.staff_profiles sp
   join public.salon_memberships sm on sm.salon_id=sp.salon_id and sm.user_id=sp.user_id and sm.role='staff' and sm.active
   join public.staff_services ss on ss.salon_id=sp.salon_id and ss.staff_id=sp.user_id and ss.service_id=a.service_id
   where sp.salon_id=p_salon and sp.user_id=p_candidate and sp.branch_id=a.branch_id and sp.active
 ) then raise exception 'replacement_not_qualified'; end if;
 if not exists(
   select 1 from public.get_slots_for_salon(p_salon,a.branch_id,a.service_id,p_candidate,(a.starts_at at time zone 'Africa/Nairobi')::date) s
   where s.slot=a.starts_at
 ) then raise exception 'replacement_slot_unavailable'; end if;
 update public.appointment_replacement_requests set proposed_staff_id=p_candidate,customer_status='pending',updated_at=now()
 where id=p_request;
 insert into public.notifications(user_id,salon_id,title,body)
 values(a.customer_id,p_salon,'Please approve an appointment stylist change',
  'Your salon has proposed a qualified replacement stylist for your existing appointment. Review the change in your appointments before it is finalised.');
 insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id,meta)
 values(p_actor,p_salon,'appointment.replacement_proposed','appointment_replacement_request',p_request::text,
  jsonb_build_object('appointment_id',a.id,'proposed_staff_id',p_candidate,'customer_consent_required',true));
end;
$$;

create or replace function public.respond_appointment_replacement_for_salon(
 p_actor uuid,p_salon uuid,p_request uuid,p_accept boolean
) returns void language plpgsql security definer set search_path=public as $$
declare r public.appointment_replacement_requests%rowtype; a public.appointments%rowtype;
begin
 select * into r from public.appointment_replacement_requests where id=p_request and salon_id=p_salon for update;
 if not found or r.customer_status<>'pending' or r.manager_status<>'pending' then raise exception 'request_not_open'; end if;
 select * into a from public.appointments where id=r.appointment_id and salon_id=p_salon for update;
 if not found or a.customer_id<>p_actor then raise exception 'forbidden'; end if;
 update public.appointment_replacement_requests set customer_status=case when p_accept then 'accepted' else 'declined' end,
  customer_responded_at=now(),updated_at=now() where id=p_request;
 insert into public.notifications(user_id,salon_id,title,body)
 select distinct m.user_id,p_salon,case when p_accept then 'Customer accepted stylist replacement' else 'Customer declined stylist replacement' end,
  case when p_accept then 'The customer consented. A manager must still approve the replacement.' else 'The customer declined. The original appointment remains unchanged; offer rescheduling alternatives.' end
 from public.salon_memberships m
 left join public.salon_branch_assignments ba on ba.salon_id=m.salon_id and ba.user_id=m.user_id and ba.branch_id=a.branch_id and ba.active
 where m.salon_id=p_salon and m.active and m.role in ('manager','admin')
 and (m.role='admin' or ba.user_id is not null);
 insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id,meta)
 values(p_actor,p_salon,case when p_accept then 'appointment.replacement_customer_accepted' else 'appointment.replacement_customer_declined' end,
  'appointment_replacement_request',p_request::text,jsonb_build_object('appointment_id',a.id));
end;
$$;

create or replace function public.decide_appointment_replacement_for_salon(
 p_actor uuid,p_salon uuid,p_request uuid,p_approve boolean,p_note text default null
) returns void language plpgsql security definer set search_path=public as $$
declare r public.appointment_replacement_requests%rowtype; a public.appointments%rowtype; v_role text;
begin
 select role into v_role from public.salon_memberships where salon_id=p_salon and user_id=p_actor and active;
 if coalesce(v_role,'') not in ('manager','admin') then raise exception 'forbidden'; end if;
 select * into r from public.appointment_replacement_requests where id=p_request and salon_id=p_salon for update;
 if not found or r.manager_status<>'pending' then raise exception 'request_not_open'; end if;
 if v_role='manager' and not exists(select 1 from public.salon_branch_assignments where salon_id=p_salon and user_id=p_actor and branch_id=r.branch_id and active) then raise exception 'branch_forbidden'; end if;
 if p_approve and r.customer_status<>'accepted' then raise exception 'customer_consent_required'; end if;
 select * into a from public.appointments where id=r.appointment_id and salon_id=p_salon for update;
 if not found or a.staff_id<>r.original_staff_id or a.status not in ('pending','confirmed') then raise exception 'appointment_changed'; end if;
 if p_approve then
   if not exists(select 1 from public.staff_profiles sp
     join public.salon_memberships sm on sm.salon_id=sp.salon_id and sm.user_id=sp.user_id and sm.role='staff' and sm.active
     join public.staff_services ss on ss.salon_id=sp.salon_id and ss.staff_id=sp.user_id and ss.service_id=a.service_id
     where sp.salon_id=p_salon and sp.user_id=r.proposed_staff_id and sp.branch_id=a.branch_id and sp.active) then raise exception 'replacement_not_qualified'; end if;
   if not exists(select 1 from public.get_slots_for_salon(p_salon,a.branch_id,a.service_id,r.proposed_staff_id,(a.starts_at at time zone 'Africa/Nairobi')::date) s where s.slot=a.starts_at) then raise exception 'replacement_slot_unavailable'; end if;
   if exists(select 1 from public.appointments x where x.salon_id=p_salon and x.branch_id=a.branch_id and x.staff_id=r.proposed_staff_id
      and x.id<>a.id and x.status in ('pending','confirmed','arrived','waiting','in_service')
      and tstzrange(x.starts_at,x.ends_at,'[)') && tstzrange(a.starts_at,a.ends_at,'[)')) then raise exception 'replacement_slot_unavailable'; end if;
   update public.appointments set staff_id=r.proposed_staff_id,updated_at=now() where id=a.id and salon_id=p_salon;
 end if;
 update public.appointment_replacement_requests set manager_status=case when p_approve then 'approved' else 'rejected' end,
  manager_decided_by=p_actor,manager_decided_at=now(),decision_note=nullif(trim(coalesce(p_note,'')),''),updated_at=now()
 where id=p_request;
 insert into public.notifications(user_id,salon_id,title,body)
 values(a.customer_id,p_salon,case when p_approve then 'Stylist replacement confirmed' else 'Stylist replacement not approved' end,
  case when p_approve then 'Your appointment now has the replacement stylist you approved.' else 'The original appointment remains unchanged. Please contact reception to discuss rescheduling.' end),
  (coalesce(r.proposed_staff_id,r.original_staff_id),p_salon,'Appointment replacement decision',
   case when p_approve then 'You have been assigned an appointment after customer consent and manager approval.' else 'A proposed appointment replacement was not approved.' end);
 insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id,meta)
 values(p_actor,p_salon,case when p_approve then 'appointment.replacement_approved' else 'appointment.replacement_rejected' end,
  'appointment_replacement_request',p_request::text,jsonb_build_object('appointment_id',a.id,'from_staff',a.staff_id,'to_staff',r.proposed_staff_id,'note',p_note));
end;
$$;

revoke all on function public.request_appointment_replacement_for_salon(uuid,uuid,uuid,text) from public,anon,authenticated;
revoke all on function public.propose_appointment_replacement_for_salon(uuid,uuid,uuid,uuid) from public,anon,authenticated;
revoke all on function public.respond_appointment_replacement_for_salon(uuid,uuid,uuid,boolean) from public,anon,authenticated;
revoke all on function public.decide_appointment_replacement_for_salon(uuid,uuid,uuid,boolean,text) from public,anon,authenticated;
grant execute on function public.request_appointment_replacement_for_salon(uuid,uuid,uuid,text) to service_role;
grant execute on function public.propose_appointment_replacement_for_salon(uuid,uuid,uuid,uuid) to service_role;
grant execute on function public.respond_appointment_replacement_for_salon(uuid,uuid,uuid,boolean) to service_role;
grant execute on function public.decide_appointment_replacement_for_salon(uuid,uuid,uuid,boolean,text) to service_role;

commit;
