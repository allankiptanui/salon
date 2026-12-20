CREATE OR REPLACE FUNCTION public.book_appointment_for_salon(p_salon uuid, p_branch uuid, p_customer uuid, p_service uuid, p_staff uuid, p_start timestamp with time zone, p_notes text, p_key text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_svc public.salon_services%rowtype;
  v_id uuid;
  v_hold_minutes integer;
  v_deposit_percent integer;
  v_hold_expires_at timestamptz;
  v_existing public.appointments%rowtype;
begin
  if not exists(
    select 1 from public.salon_customers c
    join public.profiles p on p.id=c.customer_id
    where c.salon_id=p_salon and c.customer_id=p_customer and c.active
      and p.suspended_at is null and p.deleted_at is null
  ) then raise exception 'forbidden'; end if;

  if p_key is not null then
    perform pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended(p_customer::text || ':salon-booking:' || p_key, 0)
    );
    select * into v_existing from public.appointments
    where customer_id=p_customer and idempotency_key=p_key;
    if found then
      if v_existing.salon_id is distinct from p_salon
         or v_existing.branch_id is distinct from p_branch
         or v_existing.service_id is distinct from p_service
         or v_existing.staff_id is distinct from p_staff
         or v_existing.starts_at is distinct from p_start
         or v_existing.notes is distinct from left(p_notes,500)
         or v_existing.recipient_age is not null
         or v_existing.recipient_name is not null then
        raise exception 'idempotency_key_conflict';
      end if;
      return v_existing.id;
    end if;
  end if;

  if not exists(select 1 from public.salon_branches where id=p_branch and salon_id=p_salon and active) then
    raise exception 'service_unavailable';
  end if;

  select * into v_svc from public.salon_services
  where id=p_service and salon_id=p_salon and active and deleted_at is null;
  if not found then raise exception 'service_unavailable'; end if;
  if v_svc.branch_id is not null and v_svc.branch_id<>p_branch then raise exception 'service_unavailable'; end if;

  if not exists(
    select 1 from public.staff_profiles sp
    join public.salon_memberships sm on sm.salon_id=sp.salon_id and sm.user_id=sp.user_id
    where sp.salon_id=p_salon and sp.branch_id=p_branch and sp.user_id=p_staff
      and sp.active and sm.active and sm.role='staff'
  ) then raise exception 'service_unavailable'; end if;

  if not exists(
    select 1 from public.get_slots_for_salon(
      p_salon,p_branch,p_service,p_staff,(p_start at time zone 'Africa/Nairobi')::date
    ) s where s.slot=p_start
  ) then raise exception 'slot_unavailable'; end if;

  v_hold_minutes:=greatest(1,least(60,public.setting_int_for_salon(p_salon,'payment_hold_minutes',10)));
  v_deposit_percent:=greatest(1,least(100,public.setting_int_for_salon(p_salon,'deposit_percent',30)));
  v_hold_expires_at:=now()+make_interval(mins=>v_hold_minutes);

  begin
    insert into public.appointments(
      customer_id,staff_id,service_id,starts_at,ends_at,price,notes,idempotency_key,
      salon_id,branch_id,payment_hold_expires_at,service_duration_min_snapshot
    ) values(
      p_customer,p_staff,p_service,p_start,p_start+make_interval(mins=>v_svc.duration_min),
      v_svc.price,left(p_notes,500),p_key,p_salon,p_branch,v_hold_expires_at,v_svc.duration_min
    )
    on conflict(customer_id,idempotency_key) where idempotency_key is not null
    do nothing returning id into v_id;
  exception when exclusion_violation then raise exception 'slot_unavailable';
  end;

  if v_id is null and p_key is not null then
    select * into v_existing from public.appointments
    where customer_id=p_customer and idempotency_key=p_key;
    if found then
      if v_existing.salon_id is distinct from p_salon
         or v_existing.branch_id is distinct from p_branch
         or v_existing.service_id is distinct from p_service
         or v_existing.staff_id is distinct from p_staff
         or v_existing.starts_at is distinct from p_start
         or v_existing.notes is distinct from left(p_notes,500)
         or v_existing.recipient_age is not null
         or v_existing.recipient_name is not null then
        raise exception 'idempotency_key_conflict';
      end if;
      return v_existing.id;
    end if;
  end if;
  if v_id is null then raise exception 'slot_unavailable'; end if;

  insert into public.notifications(user_id,salon_id,title,body) values
    (p_customer,p_salon,'Booking received',
      v_svc.name||' on '||to_char(p_start at time zone 'Africa/Nairobi','DD Mon YYYY HH24:MI')
      ||'. Pay the '||v_deposit_percent::text||'% deposit within '||v_hold_minutes::text||' minutes to secure this booking.'),
    (p_staff,p_salon,'New appointment',
      v_svc.name||' on '||to_char(p_start at time zone 'Africa/Nairobi','DD Mon YYYY HH24:MI'));

  insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id,meta)
  values(p_customer,p_salon,'booking.create','appointment',v_id::text,
    jsonb_build_object('branch_id',p_branch,'deposit_percent',v_deposit_percent,
      'payment_hold_minutes',v_hold_minutes,'payment_hold_expires_at',v_hold_expires_at));
  return v_id;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.book_appointment_for_salon_with_age(p_salon uuid, p_branch uuid, p_customer uuid, p_service uuid, p_staff uuid, p_start timestamp with time zone, p_notes text, p_key text, p_recipient_age integer, p_recipient_name text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_service public.salon_services%rowtype;
  v_category record;
  v_variant_id uuid;
  v_variant_branch uuid;
  v_price integer;
  v_source text;
  v_appointment uuid;
  v_existing_age integer;
  v_existing public.appointments%rowtype;
begin
  if p_recipient_age not between 0 and 120
     or length(trim(coalesce(p_recipient_name,''))) not between 2 and 80 then
    raise exception 'invalid_recipient_details';
  end if;

  if not exists(
    select 1 from public.salon_customers c
    join public.profiles p on p.id=c.customer_id
    where c.salon_id=p_salon and c.customer_id=p_customer and c.active
      and p.suspended_at is null and p.deleted_at is null
  ) then raise exception 'forbidden'; end if;

  if p_key is not null then
    perform pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended(p_customer::text || ':salon-booking:' || p_key, 0)
    );
    select * into v_existing from public.appointments
    where customer_id=p_customer and idempotency_key=p_key;
    if found then
      if v_existing.salon_id is distinct from p_salon
         or v_existing.branch_id is distinct from p_branch
         or v_existing.service_id is distinct from p_service
         or v_existing.staff_id is distinct from p_staff
         or v_existing.starts_at is distinct from p_start
         or v_existing.notes is distinct from left(p_notes,500)
         or v_existing.recipient_age is distinct from p_recipient_age
         or v_existing.recipient_name is distinct from trim(p_recipient_name) then
        raise exception 'idempotency_key_conflict';
      end if;
      return v_existing.id;
    end if;
  end if;

  select * into v_service from public.salon_services
  where id=p_service and salon_id=p_salon and active and deleted_at is null;
  if not found then raise exception 'service_unavailable'; end if;
  if v_service.branch_id is not null and v_service.branch_id<>p_branch then raise exception 'service_unavailable'; end if;

  select c.id,c.category_key,c.label into v_category
  from public.salon_age_categories c
  where c.salon_id=p_salon and c.active
    and p_recipient_age>=c.min_age and (c.max_age is null or p_recipient_age<=c.max_age)
  order by c.min_age desc limit 2;
  if not found then raise exception 'age_category_not_configured'; end if;
  if (select count(*) from public.salon_age_categories c where c.salon_id=p_salon and c.active
      and p_recipient_age>=c.min_age and (c.max_age is null or p_recipient_age<=c.max_age))<>1 then
    raise exception 'age_category_ambiguous';
  end if;

  select p.id,p.price,p.branch_id into v_variant_id,v_price,v_variant_branch
  from public.service_price_variants p
  where p.salon_id=p_salon and p.service_id=p_service and p.age_category_id=v_category.id
    and p.active and p.effective_from<=current_date
    and (p.effective_to is null or p.effective_to>=current_date)
    and (p.branch_id is null or p.branch_id=p_branch)
  order by (p.branch_id is not null) desc,p.effective_from desc,p.created_at desc limit 1;
  if found then
    v_source:=case when v_variant_branch is null then 'salon_variant' else 'branch_variant' end;
  elsif v_category.category_key='adult' then
    v_price:=v_service.price;
    v_variant_id:=null;
    v_source:='adult_base';
  else
    raise exception 'child_service_price_not_configured';
  end if;

  v_appointment:=public.book_appointment_for_salon(
    p_salon,p_branch,p_customer,p_service,p_staff,p_start,p_notes,p_key
  );
  update public.appointments set
    price=v_price,gross_price=v_price,recipient_name=trim(p_recipient_name),
    recipient_age=p_recipient_age,age_category_id=v_category.id,age_category_label_snapshot=v_category.label,
    price_variant_id=v_variant_id,price_source=v_source,updated_at=now()
  where id=v_appointment and salon_id=p_salon and customer_id=p_customer
    and status='pending' and payment_status='unpaid' and discount_amount=0;
  if not found then raise exception 'booking_price_snapshot_conflict'; end if;

  insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id,meta)
  values(p_customer,p_salon,'booking.age_price_applied','appointment',v_appointment::text,
    jsonb_build_object('recipient_age',p_recipient_age,'age_category_id',v_category.id,
      'price_variant_id',v_variant_id,'price',v_price,'price_source',v_source));
  return v_appointment;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.book_walk_in_appointment_for_salon(p_actor uuid, p_salon uuid, p_branch uuid, p_customer uuid, p_service uuid, p_staff uuid, p_start timestamp with time zone, p_notes text, p_key text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_customer::text || ':salon-booking:' || p_key, 0)
  );
  select * into v_existing from public.appointments
   where customer_id=p_customer and idempotency_key=p_key;
  if found then
    if v_existing.salon_id is distinct from p_salon
       or v_existing.branch_id is distinct from p_branch
       or v_existing.service_id is distinct from p_service
       or v_existing.staff_id is distinct from p_staff
       or v_existing.starts_at is distinct from p_start
       or v_existing.notes is distinct from left('Walk-in · '||coalesce(p_notes,''),500)
       or v_existing.recipient_age is not null
       or v_existing.recipient_name is not null then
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
  ) then raise exception 'slot_unavailable'; end if;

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
    select * into v_existing from public.appointments
     where customer_id=p_customer and idempotency_key=p_key;
    if found then
      if v_existing.salon_id is distinct from p_salon
         or v_existing.branch_id is distinct from p_branch
         or v_existing.service_id is distinct from p_service
         or v_existing.staff_id is distinct from p_staff
         or v_existing.starts_at is distinct from p_start
         or v_existing.notes is distinct from left('Walk-in · '||coalesce(p_notes,''),500)
         or v_existing.recipient_age is not null
         or v_existing.recipient_name is not null then
        raise exception 'idempotency_key_conflict';
      end if;
      return v_existing.id;
    end if;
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
$function$
;

