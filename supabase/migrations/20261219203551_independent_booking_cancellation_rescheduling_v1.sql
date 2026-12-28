-- Phase 2C-4: independent booking cancellation cutoff and atomic rescheduling.
-- Reuses existing appointment/event/slot-hold/notification infrastructure.
create table if not exists public.independent_booking_reschedule_requests (
  id uuid primary key default gen_random_uuid(),
  independent_appointment_id uuid not null references public.independent_appointments(id) on delete restrict,
  provider_account_id uuid not null references public.provider_accounts(id) on delete restrict,
  professional_profile_id uuid not null references public.professional_profiles(id) on delete restrict,
  requested_by uuid not null references public.profiles(id) on delete restrict,
  slot_hold_id uuid not null references public.independent_appointment_slot_holds(id) on delete restrict,
  idempotency_key text not null,
  old_starts_at timestamptz not null,
  old_ends_at timestamptz not null,
  proposed_starts_at timestamptz not null,
  proposed_ends_at timestamptz not null,
  proposed_busy_starts_at timestamptz not null,
  proposed_busy_ends_at timestamptz not null,
  reason text,
  status text not null default 'pending',
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint independent_booking_reschedule_request_status_check
    check (status in ('pending','accepted','declined','cancelled','expired')),
  constraint independent_booking_reschedule_request_key_check
    check (length(btrim(idempotency_key)) between 16 and 100),
  constraint independent_booking_reschedule_request_reason_check
    check (reason is null or length(reason)<=500),
  constraint independent_booking_reschedule_request_interval_check
    check (proposed_ends_at>proposed_starts_at and proposed_busy_ends_at>proposed_busy_starts_at),
  constraint independent_booking_reschedule_request_old_interval_check
    check (old_ends_at>old_starts_at)
);
create unique index if not exists independent_booking_reschedule_request_idempotency_uq
  on public.independent_booking_reschedule_requests(independent_appointment_id,idempotency_key);
create unique index if not exists independent_booking_reschedule_one_pending_uq
  on public.independent_booking_reschedule_requests(independent_appointment_id)
  where status='pending';
create index if not exists independent_booking_reschedule_provider_pending_idx
  on public.independent_booking_reschedule_requests(provider_account_id,status,created_at desc);
alter table public.independent_booking_reschedule_requests enable row level security;
revoke all on public.independent_booking_reschedule_requests from public, anon, authenticated;

-- Customer cancellation is available only until the provider's published notice cutoff.
create or replace function private.cancel_independent_booking(
  p_appointment_id uuid, p_reason text default null
) returns void
language plpgsql security definer
set search_path = pg_catalog, public, auth, private
as $function$
declare
  v_actor uuid := (select auth.uid());
  v_appointment public.independent_appointments%rowtype;
  v_notice_hours integer;
begin
  if v_actor is null or not exists (
    select 1 from public.profiles p
    where p.id=v_actor and p.role='customer'
      and p.suspended_at is null and p.deleted_at is null
  ) then raise exception 'active_customer_account_required'; end if;
  if p_reason is not null and length(p_reason)>500 then raise exception 'reason_too_long'; end if;

  select * into v_appointment
  from public.independent_appointments where id=p_appointment_id for update;
  if not found or v_appointment.customer_id<>v_actor then
    raise exception 'appointment_not_found';
  end if;

  if v_appointment.status='cancelled' and exists (
    select 1 from public.independent_appointment_events e
    where e.independent_appointment_id=v_appointment.id
      and e.actor_id=v_actor and e.event_type='booking.customer_cancelled'
      and e.to_status='cancelled'
  ) then return; end if;

  if v_appointment.status not in ('pending','confirmed') then
    raise exception 'booking_not_cancellable';
  end if;

  select coalesce(p.cancellation_notice_hours,24) into v_notice_hours
  from public.professional_booking_policies p
  where p.professional_profile_id=v_appointment.professional_profile_id;
  v_notice_hours:=coalesce(v_notice_hours,24);
  if now()>v_appointment.starts_at-make_interval(hours=>v_notice_hours) then
    raise exception 'customer_cancellation_cutoff_passed';
  end if;

  update public.independent_appointments
  set status='cancelled', cancellation_reason=nullif(btrim(p_reason),''), updated_at=now()
  where id=v_appointment.id;

  insert into public.independent_appointment_events(
    independent_appointment_id,provider_account_id,professional_profile_id,
    actor_id,event_type,from_status,to_status,reason
  ) values (
    v_appointment.id,v_appointment.provider_account_id,v_appointment.professional_profile_id,
    v_actor,'booking.customer_cancelled',v_appointment.status,'cancelled',nullif(btrim(p_reason),'')
  );
end;
$function$;
revoke all on function private.cancel_independent_booking(uuid,text) from public,anon;
grant execute on function private.cancel_independent_booking(uuid,text) to authenticated;

