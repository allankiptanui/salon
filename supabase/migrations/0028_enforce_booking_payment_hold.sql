-- 0028: enforce the configured deposit hold when a booking is created.
-- Existing appointments and payment ledger rows are preserved.
begin;

create or replace function public.book_appointment_for_salon(
  p_salon uuid,
  p_branch uuid,
  p_customer uuid,
  p_service uuid,
  p_staff uuid,
  p_start timestamptz,
  p_notes text,
  p_key text
) returns uuid
language plpgsql
security definer
set search_path=public
as $function$
declare
  v_svc public.salon_services%rowtype;
  v_id uuid;
  v_hold_minutes integer;
  v_deposit_percent integer;
  v_hold_expires_at timestamptz;
begin
  if not exists(
    select 1
    from public.salon_customers c
    join public.profiles p on p.id=c.customer_id
    where c.salon_id=p_salon and c.customer_id=p_customer and c.active
      and p.suspended_at is null and p.deleted_at is null
  ) then
    raise exception 'forbidden';
  end if;

  if p_key is not null then
    select id into v_id
    from public.appointments
    where salon_id=p_salon and customer_id=p_customer and idempotency_key=p_key;
    if found then return v_id; end if;
  end if;

  if not exists(
    select 1 from public.salon_branches
    where id=p_branch and salon_id=p_salon and active
  ) then
    raise exception 'service_unavailable';
  end if;

  select * into v_svc
  from public.salon_services
  where id=p_service and salon_id=p_salon and active and deleted_at is null;
  if not found then raise exception 'service_unavailable'; end if;
  if v_svc.branch_id is not null and v_svc.branch_id<>p_branch then
    raise exception 'service_unavailable';
  end if;

  if not exists(
    select 1
    from public.staff_profiles sp
    join public.salon_memberships sm
      on sm.salon_id=sp.salon_id and sm.user_id=sp.user_id
    where sp.salon_id=p_salon and sp.branch_id=p_branch and sp.user_id=p_staff
      and sp.active and sm.active and sm.role='staff'
  ) then
    raise exception 'service_unavailable';
  end if;

  if not exists(
    select 1
    from public.get_slots_for_salon(
      p_salon,p_branch,p_service,p_staff,(p_start at time zone 'Africa/Nairobi')::date
    ) s
    where s.slot=p_start
  ) then
    raise exception 'slot_unavailable';
  end if;

  v_hold_minutes := greatest(1,least(60,public.setting_int_for_salon(p_salon,'payment_hold_minutes',10)));
  v_deposit_percent := greatest(1,least(100,public.setting_int_for_salon(p_salon,'deposit_percent',30)));
  v_hold_expires_at := now()+make_interval(mins=>v_hold_minutes);

  begin
    insert into public.appointments(
      customer_id,staff_id,service_id,starts_at,ends_at,price,notes,idempotency_key,
      salon_id,branch_id,payment_hold_expires_at
    )
    values(
      p_customer,p_staff,p_service,p_start,
      p_start+make_interval(mins=>v_svc.duration_min),
      v_svc.price,left(p_notes,500),p_key,p_salon,p_branch,v_hold_expires_at
    )
    on conflict(customer_id,idempotency_key) where idempotency_key is not null
    do nothing
    returning id into v_id;
  exception when exclusion_violation then
    raise exception 'slot_unavailable';
  end;

  if v_id is null and p_key is not null then
    select id into v_id
    from public.appointments
    where salon_id=p_salon and customer_id=p_customer and idempotency_key=p_key;
    if v_id is not null then return v_id; end if;
  end if;
  if v_id is null then raise exception 'slot_unavailable'; end if;

  insert into public.notifications(user_id,salon_id,title,body)
  values
    (p_customer,p_salon,'Booking received',
      v_svc.name||' on '||to_char(p_start at time zone 'Africa/Nairobi','DD Mon YYYY HH24:MI')
      ||'. Pay the '||v_deposit_percent::text||'% deposit within '||v_hold_minutes::text||' minutes to secure this booking.'),
    (p_staff,p_salon,'New appointment',
      v_svc.name||' on '||to_char(p_start at time zone 'Africa/Nairobi','DD Mon YYYY HH24:MI'));

  insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id,meta)
  values(
    p_customer,p_salon,'booking.create','appointment',v_id::text,
    jsonb_build_object(
      'branch_id',p_branch,
      'deposit_percent',v_deposit_percent,
      'payment_hold_minutes',v_hold_minutes,
      'payment_hold_expires_at',v_hold_expires_at
    )
  );
  return v_id;
end;
$function$;

create or replace function public.expire_unpaid_appointment_holds(p_actor uuid,p_salon uuid)
returns integer
language plpgsql
security definer
set search_path=public
as $function$
declare
  v_count integer:=0;
  v_expired record;
  v_hold_minutes integer;
  v_deposit_percent integer;
begin
  if not exists(
    select 1 from public.profiles
    where id=p_actor and suspended_at is null and deleted_at is null
  ) or not (
    exists(select 1 from public.salon_customers where salon_id=p_salon and customer_id=p_actor and active)
    or public.has_salon_membership(p_actor,p_salon,array['owner','admin','manager','staff'])
  ) then
    raise exception 'forbidden';
  end if;

  v_hold_minutes := greatest(1,least(60,public.setting_int_for_salon(p_salon,'payment_hold_minutes',10)));
  v_deposit_percent := greatest(1,least(100,public.setting_int_for_salon(p_salon,'deposit_percent',30)));

  for v_expired in
    update public.appointments a
    set status='cancelled',updated_at=now()
    where a.salon_id=p_salon and a.status='pending' and a.payment_status='unpaid'
      and a.payment_hold_expires_at is not null and a.payment_hold_expires_at<=now()
      and not exists(
        select 1 from public.salon_payments p
        where p.salon_id=a.salon_id and p.appointment_id=a.id
          and p.status in ('initiating','pending','succeeded')
      )
    returning a.id,a.customer_id
  loop
    v_count:=v_count+1;
    insert into public.notifications(user_id,salon_id,title,body)
    values(
      v_expired.customer_id,p_salon,'Booking hold expired',
      'Your booking was released because the '||v_deposit_percent::text
      ||'% deposit was not received within '||v_hold_minutes::text||' minutes.'
    );
    insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id)
    values(p_actor,p_salon,'appointment.payment_hold_expired','appointment',v_expired.id::text);
  end loop;
  return v_count;
end;
$function$;

revoke all on function public.book_appointment_for_salon(uuid,uuid,uuid,uuid,uuid,timestamptz,text,text) from public,anon,authenticated;
grant execute on function public.book_appointment_for_salon(uuid,uuid,uuid,uuid,uuid,timestamptz,text,text) to service_role;
revoke all on function public.expire_unpaid_appointment_holds(uuid,uuid) from public,anon,authenticated;
grant execute on function public.expire_unpaid_appointment_holds(uuid,uuid) to service_role;

commit;