CREATE OR REPLACE FUNCTION public.book_walk_in_appointment_for_salon_with_age(p_actor uuid, p_salon uuid, p_branch uuid, p_customer uuid, p_service uuid, p_staff uuid, p_start timestamp with time zone, p_notes text, p_key text, p_recipient_age integer, p_recipient_name text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_service public.salon_services%rowtype;
  v_category record;
  v_variant_id uuid;
  v_variant_branch uuid;
  v_price integer;
  v_source text;
  v_appointment uuid;
  v_existing_age integer;
  v_existing_name text;
  v_existing_service uuid;
  v_existing_staff uuid;
  v_existing_start timestamptz;
  v_role text;
  v_existing public.appointments%rowtype;
begin
  if p_recipient_age not between 0 and 120
     or length(trim(coalesce(p_recipient_name,''))) not between 2 and 80 then
    raise exception 'invalid_recipient_details';
  end if;

  select m.role into v_role
  from public.salon_memberships m
  where m.salon_id=p_salon and m.user_id=p_actor and m.active;
  if coalesce(v_role,'') not in ('owner','admin','manager','receptionist') then raise exception 'forbidden'; end if;
  if not exists(select 1 from public.profiles where id=p_actor and suspended_at is null and deleted_at is null) then raise exception 'forbidden'; end if;
  if v_role in ('manager','receptionist') and not exists(
    select 1 from public.salon_branch_assignments
    where salon_id=p_salon and user_id=p_actor and branch_id=p_branch and active
  ) then raise exception 'forbidden'; end if;
  if not exists(select 1 from public.salon_branches where id=p_branch and salon_id=p_salon and active) then raise exception 'branch_not_found'; end if;
  if not exists(select 1 from public.salon_customers where salon_id=p_salon and customer_id=p_customer and active) then raise exception 'customer_not_found'; end if;
  if length(coalesce(p_key,''))<8 or length(p_key)>100 then raise exception 'invalid_idempotency_key'; end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_customer::text || ':salon-booking:' || p_key, 0)
  );
  select * into v_existing from public.appointments
  where customer_id=p_customer and idempotency_key=p_key;
  if found then
    if v_existing.salon_id is distinct from p_salon
       or v_existing.branch_id is distinct from p_branch
       or v_existing.service_id is distinct from p_service
       or v_existing.staff_id is distinct from p_staff
       or v_existing.starts_at is distinct from p_start
       or v_existing.notes is distinct from left('Walk-in · '||coalesce(p_notes,''),500)
       or v_existing.recipient_age is distinct from p_recipient_age
       or v_existing.recipient_name is distinct from trim(p_recipient_name) then
      raise exception 'idempotency_key_conflict';
    end if;
    return v_existing.id;
  end if;

  select * into v_service
  from public.salon_services
  where id=p_service and salon_id=p_salon and active and deleted_at is null;
  if not found or (v_service.branch_id is not null and v_service.branch_id<>p_branch) then
    raise exception 'service_unavailable';
  end if;

  select c.id,c.category_key,c.label into v_category
  from public.salon_age_categories c
  where c.salon_id=p_salon and c.active
    and p_recipient_age>=c.min_age and (c.max_age is null or p_recipient_age<=c.max_age)
  order by c.min_age desc limit 2;
  if not found then raise exception 'age_category_not_configured'; end if;
  if (select count(*) from public.salon_age_categories c
      where c.salon_id=p_salon and c.active
        and p_recipient_age>=c.min_age and (c.max_age is null or p_recipient_age<=c.max_age))<>1 then
    raise exception 'age_category_ambiguous';
  end if;

  select p.id,p.price,p.branch_id into v_variant_id,v_price,v_variant_branch
  from public.service_price_variants p
  where p.salon_id=p_salon and p.service_id=p_service and p.age_category_id=v_category.id
    and p.active and p.effective_from<=current_date
    and (p.effective_to is null or p.effective_to>=current_date)
    and (p.branch_id is null or p.branch_id=p_branch)
  order by (p.branch_id is not null) desc,p.effective_from desc,p.created_at desc
  limit 1;
  if found then
    v_source:=case when v_variant_branch is null then 'salon_variant' else 'branch_variant' end;
  elsif v_category.category_key='adult' then
    v_price:=v_service.price;
    v_variant_id:=null;
    v_source:='adult_base';
  else
    raise exception 'child_service_price_not_configured';
  end if;

  v_appointment:=public.book_walk_in_appointment_for_salon(
    p_actor,p_salon,p_branch,p_customer,p_service,p_staff,p_start,p_notes,p_key
  );

  update public.appointments set
    price=v_price,gross_price=v_price,recipient_name=trim(p_recipient_name),
    recipient_age=p_recipient_age,age_category_id=v_category.id,
    age_category_label_snapshot=v_category.label,price_variant_id=v_variant_id,
    price_source=v_source,updated_at=now()
  where id=v_appointment and salon_id=p_salon and customer_id=p_customer
    and status='pending' and payment_status='unpaid' and discount_amount=0;
  if not found then raise exception 'booking_price_snapshot_conflict'; end if;

  insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id,meta)
  values(p_actor,p_salon,'booking.walk_in_age_price_applied','appointment',v_appointment::text,
    jsonb_build_object('branch_id',p_branch,'recipient_age',p_recipient_age,
      'age_category_id',v_category.id,'price_variant_id',v_variant_id,
      'price',v_price,'price_source',v_source));
  return v_appointment;
end;
$function$
;