-- Customer pending bookings can move immediately; confirmed bookings create a
-- 24-hour provider-approval request while the original confirmed time remains intact.
create or replace function private.request_independent_booking_reschedule(
  p_appointment_id uuid,
  p_new_start timestamptz,
  p_idempotency_key text
) returns jsonb
language plpgsql security definer
set search_path = pg_catalog, public, auth, private
as $function$
declare
  v_actor uuid := (select auth.uid());
  v_appointment public.independent_appointments%rowtype;
  v_policy_hours integer;
  v_timezone text;
  v_hold_id uuid;
  v_hold public.independent_appointment_slot_holds%rowtype;
  v_request_id uuid;
  v_existing public.independent_booking_reschedule_requests%rowtype;
  v_end timestamptz;
  v_busy_start timestamptz;
  v_busy_end timestamptz;
begin
  if v_actor is null or not exists (
    select 1 from public.profiles p
    where p.id=v_actor and p.role='customer'
      and p.suspended_at is null and p.deleted_at is null
  ) then raise exception 'active_customer_account_required'; end if;
  if p_new_start is null or p_new_start<=now() then raise exception 'reschedule_time_must_be_future'; end if;
  if length(btrim(coalesce(p_idempotency_key,'')))<16 or length(p_idempotency_key)>100 then
    raise exception 'invalid_idempotency_key';
  end if;

  select * into v_appointment
  from public.independent_appointments where id=p_appointment_id for update;
  if not found or v_appointment.customer_id<>v_actor then raise exception 'appointment_not_found'; end if;

  select * into v_existing
  from public.independent_booking_reschedule_requests
  where independent_appointment_id=v_appointment.id and idempotency_key=p_idempotency_key;
  if found then
    return jsonb_build_object('result','requested','request_id',v_existing.id,'status',v_existing.status);
  end if;

  if exists (
    select 1 from public.independent_appointment_events e
    where e.independent_appointment_id=v_appointment.id
      and e.event_type in ('booking.customer_rescheduled','booking.reschedule_requested')
      and e.metadata->>'idempotency_key'=p_idempotency_key
  ) then
    return jsonb_build_object('result','rescheduled','status',v_appointment.status);
  end if;

  if v_appointment.status not in ('pending','confirmed') then
    raise exception 'booking_not_reschedulable';
  end if;
  if exists (
    select 1 from public.independent_appointment_events e
    where e.independent_appointment_id=v_appointment.id
      and e.event_type in ('booking.customer_rescheduled','booking.reschedule_requested')
  ) then raise exception 'customer_reschedule_limit_reached'; end if;
  if exists (
    select 1 from public.independent_booking_reschedule_requests r
    where r.independent_appointment_id=v_appointment.id and r.status='pending'
  ) then raise exception 'reschedule_request_already_pending'; end if;

  select pp.timezone into v_timezone
  from public.professional_profiles pp where pp.id=v_appointment.professional_profile_id;
  if not exists(select 1 from pg_catalog.pg_timezone_names where name=v_timezone) then
    raise exception 'professional_timezone_invalid';
  end if;
  select coalesce(p.reschedule_notice_hours,24) into v_policy_hours
  from public.professional_booking_policies p
  where p.professional_profile_id=v_appointment.professional_profile_id;
  v_policy_hours:=coalesce(v_policy_hours,24);
  if now()>v_appointment.starts_at-make_interval(hours=>v_policy_hours) then
    raise exception 'customer_reschedule_cutoff_passed';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_appointment.professional_profile_id::text,0));
  v_hold_id:=private.create_independent_booking_slot_hold(
    v_appointment.professional_profile_id,
    v_appointment.independent_service_id,
    p_new_start,
    'reschedule:'||p_idempotency_key
  );
  select * into v_hold from public.independent_appointment_slot_holds where id=v_hold_id for update;
  v_end:=v_hold.ends_at;
  v_busy_start:=v_hold.busy_starts_at;
  v_busy_end:=v_hold.busy_ends_at;

  if v_appointment.status='pending' then
    update public.independent_appointments
    set starts_at=v_hold.starts_at,ends_at=v_hold.ends_at,
        busy_starts_at=v_hold.busy_starts_at,busy_ends_at=v_hold.busy_ends_at,
        updated_at=now()
    where id=v_appointment.id;
    update public.independent_appointment_slot_holds
    set status='claimed',updated_at=now() where id=v_hold_id;
    insert into public.independent_appointment_events(
      independent_appointment_id,provider_account_id,professional_profile_id,
      actor_id,event_type,from_status,to_status,reason,metadata
    ) values (
      v_appointment.id,v_appointment.provider_account_id,v_appointment.professional_profile_id,
      v_actor,'booking.customer_rescheduled',v_appointment.status,v_appointment.status,
      'Customer changed a pending booking time.',
      jsonb_build_object('idempotency_key',p_idempotency_key,
        'old_starts_at',v_appointment.starts_at,'old_ends_at',v_appointment.ends_at,
        'new_starts_at',v_hold.starts_at,'new_ends_at',v_hold.ends_at)
    );
    return jsonb_build_object('result','rescheduled','status','pending');
  end if;

  update public.independent_appointment_slot_holds
  set expires_at=now()+interval '24 hours',updated_at=now()
  where id=v_hold_id;
  insert into public.independent_booking_reschedule_requests(
    independent_appointment_id,provider_account_id,professional_profile_id,
    requested_by,slot_hold_id,idempotency_key,old_starts_at,old_ends_at,
    proposed_starts_at,proposed_ends_at,proposed_busy_starts_at,proposed_busy_ends_at,
    status,expires_at
  ) values (
    v_appointment.id,v_appointment.provider_account_id,v_appointment.professional_profile_id,
    v_actor,v_hold_id,p_idempotency_key,v_appointment.starts_at,v_appointment.ends_at,
    v_hold.starts_at,v_hold.ends_at,v_hold.busy_starts_at,v_hold.busy_ends_at,
    'pending',now()+interval '24 hours'
  ) returning id into v_request_id;
  insert into public.independent_appointment_events(
    independent_appointment_id,provider_account_id,professional_profile_id,
    actor_id,event_type,from_status,to_status,reason,metadata
  ) values (
    v_appointment.id,v_appointment.provider_account_id,v_appointment.professional_profile_id,
    v_actor,'booking.reschedule_requested',v_appointment.status,v_appointment.status,
    'Customer requested a new appointment time.',
    jsonb_build_object('request_id',v_request_id,'idempotency_key',p_idempotency_key,
      'old_starts_at',v_appointment.starts_at,'old_ends_at',v_appointment.ends_at,
      'proposed_starts_at',v_hold.starts_at,'proposed_ends_at',v_hold.ends_at,
      'expires_at',now()+interval '24 hours')
  );
  return jsonb_build_object('result','requested','request_id',v_request_id,'expires_at',now()+interval '24 hours');
