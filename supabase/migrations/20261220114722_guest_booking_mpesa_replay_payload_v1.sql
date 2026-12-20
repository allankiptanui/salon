CREATE OR REPLACE FUNCTION public.book_guest_appointment_for_salon_with_age(p_salon uuid, p_branch uuid, p_guest_name text, p_guest_email text, p_guest_phone text, p_service uuid, p_staff uuid, p_start timestamp with time zone, p_notes text, p_key text, p_recipient_age integer, p_recipient_name text, p_token_hash text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare
 v_service public.salon_services%rowtype; v_category record; v_variant_id uuid;
 v_variant_branch uuid; v_price integer; v_source text; v_appointment uuid;
 v_existing public.appointments%rowtype; v_claim public.guest_booking_claims%rowtype;
 v_hold_minutes integer; v_deposit_percent integer; v_hold_expires_at timestamptz;
begin
 if p_salon is null or p_branch is null or p_service is null or p_staff is null or p_start is null
 or p_recipient_age is null or p_recipient_age not between 0 and 120
 or length(btrim(coalesce(p_guest_name,''))) not between 2 and 80
 or length(btrim(coalesce(p_recipient_name,''))) not between 2 and 80
 or length(btrim(coalesce(p_guest_email,''))) not between 5 and 254
 or btrim(p_guest_email) !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
 or (p_guest_phone is not null and length(btrim(p_guest_phone)) not between 7 and 32)
 or p_key is null or length(btrim(p_key)) not between 16 and 128
 or p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' or p_start<=now()
 then raise exception 'invalid_guest_booking_details'; end if;
 if not exists(select 1 from public.salons where id=p_salon and active) then raise exception 'salon_unavailable'; end if;
 if not exists(select 1 from public.salon_branches where id=p_branch and salon_id=p_salon and active) then raise exception 'branch_unavailable'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_salon::text||':'||p_key,1));
 select * into v_existing from public.appointments where salon_id=p_salon and customer_id is null and guest_idempotency_key=p_key for update;
 if found then
  if v_existing.guest_name is distinct from btrim(p_guest_name)
  or lower(v_existing.guest_email) is distinct from lower(btrim(p_guest_email))
  or coalesce(v_existing.guest_phone,'') is distinct from coalesce(nullif(btrim(p_guest_phone),''),'')
  or v_existing.branch_id is distinct from p_branch or v_existing.service_id is distinct from p_service
  or v_existing.staff_id is distinct from p_staff or v_existing.starts_at is distinct from p_start
  or v_existing.notes is distinct from left(p_notes,500)
  or v_existing.recipient_age is distinct from p_recipient_age
  or v_existing.recipient_name is distinct from btrim(p_recipient_name)
  then raise exception 'idempotency_key_conflict'; end if;
  if v_existing.status<>'pending' or (v_existing.payment_hold_expires_at is not null and v_existing.payment_hold_expires_at<=now())
  then raise exception 'guest_booking_expired'; end if;
  select * into v_claim from public.guest_booking_claims where appointment_id=v_existing.id for update;
  if found and v_claim.claimed_at is not null then raise exception 'guest_booking_already_claimed'; end if;
  if found then update public.guest_booking_claims set token_hash=decode(p_token_hash,'hex'),expires_at=now()+interval '48 hours' where id=v_claim.id;
  else insert into public.guest_booking_claims(salon_id,appointment_id,token_hash,expires_at) values(p_salon,v_existing.id,decode(p_token_hash,'hex'),now()+interval '48 hours'); end if;
  return v_existing.id;
 end if;
 perform pg_advisory_xact_lock(hashtextextended(p_staff::text,0));
 perform public.expire_guest_booking_holds(p_salon,p_branch);
 select * into v_service from public.salon_services where id=p_service and salon_id=p_salon and active and deleted_at is null and (branch_id is null or branch_id=p_branch);
 if not found then raise exception 'service_unavailable'; end if;
 if not exists(select 1 from public.staff_profiles sp join public.salon_memberships sm on sm.salon_id=sp.salon_id and sm.user_id=sp.user_id
 join public.staff_services ss on ss.salon_id=sp.salon_id and ss.staff_id=sp.user_id
 where sp.salon_id=p_salon and sp.branch_id=p_branch and sp.user_id=p_staff and sp.active and sm.active and sm.role='staff' and ss.service_id=p_service)
 then raise exception 'stylist_unavailable'; end if;
 if not exists(select 1 from public.get_slots_for_salon(p_salon,p_branch,p_service,p_staff,(p_start at time zone 'Africa/Nairobi')::date) s where s.slot=p_start)
 then raise exception 'slot_unavailable'; end if;
 select c.id,c.category_key,c.label into v_category from public.salon_age_categories c
 where c.salon_id=p_salon and c.active and p_recipient_age>=c.min_age and (c.max_age is null or p_recipient_age<=c.max_age)
 order by c.min_age desc limit 2;
 if not found then raise exception 'age_category_not_configured'; end if;
 if (select count(*) from public.salon_age_categories c where c.salon_id=p_salon and c.active
 and p_recipient_age>=c.min_age and (c.max_age is null or p_recipient_age<=c.max_age))<>1
 then raise exception 'age_category_ambiguous'; end if;
 select p.id,p.price,p.branch_id into v_variant_id,v_price,v_variant_branch from public.service_price_variants p
 where p.salon_id=p_salon and p.service_id=p_service and p.age_category_id=v_category.id and p.active
 and p.effective_from<=current_date and (p.effective_to is null or p.effective_to>=current_date)
 and (p.branch_id is null or p.branch_id=p_branch)
 order by (p.branch_id is not null) desc,p.effective_from desc,p.created_at desc limit 1;
 if found then v_source:=case when v_variant_branch is null then 'salon_variant' else 'branch_variant' end;
 elsif v_category.category_key='adult' then v_price:=v_service.price;v_variant_id:=null;v_source:='adult_base';
 else raise exception 'child_service_price_not_configured'; end if;
 v_hold_minutes:=greatest(1,least(60,public.setting_int_for_salon(p_salon,'payment_hold_minutes',10)));
 v_deposit_percent:=greatest(1,least(100,public.setting_int_for_salon(p_salon,'deposit_percent',30)));
 v_hold_expires_at:=now()+interval '48 hours';
 begin
 insert into public.appointments(customer_id,guest_name,guest_email,guest_phone,guest_idempotency_key,staff_id,service_id,
 starts_at,ends_at,status,payment_status,price,gross_price,notes,salon_id,branch_id,payment_hold_expires_at,
 service_duration_min_snapshot,recipient_name,recipient_age,age_category_id,age_category_label_snapshot,price_variant_id,price_source)
 values(null,btrim(p_guest_name),lower(btrim(p_guest_email)),nullif(btrim(coalesce(p_guest_phone,'')),''),p_key,p_staff,p_service,
 p_start,p_start+make_interval(mins=>v_service.duration_min),'pending','unpaid',v_price,v_price,left(p_notes,500),p_salon,p_branch,
 v_hold_expires_at,v_service.duration_min,btrim(p_recipient_name),p_recipient_age,v_category.id,v_category.label,v_variant_id,v_source)
 on conflict(salon_id,guest_idempotency_key) where customer_id is null and guest_idempotency_key is not null
 do nothing returning id into v_appointment;
 exception when exclusion_violation then raise exception 'slot_unavailable'; end;
 if v_appointment is null then raise exception 'slot_unavailable'; end if;
 insert into public.guest_booking_claims(salon_id,appointment_id,token_hash,expires_at)
 values(p_salon,v_appointment,decode(p_token_hash,'hex'),now()+interval '48 hours');
 insert into public.notifications(user_id,salon_id,title,body) values(p_staff,p_salon,'New appointment',
 v_service.name||' on '||to_char(p_start at time zone 'Africa/Nairobi','DD Mon YYYY HH24:MI')||'. Guest booking: '||btrim(p_guest_name)||' ('||lower(btrim(p_guest_email))||').');
 insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id,meta) values(null,p_salon,'booking.guest_create','appointment',v_appointment::text,
 jsonb_build_object('branch_id',p_branch,'deposit_percent',v_deposit_percent,'payment_hold_minutes',v_hold_minutes,
 'guest_verification_hold_hours',48,'payment_hold_expires_at',v_hold_expires_at,'recipient_age',p_recipient_age,
 'age_category_id',v_category.id,'price_variant_id',v_variant_id,'price',v_price,'price_source',v_source));
 return v_appointment;
