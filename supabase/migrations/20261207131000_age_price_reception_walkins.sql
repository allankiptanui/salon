-- Apply the same server-derived age pricing to receptionist-created walk-in appointments.
begin;
create or replace function public.book_walk_in_appointment_for_salon_with_age(
  p_actor uuid,
  p_salon uuid,
  p_branch uuid,
  p_customer uuid,
  p_service uuid,
  p_staff uuid,
  p_start timestamptz,
  p_notes text,
  p_key text,
  p_recipient_age integer,
  p_recipient_name text
) returns uuid
language plpgsql
security definer
set search_path=public
as $function$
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
begin
  if p_recipient_age not between 0 and 120
     or length(trim(coalesce(p_recipient_name,''))) not between 2 and 80 then
    raise exception 'invalid_recipient_details';
  end if;

  if p_key is not null then
    select id,recipient_age,recipient_name,service_id,staff_id,starts_at
      into v_appointment,v_existing_age,v_existing_name,v_existing_service,v_existing_staff,v_existing_start
    from public.appointments
    where salon_id=p_salon and customer_id=p_customer and idempotency_key=p_key;
    if found then
      if v_existing_age is distinct from p_recipient_age
         or v_existing_name is distinct from trim(p_recipient_name)
         or v_existing_service is distinct from p_service
         or v_existing_staff is distinct from p_staff
         or v_existing_start is distinct from p_start then
        raise exception 'idempotency_key_conflict';
      end if;
      return v_appointment;
    end if;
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
$function$;
revoke all on function public.book_walk_in_appointment_for_salon_with_age(uuid,uuid,uuid,uuid,uuid,uuid,timestamptz,text,text,integer,text) from public,anon,authenticated;
grant execute on function public.book_walk_in_appointment_for_salon_with_age(uuid,uuid,uuid,uuid,uuid,uuid,timestamptz,text,text,integer,text) to service_role;
commit;