exception
  when exclusion_violation then raise exception 'reschedule_slot_unavailable';
end;
$function$;
revoke all on function private.request_independent_booking_reschedule(uuid,timestamptz,text) from public,anon;
grant execute on function private.request_independent_booking_reschedule(uuid,timestamptz,text) to authenticated;

create or replace function public.request_independent_booking_reschedule(
  p_appointment_id uuid,p_new_start timestamptz,p_idempotency_key text
) returns jsonb language sql security invoker set search_path=''
as $function$
  select private.request_independent_booking_reschedule(p_appointment_id,p_new_start,p_idempotency_key);
$function$;
revoke all on function public.request_independent_booking_reschedule(uuid,timestamptz,text) from public,anon;
grant execute on function public.request_independent_booking_reschedule(uuid,timestamptz,text) to authenticated;

-- Provider can move a confirmed booking immediately, with a mandatory reason.
create or replace function private.provider_reschedule_independent_booking(
  p_appointment_id uuid,p_new_start timestamptz,p_reason text,p_idempotency_key text
) returns void
language plpgsql security definer
set search_path = pg_catalog, public, auth, private
as $function$
declare
  v_actor uuid := (select auth.uid());
  v_appointment public.independent_appointments%rowtype;
  v_timezone text;
  v_duration integer;
  v_before integer;
  v_after integer;
  v_new_end timestamptz;
begin
  if v_actor is null or not exists (
    select 1 from public.profiles p where p.id=v_actor
      and p.suspended_at is null and p.deleted_at is null
  ) then raise exception 'active_account_required'; end if;
  if p_new_start is null or p_new_start<=now() then raise exception 'reschedule_time_must_be_future'; end if;
  if length(btrim(coalesce(p_reason,'')))<5 then raise exception 'reschedule_reason_required'; end if;
  if length(p_reason)>500 then raise exception 'reason_too_long'; end if;
  if length(btrim(coalesce(p_idempotency_key,'')))<16 or length(p_idempotency_key)>100 then
    raise exception 'invalid_idempotency_key';
  end if;

  select * into v_appointment from public.independent_appointments
  where id=p_appointment_id for update;
  if not found then raise exception 'appointment_not_found'; end if;
  if not exists(select 1 from public.provider_accounts a
    where a.id=v_appointment.provider_account_id and a.provider_type='independent' and a.status='active')
    or not private.provider_account_can_manage_professionals(v_appointment.provider_account_id) then
    raise exception 'forbidden';
  end if;
  if v_appointment.status<>'confirmed' then raise exception 'booking_not_reschedulable'; end if;
  if exists(select 1 from public.independent_booking_reschedule_requests r
    where r.independent_appointment_id=v_appointment.id and r.status='pending') then
    raise exception 'reschedule_request_already_pending';
  end if;
  if exists(select 1 from public.independent_appointment_events e
    where e.independent_appointment_id=v_appointment.id
      and e.event_type='booking.provider_rescheduled'
      and e.metadata->>'idempotency_key'=p_idempotency_key) then return; end if;

  perform pg_advisory_xact_lock(hashtextextended(v_appointment.professional_profile_id::text,0));
  select pp.timezone into v_timezone from public.professional_profiles pp
  where pp.id=v_appointment.professional_profile_id;
  select v_appointment.duration_minutes_snapshot,
         v_appointment.buffer_before_snapshot,v_appointment.buffer_after_snapshot
  into v_duration,v_before,v_after;
  if not exists(
    select 1 from private.compute_independent_booking_slots_core(
      v_appointment.professional_profile_id,v_appointment.independent_service_id,
      (p_new_start at time zone v_timezone)::date,true
    ) s where s.slot=p_new_start
  ) then raise exception 'reschedule_slot_unavailable'; end if;
  v_new_end:=p_new_start+make_interval(mins=>v_duration);
  update public.independent_appointments
  set starts_at=p_new_start,ends_at=v_new_end,
      busy_starts_at=p_new_start-make_interval(mins=>v_before),
      busy_ends_at=v_new_end+make_interval(mins=>v_after),updated_at=now()
  where id=v_appointment.id;
  insert into public.independent_appointment_events(
    independent_appointment_id,provider_account_id,professional_profile_id,
    actor_id,event_type,from_status,to_status,reason,metadata
  ) values (
    v_appointment.id,v_appointment.provider_account_id,v_appointment.professional_profile_id,
    v_actor,'booking.provider_rescheduled',v_appointment.status,v_appointment.status,
    btrim(p_reason),
    jsonb_build_object('idempotency_key',p_idempotency_key,
      'old_starts_at',v_appointment.starts_at,'old_ends_at',v_appointment.ends_at,
      'new_starts_at',p_new_start,'new_ends_at',v_new_end)
  );