end;$function$
;

CREATE OR REPLACE FUNCTION public.create_mpesa_payment_for_salon(p_actor uuid, p_salon uuid, p_appointment uuid, p_phone text, p_deposit_percent integer, p_idempotency_key text)
 RETURNS TABLE(payment_id uuid, amount integer, status text, is_new boolean)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  a public.appointments%rowtype;
  existing public.salon_payments%rowtype;
  v_amount integer;
begin
  if p_deposit_percent is null or p_deposit_percent < 1 or p_deposit_percent > 100 then
    raise exception 'invalid_deposit_percent';
  end if;
  if length(coalesce(p_idempotency_key,'')) < 8 or length(p_idempotency_key) > 100 then
    raise exception 'invalid_idempotency_key';
  end if;
  if p_phone is null or char_length(p_phone) <> 12 or p_phone !~ '^254[17][0-9]{8}$' then
    raise exception 'invalid_phone';
  end if;

  select * into a
  from public.appointments
  where id=p_appointment and salon_id=p_salon and customer_id=p_actor
  for update;
  if not found then raise exception 'not_found'; end if;
  if a.status not in ('pending','confirmed') then raise exception 'appointment_not_payable'; end if;
  if a.payment_status in ('deposit_paid','paid') then raise exception 'already_paid'; end if;

  v_amount := greatest(1,ceil(a.price * p_deposit_percent / 100.0)::integer);

  select * into existing from public.salon_payments
  where salon_id=p_salon and customer_id=p_actor
    and appointment_id=p_appointment and idempotency_key=p_idempotency_key;
  if found then
    if existing.provider <> 'mpesa'
       or existing.phone_number is distinct from p_phone
       or existing.amount is distinct from v_amount then
      raise exception 'idempotency_key_conflict';
    end if;
    return query select existing.id,existing.amount,existing.status,false;
    return;
  end if;

  if a.price < 1 then raise exception 'no_payment_due'; end if;
  if a.payment_hold_expires_at is not null and a.payment_hold_expires_at<=now() then
    raise exception 'appointment_not_payable';
  end if;

  if exists (
    select 1 from public.salon_payments p
    where p.salon_id=p_salon and p.appointment_id=p_appointment
      and p.status in ('initiating','pending')
  ) then raise exception 'payment_in_progress'; end if;

  insert into public.salon_payments as inserted(
    salon_id,branch_id,appointment_id,customer_id,amount,phone_number,idempotency_key
  ) values (
    p_salon,a.branch_id,a.id,p_actor,v_amount,p_phone,p_idempotency_key
  ) returning inserted.id,inserted.amount,inserted.status
    into payment_id,amount,status;
  is_new := true;
  return next;
end;
$function$
;
