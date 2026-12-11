-- Serialize all reservations for a stylist so concurrent offers and ordinary bookings cannot race.
begin;
create or replace function public.create_walkin_appointment_offer(
  p_actor uuid,
  p_salon uuid,
  p_branch uuid,
  p_queue_entry uuid,
  p_staff uuid,
  p_start timestamptz,
  p_invite_token_hash text
) returns jsonb
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_entry public.walk_in_queue_entries%rowtype;
  v_staff public.staff_profiles%rowtype;
  v_service public.salon_services%rowtype;
  v_hold_id uuid;
  v_invite_id uuid;
  v_end timestamptz;
  v_expiry timestamptz;
  v_hold_minutes integer;
begin
  if p_invite_token_hash is null or length(p_invite_token_hash) <> 64 then
    raise exception 'invalid_invite_token';
  end if;
  if not public.has_salon_membership(p_actor,p_salon,array['owner','admin','manager','receptionist']) then
    raise exception 'forbidden';
  end if;
  if not (
    public.has_salon_membership(p_actor,p_salon,array['owner','admin'])
    or exists(select 1 from public.salon_branch_assignments a
      where a.salon_id=p_salon and a.user_id=p_actor and a.branch_id=p_branch and a.active)
  ) then raise exception 'forbidden'; end if;

  select * into v_entry from public.walk_in_queue_entries
  where id=p_queue_entry and salon_id=p_salon and branch_id=p_branch
  for update;
  if not found then raise exception 'queue_entry_not_found'; end if;
  if v_entry.status not in ('waiting','called') then raise exception 'invalid_queue_transition'; end if;

  select * into v_service from public.salon_services
  where id=v_entry.service_id and salon_id=p_salon and active and deleted_at is null;
  if not found or (v_service.branch_id is not null and v_service.branch_id<>p_branch) then
    raise exception 'service_unavailable';
  end if;

  select sp.* into v_staff from public.staff_profiles sp
  join public.salon_memberships sm on sm.salon_id=sp.salon_id and sm.user_id=sp.user_id
  where sp.salon_id=p_salon and sp.branch_id=p_branch and sp.user_id=p_staff
    and sp.active and sm.active and sm.role='staff';
  if not found then raise exception 'stylist_unavailable'; end if;
  if not exists(select 1 from public.staff_services ss
    where ss.salon_id=p_salon and ss.staff_id=p_staff and ss.service_id=v_entry.service_id) then
    raise exception 'stylist_service_unavailable';
  end if;
  if p_start<=now() then raise exception 'invalid_offer_time'; end if;

  perform pg_advisory_xact_lock(hashtextextended(p_staff::text,0));
  if not exists(select 1 from public.get_slots_for_salon(
    p_salon,p_branch,v_entry.service_id,p_staff,(p_start at time zone 'Africa/Nairobi')::date
  ) s where s.slot=p_start) then raise exception 'slot_unavailable'; end if;

  v_end:=p_start+make_interval(mins=>v_service.duration_min);
  if exists(select 1 from public.appointment_slot_holds h
    where h.salon_id=p_salon and h.branch_id=p_branch and h.staff_id=p_staff
      and h.status='held' and h.expires_at>now()
      and h.starts_at<v_end and h.ends_at>p_start) then
    raise exception 'slot_held';
  end if;

  v_hold_minutes:=greatest(1,least(30,public.setting_int_for_salon(p_salon,'walkin_offer_hold_minutes',10)));
  v_expiry:=now()+make_interval(mins=>v_hold_minutes);
  insert into public.appointment_slot_holds(
    salon_id,branch_id,queue_entry_id,staff_id,service_id,starts_at,ends_at,status,expires_at,created_by
  ) values(p_salon,p_branch,p_queue_entry,p_staff,v_entry.service_id,p_start,v_end,'held',v_expiry,p_actor)
  returning id into v_hold_id;

  insert into public.walk_in_booking_invites(
    salon_id,queue_entry_id,slot_hold_id,token_hash,expires_at
  ) values(p_salon,p_queue_entry,v_hold_id,p_invite_token_hash,v_expiry)
  returning id into v_invite_id;

  update public.walk_in_queue_entries set status='offered',updated_at=now()
  where id=p_queue_entry and salon_id=p_salon;

  if v_entry.customer_id is not null then
    insert into public.notifications(user_id,salon_id,title,body)
    values(v_entry.customer_id,p_salon,'Appointment offer ready',
      'Reception has prepared an appointment offer. Open your booking invitation to review and confirm it.');
  end if;

  insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id,meta)
  values(p_actor,p_salon,'walk_in_queue.appointment_offered','walk_in_queue_entry',p_queue_entry::text,
    jsonb_build_object('branch_id',p_branch,'staff_id',p_staff,'starts_at',p_start,'hold_expires_at',v_expiry));

  return jsonb_build_object('invite_id',v_invite_id,'hold_id',v_hold_id,'expires_at',v_expiry,'starts_at',p_start,'ends_at',v_end);
end;
$function$;


revoke all on function public.create_walkin_appointment_offer(uuid,uuid,uuid,uuid,uuid,timestamptz,text) from public,anon,authenticated;
grant execute on function public.create_walkin_appointment_offer(uuid,uuid,uuid,uuid,uuid,timestamptz,text) to service_role;

create or replace function public.prevent_booking_during_walkin_hold()
returns trigger
language plpgsql
security definer
set search_path = public
as $function$
begin
  perform pg_advisory_xact_lock(hashtextextended(new.staff_id::text,0));
  if exists(select 1 from public.appointment_slot_holds h
    where h.salon_id=new.salon_id and h.branch_id=new.branch_id
      and h.staff_id=new.staff_id and h.status='held' and h.expires_at>now()
      and h.starts_at<new.ends_at and h.ends_at>new.starts_at) then
    raise exception 'slot_held';
  end if;
  return new;
end;
$function$;

revoke all on function public.prevent_booking_during_walkin_hold() from public,anon,authenticated;
commit;