exception when exclusion_violation then raise exception 'reschedule_slot_unavailable';
end;
$function$;
revoke all on function private.provider_reschedule_independent_booking(uuid,timestamptz,text,text) from public,anon;
grant execute on function private.provider_reschedule_independent_booking(uuid,timestamptz,text,text) to authenticated;
create or replace function public.provider_reschedule_independent_booking(
  p_appointment_id uuid,p_new_start timestamptz,p_reason text,p_idempotency_key text
) returns void language sql security invoker set search_path=''
as $function$
  select private.provider_reschedule_independent_booking(p_appointment_id,p_new_start,p_reason,p_idempotency_key);
$function$;
revoke all on function public.provider_reschedule_independent_booking(uuid,timestamptz,text,text) from public,anon;
grant execute on function public.provider_reschedule_independent_booking(uuid,timestamptz,text,text) to authenticated;

-- Provider approves or declines a customer's confirmed-booking time request.
create or replace function private.respond_independent_booking_reschedule(
  p_request_id uuid,p_decision text,p_reason text default null
) returns text
language plpgsql security definer
set search_path = pg_catalog, public, auth, private
as $function$
declare
  v_actor uuid := (select auth.uid());
  v_request public.independent_booking_reschedule_requests%rowtype;
  v_appointment public.independent_appointments%rowtype;
  v_hold public.independent_appointment_slot_holds%rowtype;
  v_timezone text;
begin
  if v_actor is null or not exists(select 1 from public.profiles p
    where p.id=v_actor and p.suspended_at is null and p.deleted_at is null) then
    raise exception 'active_account_required';
  end if;
  if p_decision not in ('accept','decline') then raise exception 'invalid_decision'; end if;
  if p_decision='decline' and length(btrim(coalesce(p_reason,'')))<5 then
    raise exception 'reschedule_decline_reason_required';
  end if;
  if p_reason is not null and length(p_reason)>500 then raise exception 'reason_too_long'; end if;

  select * into v_request from public.independent_booking_reschedule_requests
  where id=p_request_id for update;
  if not found then raise exception 'reschedule_request_not_found'; end if;
  if not exists(select 1 from public.provider_accounts a
    where a.id=v_request.provider_account_id and a.provider_type='independent' and a.status='active')
    or not private.provider_account_can_manage_professionals(v_request.provider_account_id) then
    raise exception 'forbidden';
  end if;
  if v_request.status in ('accepted','declined') then return v_request.status; end if;
  if v_request.status<>'pending' then return v_request.status; end if;

  select * into v_appointment from public.independent_appointments
  where id=v_request.independent_appointment_id for update;
  if not found or v_appointment.status<>'confirmed'
     or v_appointment.starts_at<>v_request.old_starts_at
     or v_appointment.ends_at<>v_request.old_ends_at then
    update public.independent_booking_reschedule_requests set status='expired',updated_at=now() where id=v_request.id;
    update public.independent_appointment_slot_holds set status='cancelled',updated_at=now() where id=v_request.slot_hold_id and status='held';
    return 'expired';
  end if;
  select * into v_hold from public.independent_appointment_slot_holds
  where id=v_request.slot_hold_id for update;
  if v_request.expires_at<=now() or v_hold.status<>'held' or v_hold.expires_at<=now() then
    update public.independent_booking_reschedule_requests set status='expired',updated_at=now() where id=v_request.id;
    update public.independent_appointment_slot_holds set status='expired',updated_at=now() where id=v_request.slot_hold_id and status='held';
    return 'expired';
  end if;
  if p_decision='decline' then
    update public.independent_booking_reschedule_requests set status='declined',updated_at=now() where id=v_request.id;
    update public.independent_appointment_slot_holds set status='cancelled',updated_at=now() where id=v_request.slot_hold_id and status='held';
    insert into public.independent_appointment_events(
      independent_appointment_id,provider_account_id,professional_profile_id,
      actor_id,event_type,from_status,to_status,reason,metadata
    ) values (
      v_appointment.id,v_appointment.provider_account_id,v_appointment.professional_profile_id,
      v_actor,'booking.reschedule_declined',v_appointment.status,v_appointment.status,
      nullif(btrim(p_reason),''),
      jsonb_build_object('request_id',v_request.id,'proposed_starts_at',v_request.proposed_starts_at)
    );
    return 'declined';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_appointment.professional_profile_id::text,0));
  update public.independent_appointment_slot_holds
  set status='claimed',updated_at=now() where id=v_request.slot_hold_id and status='held';
  select pp.timezone into v_timezone from public.professional_profiles pp where pp.id=v_appointment.professional_profile_id;
  if not exists(
    select 1 from private.compute_independent_booking_slots_core(
      v_appointment.professional_profile_id,v_appointment.independent_service_id,
      (v_request.proposed_starts_at at time zone v_timezone)::date,true
    ) s where s.slot=v_request.proposed_starts_at
  ) then
    update public.independent_appointment_slot_holds set status='cancelled',updated_at=now() where id=v_request.slot_hold_id;
    update public.independent_booking_reschedule_requests set status='expired',updated_at=now() where id=v_request.id;
    return 'unavailable';
  end if;

  update public.independent_appointments
  set starts_at=v_request.proposed_starts_at,ends_at=v_request.proposed_ends_at,
      busy_starts_at=v_request.proposed_busy_starts_at,busy_ends_at=v_request.proposed_busy_ends_at,
      updated_at=now()
  where id=v_appointment.id;
  update public.independent_booking_reschedule_requests set status='accepted',updated_at=now() where id=v_request.id;
  insert into public.independent_appointment_events(
    independent_appointment_id,provider_account_id,professional_profile_id,
    actor_id,event_type,from_status,to_status,reason,metadata
  ) values (
    v_appointment.id,v_appointment.provider_account_id,v_appointment.professional_profile_id,
    v_actor,'booking.reschedule_accepted',v_appointment.status,v_appointment.status,
    'Provider accepted the customer''s proposed appointment time.',
    jsonb_build_object('request_id',v_request.id,
      'old_starts_at',v_appointment.starts_at,'old_ends_at',v_appointment.ends_at,
      'new_starts_at',v_request.proposed_starts_at,'new_ends_at',v_request.proposed_ends_at)
  );
  return 'accepted';
