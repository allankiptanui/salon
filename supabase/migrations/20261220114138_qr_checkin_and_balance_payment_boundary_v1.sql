CREATE OR REPLACE FUNCTION public.create_public_walkin_checkin(p_qr_token_hash text, p_customer_name text, p_recipient_name text, p_phone_e164 text, p_email text, p_notification_channel text, p_transactional_contact_consent boolean, p_service_id uuid, p_recipient_age integer, p_access_token_hash text, p_idempotency_key text, p_request_fingerprint text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_qr record;
  v_service record;
  v_category record;
  v_price integer;
  v_price_branch uuid;
  v_price_variant uuid;
  v_price_source text;
  v_number integer;
  v_entry uuid;
  v_position integer;
  v_existing record;
begin
  if p_qr_token_hash is null or length(p_qr_token_hash) <> 64
     or p_access_token_hash is null or length(p_access_token_hash) <> 64
     or p_idempotency_key is null or length(p_idempotency_key) not between 8 and 100
     or p_request_fingerprint is null or length(p_request_fingerprint) <> 64 then
    raise exception 'invalid_checkin_token';
  end if;
  if length(trim(coalesce(p_customer_name,''))) not between 2 and 80
     or length(trim(coalesce(p_recipient_name,''))) not between 2 and 80
     or left(coalesce(p_phone_e164,''),1)<>'+'
     or substring(coalesce(p_phone_e164,'') from 2) !~ '^[1-9][0-9]{7,14}$'
     or p_recipient_age not between 0 and 120
     or coalesce(p_notification_channel,'none') not in ('sms','whatsapp','email','none')
     or (coalesce(p_notification_channel,'none')<>'none' and not coalesce(p_transactional_contact_consent,false))
     or (p_notification_channel='email' and nullif(trim(coalesce(p_email,'')),'') is null) then
    raise exception 'invalid_checkin_details';
  end if;

  select q.salon_id, q.branch_id, b.timezone
    into v_qr
  from public.branch_checkin_qr q
  join public.salon_branches b on b.id=q.branch_id and b.salon_id=q.salon_id
  where q.token_hash=p_qr_token_hash and q.active and q.revoked_at is null and b.active
  limit 1;
  if not found then raise exception 'invalid_or_revoked_qr'; end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_qr.branch_id::text || ':public-walkin-checkin:' || p_idempotency_key, 0)
  );

  select e.id,e.queue_number,e.price_snapshot,e.price_source,e.age_category_id,e.recipient_age,
         e.request_fingerprint,
         e.queue_date,e.status,e.checked_in_at
    into v_existing
  from public.walk_in_queue_entries e
  where e.branch_id=v_qr.branch_id and e.idempotency_key=p_idempotency_key;
  if found then
    if v_existing.request_fingerprint <> p_request_fingerprint then
      raise exception 'idempotency_key_conflict';
    end if;
    select count(*)::integer into v_position
    from public.walk_in_queue_entries e
    where e.branch_id=v_qr.branch_id and e.queue_date=v_existing.queue_date
      and e.status in ('waiting','called') and e.checked_in_at<=v_existing.checked_in_at;
    return jsonb_build_object(
      'id',v_existing.id,'queue_number',v_existing.queue_number,
      'queue_label','W-'||lpad(v_existing.queue_number::text,3,'0'),
      'position',greatest(v_position,1),'price',v_existing.price_snapshot,'currency','KES',
      'category',(select c.category_key from public.salon_age_categories c where c.id=v_existing.age_category_id),
      'status',v_existing.status,'branch_id',v_qr.branch_id
    );
  end if;

  select s.id, s.name, s.price, s.branch_id, s.active, s.deleted_at
    into v_service
  from public.salon_services s
  where s.id=p_service_id and s.salon_id=v_qr.salon_id
  limit 1;
  if not found or not v_service.active or v_service.deleted_at is not null
     or (v_service.branch_id is not null and v_service.branch_id<>v_qr.branch_id) then
    raise exception 'service_unavailable';
  end if;

  select c.id, c.category_key, c.label
    into v_category
  from public.salon_age_categories c
  where c.salon_id=v_qr.salon_id and c.active
    and p_recipient_age>=c.min_age and (c.max_age is null or p_recipient_age<=c.max_age)
  order by c.min_age desc
  limit 2;
  if not found then raise exception 'age_category_not_configured'; end if;
  if (select count(*) from public.salon_age_categories c
      where c.salon_id=v_qr.salon_id and c.active
      and p_recipient_age>=c.min_age and (c.max_age is null or p_recipient_age<=c.max_age)) <> 1 then
    raise exception 'age_category_ambiguous';
  end if;

  select p.price, p.branch_id, p.id
    into v_price, v_price_branch, v_price_variant
  from public.service_price_variants p
  where p.salon_id=v_qr.salon_id and p.service_id=p_service_id
    and p.age_category_id=v_category.id and p.active
    and p.effective_from<=current_date and (p.effective_to is null or p.effective_to>=current_date)
    and (p.branch_id is null or p.branch_id=v_qr.branch_id)
  order by (p.branch_id is not null) desc, p.effective_from desc, p.created_at desc
  limit 1;

  if found then
    v_price_source := case when v_price_branch is not null then 'branch_variant' else 'salon_variant' end;
  elsif v_category.category_key='adult' then
    v_price := v_service.price;
    v_price_branch := null;
    v_price_variant := null;
    v_price_source := 'adult_base';
  else
    raise exception 'child_service_price_not_configured';
  end if;

  insert into public.walk_in_queue_counters(branch_id,queue_date,last_number)
  values(v_qr.branch_id,(now() at time zone coalesce(v_qr.timezone,'Africa/Nairobi'))::date,1)
  on conflict(branch_id,queue_date) do update
    set last_number=public.walk_in_queue_counters.last_number+1
  returning last_number into v_number;

  insert into public.walk_in_queue_entries(
    salon_id,branch_id,queue_date,queue_number,customer_name,recipient_name,phone_e164,email,notification_channel,transactional_contact_consent,
    service_id,age_category_id,age_category_label_snapshot,recipient_age,price_snapshot,price_variant_id,price_source,access_token_hash,idempotency_key,request_fingerprint
  ) values(
    v_qr.salon_id,v_qr.branch_id,
    (now() at time zone coalesce(v_qr.timezone,'Africa/Nairobi'))::date,
    v_number,trim(p_customer_name),trim(p_recipient_name),p_phone_e164,nullif(trim(coalesce(p_email,'')),''),coalesce(p_notification_channel,'none'),coalesce(p_transactional_contact_consent,false),
    p_service_id,v_category.id,v_category.label,p_recipient_age,v_price,v_price_variant,v_price_source,
    p_access_token_hash,p_idempotency_key,p_request_fingerprint
  ) returning id into v_entry;

  insert into public.notifications(user_id,salon_id,title,body)
  select distinct m.user_id,v_qr.salon_id,'New QR walk-in', 'A new customer checked in at your assigned branch.'
  from public.salon_memberships m
  where m.salon_id=v_qr.salon_id and m.active
    and (
      m.role in ('owner','admin')
      or (m.role in ('manager','receptionist') and exists(
        select 1 from public.salon_branch_assignments a
        where a.salon_id=v_qr.salon_id and a.user_id=m.user_id
          and a.branch_id=v_qr.branch_id and a.active
      ))
    );

  select count(*)::integer into v_position
  from public.walk_in_queue_entries e
  where e.branch_id=v_qr.branch_id and e.queue_date=(now() at time zone coalesce(v_qr.timezone,'Africa/Nairobi'))::date
    and e.status in ('waiting','called') and e.checked_in_at <= now();

  return jsonb_build_object(
    'id',v_entry,'queue_number',v_number,'queue_label','W-'||lpad(v_number::text,3,'0'),
    'position',greatest(v_position,1),'price',v_price,'currency','KES',
    'category',v_category.category_key,'branch_id',v_qr.branch_id
  );