exception when exclusion_violation then
  raise exception 'reschedule_slot_unavailable';
end;
$function$;
revoke all on function private.respond_independent_booking_reschedule(uuid,text,text) from public,anon;
grant execute on function private.respond_independent_booking_reschedule(uuid,text,text) to authenticated;
create or replace function public.respond_independent_booking_reschedule(
  p_request_id uuid,p_decision text,p_reason text default null
) returns text language sql security invoker set search_path=''
as $function$
  select private.respond_independent_booking_reschedule(p_request_id,p_decision,p_reason);
$function$;
revoke all on function public.respond_independent_booking_reschedule(uuid,text,text) from public,anon;
grant execute on function public.respond_independent_booking_reschedule(uuid,text,text) to authenticated;

-- A cancellation, decline, start or terminal transition releases any still-pending proposal.
create or replace function private.release_pending_independent_reschedules()
returns trigger language plpgsql security definer
set search_path = pg_catalog, public
as $function$
begin
  if new.status is distinct from old.status and new.status<>'confirmed' then
    update public.independent_appointment_slot_holds h
    set status='cancelled',updated_at=now()
    from public.independent_booking_reschedule_requests r
    where r.independent_appointment_id=new.id and r.status='pending'
      and h.id=r.slot_hold_id and h.status='held';
    update public.independent_booking_reschedule_requests
    set status='cancelled',updated_at=now()
    where independent_appointment_id=new.id and status='pending';
  end if;
  return new;
end;
$function$;
drop trigger if exists independent_booking_release_pending_reschedules on public.independent_appointments;
create trigger independent_booking_release_pending_reschedules
after update of status on public.independent_appointments
for each row execute function private.release_pending_independent_reschedules();

-- Provider request inbox; the RPC enforces account scope even though the request table is private.
create or replace function public.get_independent_provider_reschedule_requests(p_provider_account_id uuid)
returns jsonb language plpgsql stable security definer set search_path=''
as $function$
declare v_actor uuid:=(select auth.uid()); v_result jsonb;
begin
  if v_actor is null or not exists(select 1 from public.profiles p
    where p.id=v_actor and p.suspended_at is null and p.deleted_at is null) then
    raise exception 'active_account_required';
  end if;
  if not exists(select 1 from public.provider_accounts a
    where a.id=p_provider_account_id and a.provider_type='independent' and a.status='active')
    or not private.provider_account_can_manage_professionals(p_provider_account_id) then
    raise exception 'forbidden';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',r.id,'appointment_id',r.independent_appointment_id,
    'customer_name',coalesce(p.full_name,'Customer'),
    'service_name',a.service_name_snapshot,'old_starts_at',r.old_starts_at,
    'proposed_starts_at',r.proposed_starts_at,'proposed_ends_at',r.proposed_ends_at,
    'reason',r.reason,'expires_at',r.expires_at
  ) order by r.created_at),'[]'::jsonb)
  into v_result
  from public.independent_booking_reschedule_requests r
  join public.independent_appointments a on a.id=r.independent_appointment_id
  join public.profiles p on p.id=a.customer_id
  where r.provider_account_id=p_provider_account_id and r.status='pending'
    and r.expires_at>now() and a.status='confirmed';
  return v_result;
end;
$function$;
revoke all on function public.get_independent_provider_reschedule_requests(uuid) from public,anon;
grant execute on function public.get_independent_provider_reschedule_requests(uuid) to authenticated;

create or replace function public.get_my_independent_booking_reschedule_requests()
returns jsonb language plpgsql stable security definer set search_path=''
as $function$
declare v_actor uuid:=(select auth.uid()); v_result jsonb;
begin
  if v_actor is null or not exists(select 1 from public.profiles p
    where p.id=v_actor and p.role='customer' and p.suspended_at is null and p.deleted_at is null) then
    raise exception 'active_customer_account_required';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',r.id,'appointment_id',r.independent_appointment_id,
    'status',case when r.status='pending' and r.expires_at<=now() then 'expired' else r.status end,
    'proposed_starts_at',r.proposed_starts_at,'proposed_ends_at',r.proposed_ends_at,
    'expires_at',r.expires_at
  )),'[]'::jsonb)
  into v_result
  from public.independent_booking_reschedule_requests r
  where r.requested_by=v_actor and r.status in ('pending','accepted','declined','expired','cancelled');
  return v_result;
end;
$function$;
revoke all on function public.get_my_independent_booking_reschedule_requests() from public,anon;
grant execute on function public.get_my_independent_booking_reschedule_requests() to authenticated;

-- Extend the customer booking read model with the policy values used by the UI.
create or replace function private.get_my_independent_bookings(
  p_status text default null,p_from timestamptz default null,p_to timestamptz default null,
  p_limit integer default 50,p_offset integer default 0
) returns jsonb language plpgsql stable security definer set search_path=''
as $function$
declare v_actor uuid:=(select auth.uid()); v_result jsonb;
begin
  if v_actor is null or not exists(select 1 from public.profiles p
    where p.id=v_actor and p.role='customer' and p.suspended_at is null and p.deleted_at is null) then
    raise exception 'active_customer_account_required';
  end if;
  if p_status is not null and p_status not in ('pending','confirmed','in_service','completed','cancelled','no_show') then
    raise exception 'invalid_booking_status_filter';
  end if;
  if p_from is not null and p_to is not null and p_from>=p_to then raise exception 'invalid_booking_date_range'; end if;
  select coalesce(jsonb_agg(to_jsonb(x) order by x.starts_at desc,x.id),'[]'::jsonb)
  into v_result
  from (
    select a.id,a.provider_account_id,a.professional_profile_id,
      pp.display_name as professional_name,pp.headline as professional_headline,
      a.independent_service_id,a.service_name_snapshot,a.starts_at,a.ends_at,
      a.status,a.price_minor,a.currency_code,a.delivery_mode,
      a.location_label_snapshot,a.travel_fee_minor_snapshot,
      a.cancellation_reason,a.service_started_at,a.service_ended_at,
      a.created_at,a.updated_at,
      coalesce(bp.cancellation_notice_hours,24) as cancellation_notice_hours,
      coalesce(bp.reschedule_notice_hours,24) as reschedule_notice_hours
    from public.independent_appointments a
    join public.professional_profiles pp on pp.id=a.professional_profile_id
      and pp.provider_account_id=a.provider_account_id
    left join public.professional_booking_policies bp on bp.professional_profile_id=a.professional_profile_id
    where a.customer_id=v_actor
      and (p_status is null or a.status=p_status)
      and (p_from is null or a.starts_at>=p_from)
      and (p_to is null or a.starts_at<p_to)
    order by a.starts_at desc,a.id
    limit least(greatest(coalesce(p_limit,50),1),100)
    offset greatest(coalesce(p_offset,0),0)
  ) x;
  return v_result;
end;
$function$;
revoke all on function private.get_my_independent_bookings(text,timestamptz,timestamptz,integer,integer) from public,anon;
grant execute on function private.get_my_independent_bookings(text,timestamptz,timestamptz,integer,integer) to authenticated;

-- Extend the event outbox to notify the correct side about reschedule requests and decisions.
create or replace function private.enqueue_independent_booking_notifications()
returns trigger language plpgsql security definer
set search_path = pg_catalog, public, private, auth
as $function$
declare
 v_appointment public.independent_appointments%rowtype;
 v_professional public.professional_profiles%rowtype;
 v_customer_name text;
 v_when text;
 v_service text;
 v_title text;
 v_body text;
 v_customer_message boolean:=false;
 v_provider_message boolean:=false;
 v_recipient record;
 v_channel text;
 v_email_enabled boolean;
 v_sms_enabled boolean;
 v_whatsapp_enabled boolean;
 v_phone_verified boolean;