end;
$function$
;

CREATE OR REPLACE FUNCTION public.record_salon_balance_payment(p_actor uuid, p_salon uuid, p_appointment uuid, p_method text, p_reference text, p_idempotency_key text)
 RETURNS TABLE(payment_id uuid, amount integer, status text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  a public.appointments%rowtype;
  v_existing public.salon_payments%rowtype;
  v_paid integer;
  v_due integer;
begin
  if not public.has_salon_membership(p_actor,p_salon,array['owner','admin','manager','receptionist']) then
    raise exception 'forbidden';
  end if;
  if p_method is null or p_method not in ('cash','card','mpesa') then
    raise exception 'invalid_payment_method';
  end if;
  if public.has_salon_membership(p_actor,p_salon,array['receptionist']) and p_method <> 'card' then
    raise exception 'forbidden';
  end if;
  if length(coalesce(p_idempotency_key,''))<8 or length(p_idempotency_key)>100 then
    raise exception 'invalid_idempotency_key';
  end if;
  if p_method='mpesa' and length(coalesce(trim(p_reference),''))<5 then
    raise exception 'mpesa_receipt_required';
  end if;

  select * into a from public.appointments
  where id=p_appointment and salon_id=p_salon for update;
  if not found then raise exception 'not_found'; end if;

  if not public.has_salon_membership(p_actor,p_salon,array['owner','admin']) then
    perform 1
    from public.salon_branch_assignments ba
    where ba.salon_id=p_salon
      and ba.branch_id=a.branch_id
      and ba.user_id=p_actor
      and ba.active
    for share;
    if not found then raise exception 'branch_forbidden'; end if;
  end if;

  select * into v_existing from public.salon_payments
  where salon_id=p_salon and customer_id=a.customer_id
    and appointment_id=p_appointment and idempotency_key=p_idempotency_key;
  if found then
    if v_existing.phone_number is not null or v_existing.provider <> p_method then
      raise exception 'idempotency_key_conflict';
    end if;
    return query select v_existing.id,v_existing.amount,v_existing.status;
    return;
  end if;
  if a.payment_status<>'deposit_paid' then raise exception 'deposit_required'; end if;

  select coalesce(sum(sp.amount),0)::integer into v_paid
  from public.salon_payments sp
  where sp.salon_id=p_salon and sp.appointment_id=p_appointment and sp.status='succeeded';
  v_due:=greatest(0,a.price-v_paid);
  if v_due<1 then raise exception 'already_paid'; end if;

  insert into public.salon_payments as inserted(
    salon_id,branch_id,appointment_id,customer_id,provider,currency,amount,
    phone_number,status,idempotency_key,mpesa_receipt_number,completed_at
  ) values (
    p_salon,a.branch_id,a.id,a.customer_id,p_method,'KES',v_due,
    null,'succeeded',p_idempotency_key,
    case when p_method='mpesa' then trim(p_reference) else null end,now()
  ) returning inserted.id,inserted.amount,inserted.status
    into payment_id,amount,status;

  update public.appointments set payment_status='paid',updated_at=now()
  where id=a.id and salon_id=p_salon;
  insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id,meta)
  values(p_actor,p_salon,'payment.balance.received','appointment',a.id::text,
    jsonb_build_object('payment_id',payment_id,'amount',amount,'method',p_method,'reference',p_reference));
  return next;
end;
$function$
;