begin
 if new.event_type not in (
  'booking.created','booking.accepted','booking.declined','booking.customer_cancelled',
  'booking.status_changed','booking.reminder_24h','booking.reminder_2h',
  'booking.customer_rescheduled','booking.reschedule_requested','booking.reschedule_accepted',
  'booking.reschedule_declined','booking.provider_rescheduled'
 ) then return new; end if;
 select * into v_appointment from public.independent_appointments where id=new.independent_appointment_id;
 if not found then return new; end if;
 if new.event_type='booking.customer_cancelled'
    or (new.event_type='booking.status_changed' and new.to_status='cancelled') then
  update public.independent_notification_delivery_jobs
  set status='suppressed',last_error='appointment_cancelled',locked_at=null,updated_at=now()
  where appointment_id=v_appointment.id
    and event_type in ('booking.reminder_24h','booking.reminder_2h')
    and status in ('queued','retry');
 end if;
 select * into v_professional from public.professional_profiles where id=v_appointment.professional_profile_id;
 select coalesce(p.full_name,'Customer') into v_customer_name from public.profiles p where p.id=v_appointment.customer_id;
 v_service:=coalesce(v_appointment.service_name_snapshot,'Your selected service');
 v_when:=to_char(coalesce(nullif(new.metadata->>'proposed_starts_at','')::timestamptz,v_appointment.starts_at) at time zone coalesce(v_professional.timezone,'Africa/Nairobi'),'Dy DD Mon YYYY HH12:MI AM');
 if new.event_type='booking.created' then v_customer_message:=true;v_provider_message:=true;
 elsif new.event_type in ('booking.accepted','booking.declined','booking.reschedule_accepted','booking.reschedule_declined','booking.provider_rescheduled','booking.customer_rescheduled') then v_customer_message:=true;
 elsif new.event_type in ('booking.customer_cancelled','booking.reschedule_requested') then v_provider_message:=true;
 elsif new.event_type='booking.status_changed' and new.to_status in ('in_service','completed','cancelled') then v_customer_message:=true;
 elsif new.event_type in ('booking.reminder_24h','booking.reminder_2h') then v_customer_message:=true;
 end if;
 for v_recipient in
  select v_appointment.customer_id as user_id,'customer'::text as recipient_type where v_customer_message
  union
  select m.user_id,'provider'::text as recipient_type from public.provider_account_memberships m
  where v_provider_message and m.provider_account_id=v_appointment.provider_account_id
    and m.active is true and m.role in ('owner','admin','manager')
 loop
  if v_recipient.recipient_type='customer' then
   v_title:=case new.event_type
    when 'booking.created' then 'Booking request received'
    when 'booking.accepted' then 'Your booking is confirmed'
    when 'booking.declined' then 'Booking request update'
    when 'booking.customer_rescheduled' then 'Your booking time was changed'
    when 'booking.reschedule_accepted' then 'Your new appointment time is confirmed'
    when 'booking.reschedule_declined' then 'Your new appointment time was not accepted'
    when 'booking.provider_rescheduled' then 'Your professional changed the appointment time'
    when 'booking.reminder_24h' then 'Your appointment is coming up tomorrow'
    when 'booking.reminder_2h' then 'Your appointment is coming up soon'
    when 'booking.status_changed' then case new.to_status
      when 'in_service' then 'Your service has started'
      when 'completed' then 'Your service is complete'
      else 'Your booking was cancelled' end
    else 'Booking update' end;
   v_body:=case new.event_type
    when 'booking.created' then format('Your request for %s with %s is recorded for %s. The professional will review the request and update its status.',v_service,coalesce(v_professional.display_name,'your professional'),v_when)
    when 'booking.accepted' then format('%s has accepted your %s booking for %s.',coalesce(v_professional.display_name,'Your professional'),v_service,v_when)
    when 'booking.declined' then format('%s could not accept your %s request for %s. Please choose another available time.',coalesce(v_professional.display_name,'Your professional'),v_service,v_when)
    when 'booking.customer_rescheduled' then format('Your %s booking has been moved to %s.',v_service,v_when)
    when 'booking.reschedule_accepted' then format('%s accepted your requested %s appointment time: %s.',coalesce(v_professional.display_name,'Your professional'),v_service,v_when)
    when 'booking.reschedule_declined' then format('%s could not accept your requested %s appointment time. Your original booking remains scheduled.',coalesce(v_professional.display_name,'Your professional'),v_service)
    when 'booking.provider_rescheduled' then format('%s changed your %s appointment to %s. Please review the updated time in your bookings.',coalesce(v_professional.display_name,'Your professional'),v_service,v_when)
    when 'booking.reminder_24h' then format('Reminder: your %s appointment with %s is scheduled for %s.',v_service,coalesce(v_professional.display_name,'your professional'),v_when)
    when 'booking.reminder_2h' then format('Reminder: your %s appointment with %s is scheduled for %s. Please prepare to arrive on time.',v_service,coalesce(v_professional.display_name,'your professional'),v_when)
    when 'booking.status_changed' then case new.to_status
      when 'in_service' then format('%s has started your %s appointment.',coalesce(v_professional.display_name,'Your professional'),v_service)
      when 'completed' then format('Your %s appointment with %s has been marked complete.',v_service,coalesce(v_professional.display_name,'your professional'))
      else format('Your %s booking with %s for %s was cancelled.',v_service,coalesce(v_professional.display_name,'your professional'),v_when) end
    else 'There is an update to your independent booking.' end;
  else
   v_title:=case new.event_type when 'booking.created' then 'New booking request' when 'booking.reschedule_requested' then 'Customer requested a new appointment time' else 'Customer cancelled a booking' end;
   v_body:=case new.event_type
    when 'booking.created' then format('%s requested %s for %s.',v_customer_name,v_service,v_when)
    when 'booking.reschedule_requested' then format('%s requested to move %s to %s. Review the request in provider bookings.',v_customer_name,v_service,v_when)
    else format('%s cancelled the %s booking scheduled for %s.',v_customer_name,v_service,v_when) end;
  end if;
  select coalesce(p.email_enabled,true),coalesce(p.sms_enabled,false),coalesce(p.whatsapp_enabled,false)
  into v_email_enabled,v_sms_enabled,v_whatsapp_enabled
  from public.independent_notification_preferences p where p.user_id=v_recipient.user_id;
  if not found then v_email_enabled:=true;v_sms_enabled:=false;v_whatsapp_enabled:=false; end if;
  select u.phone_confirmed_at is not null into v_phone_verified from auth.users u where u.id=v_recipient.user_id;
  v_sms_enabled:=v_sms_enabled and coalesce(v_phone_verified,false);
  v_whatsapp_enabled:=v_whatsapp_enabled and coalesce(v_phone_verified,false);
  foreach v_channel in array array['email','sms','whatsapp'] loop
   if (v_channel='email' and v_email_enabled) or (v_channel='sms' and v_sms_enabled) or (v_channel='whatsapp' and v_whatsapp_enabled) then
    insert into public.independent_notification_delivery_jobs(
      source_event_id,appointment_id,provider_account_id,recipient_user_id,recipient_type,event_type,channel,title,body
    ) values (
      new.id,v_appointment.id,v_appointment.provider_account_id,v_recipient.user_id,
      v_recipient.recipient_type,new.event_type,v_channel,v_title,v_body
    ) on conflict(source_event_id,recipient_user_id,channel) do nothing;
   end if;
  end loop;
 end loop;
 return new;
end;
$function$;

-- Add reschedule request status and policy information to the public provider inbox only via an authorized RPC.

-- Public read wrappers expose only the caller's own request state or the
-- authorized provider account's pending requests.
create or replace function public.get_independent_provider_reschedule_requests(p_provider_account_id uuid)
returns jsonb language plpgsql stable security definer set search_path=''
as $function$
declare v_actor uuid:=(select auth.uid()); v_result jsonb;
begin
  if v_actor is null or not exists(select 1 from public.profiles p
    where p.id=v_actor and p.suspended_at is null and p.deleted_at is null) then
    raise exception 'active_account_required';
  end if;
  if not exists(select 1 from public.provider_accounts a
    where a.id=p_provider_account_id and a.provider_type='independent' and a.status='active')
    or not private.provider_account_can_manage_professionals(p_provider_account_id) then
    raise exception 'forbidden';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',r.id,'appointment_id',r.independent_appointment_id,
    'customer_name',coalesce(p.full_name,'Customer'),
    'service_name',a.service_name_snapshot,'old_starts_at',r.old_starts_at,
    'proposed_starts_at',r.proposed_starts_at,'proposed_ends_at',r.proposed_ends_at,
    'reason',r.reason,'expires_at',r.expires_at
  ) order by r.created_at),'[]'::jsonb)
  into v_result
  from public.independent_booking_reschedule_requests r
  join public.independent_appointments a on a.id=r.independent_appointment_id
  join public.profiles p on p.id=a.customer_id
  where r.provider_account_id=p_provider_account_id and r.status='pending'
    and r.expires_at>now() and a.status='confirmed';
  return v_result;
end;
$function$;
revoke all on function public.get_independent_provider_reschedule_requests(uuid) from public,anon;
grant execute on function public.get_independent_provider_reschedule_requests(uuid) to authenticated;

create or replace function public.get_my_independent_booking_reschedule_requests()
returns jsonb language plpgsql stable security definer set search_path=''
as $function$
declare v_actor uuid:=(select auth.uid()); v_result jsonb;
begin
  if v_actor is null or not exists(select 1 from public.profiles p
    where p.id=v_actor and p.role='customer' and p.suspended_at is null and p.deleted_at is null) then
    raise exception 'active_customer_account_required';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',r.id,'appointment_id',r.independent_appointment_id,
    'status',case when r.status='pending' and r.expires_at<=now() then 'expired' else r.status end,
    'proposed_starts_at',r.proposed_starts_at,'proposed_ends_at',r.proposed_ends_at,
    'expires_at',r.expires_at
  )),'[]'::jsonb)
  into v_result
  from public.independent_booking_reschedule_requests r
  where r.requested_by=v_actor and r.status in ('pending','accepted','declined','expired','cancelled');
  return v_result;
end;
$function$;
revoke all on function public.get_my_independent_booking_reschedule_requests() from public,anon;
grant execute on function public.get_my_independent_booking_reschedule_requests() to authenticated;
