-- Guest booking foundation: allow an appointment to exist before a customer account
-- is created, and persist only a one-way hash of its single-use claim token.
-- This migration is intentionally additive and is not applied to any database here.

begin;

alter table public.appointments
  alter column customer_id drop not null,
  add column guest_name text,
  add column guest_email text,
  add column guest_phone text,
  add column guest_idempotency_key text;

alter table public.appointments
  add constraint appointments_guest_identity_check
  check (
    (
      customer_id is not null
      and guest_name is null
      and guest_email is null
      and guest_phone is null
      and guest_idempotency_key is null
    )
    or
    (
      customer_id is null
      and length(btrim(coalesce(guest_name, ''))) between 2 and 80
      and length(btrim(coalesce(guest_email, ''))) between 5 and 254
      and position('@' in btrim(guest_email)) > 1
      and (
        guest_phone is null
        or length(btrim(guest_phone)) between 7 and 32
      )
      and guest_idempotency_key is not null
      and length(btrim(guest_idempotency_key)) between 16 and 128
    )
  );

create unique index appointments_guest_idempotency_key_uidx
  on public.appointments (salon_id, guest_idempotency_key)
  where customer_id is null and guest_idempotency_key is not null;

create index appointments_guest_email_lookup_idx
  on public.appointments (salon_id, lower(guest_email))
  where customer_id is null and guest_email is not null;

create unique index appointments_id_salon_uidx
  on public.appointments (id, salon_id);

create table public.guest_booking_claims (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  appointment_id uuid not null unique,
  token_hash bytea not null,
  expires_at timestamptz not null,
  claimed_at timestamptz,
  claimed_by uuid references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),

  constraint guest_booking_claims_appointment_salon_fk
    foreign key (appointment_id, salon_id)
    references public.appointments(id, salon_id) on delete cascade,
  constraint guest_booking_claims_token_hash_length_check
    check (octet_length(token_hash) = 32),
  constraint guest_booking_claims_expiry_check
    check (expires_at > created_at),
  constraint guest_booking_claims_claim_pair_check
    check (
      (claimed_at is null and claimed_by is null)
      or (claimed_at is not null and claimed_by is not null)
    )
);

create unique index guest_booking_claims_token_hash_uidx
  on public.guest_booking_claims (token_hash);

create index guest_booking_claims_expiry_idx
  on public.guest_booking_claims (expires_at)
  where claimed_at is null;

alter table public.guest_booking_claims enable row level security;

-- Claim tokens and their hashes are never readable or writable through the
-- client Data API. Server-side code uses the service role and a transactional
-- claim routine added with the corresponding API implementation.
revoke all on table public.guest_booking_claims from public, anon, authenticated;
grant all on table public.guest_booking_claims to service_role;




-- Complete the guest lifecycle. The reservation holds the staff slot for 48
-- hours while the person verifies and claims it; the configured deposit timer
-- begins only after the claim has been completed.

create or replace function public.expire_guest_booking_holds(
  p_salon uuid,
  p_branch uuid default null
) returns integer
language plpgsql
security definer
set search_path = pg_catalog, public
as $function$
declare
  v_count integer;
begin
  update public.appointments a
     set status='cancelled', updated_at=now()
   where a.salon_id=p_salon
     and (p_branch is null or a.branch_id=p_branch)
     and a.customer_id is null
     and a.status='pending'
     and a.payment_status='unpaid'
     and a.payment_hold_expires_at is not null
     and a.payment_hold_expires_at<=now()
     and not exists (
       select 1 from public.salon_payments p
        where p.salon_id=a.salon_id
          and p.appointment_id=a.id
          and p.status in ('initiating','pending')
     );
  get diagnostics v_count = row_count;
  return v_count;
end;
$function$;

create or replace function public.book_guest_appointment_for_salon_with_age(
  p_salon uuid,
  p_branch uuid,
  p_guest_name text,
  p_guest_email text,
  p_guest_phone text,
  p_service uuid,
  p_staff uuid,
  p_start timestamptz,
  p_notes text,
  p_key text,
  p_recipient_age integer,
  p_recipient_name text,
  p_token_hash text
) returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
as $function$
declare
  v_service public.salon_services%rowtype;
  v_category record;
  v_variant_id uuid;
  v_variant_branch uuid;
  v_price integer;
  v_source text;
  v_appointment uuid;
  v_existing public.appointments%rowtype;
  v_claim public.guest_booking_claims%rowtype;
  v_hold_minutes integer;
  v_deposit_percent integer;
  v_hold_expires_at timestamptz;
begin
  if p_salon is null or p_branch is null or p_service is null or p_staff is null
     or p_start is null or p_recipient_age is null or p_recipient_age not between 0 and 120
     or length(btrim(coalesce(p_guest_name,''))) not between 2 and 80
     or length(btrim(coalesce(p_recipient_name,''))) not between 2 and 80
     or length(btrim(coalesce(p_guest_email,''))) not between 5 and 254
     or btrim(p_guest_email) !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
     or (p_guest_phone is not null and length(btrim(p_guest_phone)) not between 7 and 32)
     or p_key is null or length(btrim(p_key)) not between 16 and 128
     or p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$'
     or p_start <= now() then
    raise exception 'invalid_guest_booking_details';
  end if;

  if not exists(select 1 from public.salons where id=p_salon and active) then
    raise exception 'salon_unavailable';
  end if;
  if not exists(select 1 from public.salon_branches where id=p_branch and salon_id=p_salon and active) then
    raise exception 'branch_unavailable';
  end if;

  -- A key is salon-scoped. Serialize duplicate requests to prevent a double
  -- appointment; an identical retry rotates the claim token and returns the
  -- previously created appointment.
  perform pg_advisory_xact_lock(hashtextextended(p_salon::text||':'||p_key,1));
  select * into v_existing
    from public.appointments
   where salon_id=p_salon and customer_id is null and guest_idempotency_key=p_key
   for update;

  if found then
    if v_existing.guest_name is distinct from btrim(p_guest_name)
       or lower(v_existing.guest_email) is distinct from lower(btrim(p_guest_email))
       or coalesce(v_existing.guest_phone,'') is distinct from coalesce(nullif(btrim(p_guest_phone),''),'')
       or v_existing.branch_id is distinct from p_branch
       or v_existing.service_id is distinct from p_service
       or v_existing.staff_id is distinct from p_staff
       or v_existing.starts_at is distinct from p_start
       or v_existing.recipient_age is distinct from p_recipient_age
       or v_existing.recipient_name is distinct from btrim(p_recipient_name) then
      raise exception 'idempotency_key_conflict';
    end if;
    if v_existing.status <> 'pending'
       or (v_existing.payment_hold_expires_at is not null and v_existing.payment_hold_expires_at<=now()) then
      raise exception 'guest_booking_expired';
    end if;

    select * into v_claim from public.guest_booking_claims
     where appointment_id=v_existing.id for update;
    if found and v_claim.claimed_at is not null then
      raise exception 'guest_booking_already_claimed';
    end if;
    if found then
      update public.guest_booking_claims
         set token_hash=decode(p_token_hash,'hex'),
             expires_at=now()+interval '48 hours'
       where id=v_claim.id;
    else
      insert into public.guest_booking_claims(salon_id,appointment_id,token_hash,expires_at)
      values(p_salon,v_existing.id,decode(p_token_hash,'hex'),now()+interval '48 hours');
    end if;
    return v_existing.id;
  end if;

  -- Same lock namespace as the appointment_slot_holds trigger.
  perform pg_advisory_xact_lock(hashtextextended(p_staff::text,0));
  perform public.expire_guest_booking_holds(p_salon,p_branch);

  select * into v_service
    from public.salon_services
   where id=p_service and salon_id=p_salon and active and deleted_at is null
     and (branch_id is null or branch_id=p_branch);
  if not found then raise exception 'service_unavailable'; end if;

  if not exists(
    select 1
      from public.staff_profiles sp
      join public.salon_memberships sm
        on sm.salon_id=sp.salon_id and sm.user_id=sp.user_id
      join public.staff_services ss
        on ss.salon_id=sp.salon_id and ss.staff_id=sp.user_id
     where sp.salon_id=p_salon
       and sp.branch_id=p_branch
       and sp.user_id=p_staff
       and sp.active and sm.active and sm.role='staff'
       and ss.service_id=p_service
  ) then
    raise exception 'stylist_unavailable';
  end if;

  if not exists(
    select 1 from public.get_slots_for_salon(
      p_salon,p_branch,p_service,p_staff,
      (p_start at time zone 'Africa/Nairobi')::date
    ) s where s.slot=p_start
  ) then
    raise exception 'slot_unavailable';
  end if;

  select c.id,c.category_key,c.label
    into v_category
    from public.salon_age_categories c
   where c.salon_id=p_salon and c.active
     and p_recipient_age>=c.min_age
     and (c.max_age is null or p_recipient_age<=c.max_age)
   order by c.min_age desc
   limit 2;
  if not found then raise exception 'age_category_not_configured'; end if;
  if (
    select count(*) from public.salon_age_categories c
     where c.salon_id=p_salon and c.active
       and p_recipient_age>=c.min_age
       and (c.max_age is null or p_recipient_age<=c.max_age)
  ) <> 1 then
    raise exception 'age_category_ambiguous';
  end if;

  select p.id,p.price,p.branch_id
    into v_variant_id,v_price,v_variant_branch
    from public.service_price_variants p
   where p.salon_id=p_salon and p.service_id=p_service
     and p.age_category_id=v_category.id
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

  v_hold_minutes:=greatest(1,least(60,public.setting_int_for_salon(p_salon,'payment_hold_minutes',10)));
  v_deposit_percent:=greatest(1,least(100,public.setting_int_for_salon(p_salon,'deposit_percent',30)));
  -- The normal payment countdown starts after the guest has claimed the booking.
  v_hold_expires_at:=now()+interval '48 hours';

  begin
    insert into public.appointments(
      customer_id,guest_name,guest_email,guest_phone,guest_idempotency_key,
      staff_id,service_id,starts_at,ends_at,status,payment_status,price,gross_price,
      notes,salon_id,branch_id,payment_hold_expires_at,service_duration_min_snapshot,
      recipient_name,recipient_age,age_category_id,age_category_label_snapshot,
      price_variant_id,price_source
    ) values(
      null,btrim(p_guest_name),lower(btrim(p_guest_email)),
      nullif(btrim(coalesce(p_guest_phone,'')),''),p_key,
      p_staff,p_service,p_start,p_start+make_interval(mins=>v_service.duration_min),
      'pending','unpaid',v_price,v_price,left(p_notes,500),p_salon,p_branch,
      v_hold_expires_at,v_service.duration_min,btrim(p_recipient_name),p_recipient_age,
      v_category.id,v_category.label,v_variant_id,v_source
    )
    on conflict(salon_id,guest_idempotency_key)
      where customer_id is null and guest_idempotency_key is not null
    do nothing returning id into v_appointment;
  exception when exclusion_violation then
    raise exception 'slot_unavailable';
  end;

  if v_appointment is null then
    raise exception 'slot_unavailable';
  end if;

  insert into public.guest_booking_claims(salon_id,appointment_id,token_hash,expires_at)
  values(p_salon,v_appointment,decode(p_token_hash,'hex'),now()+interval '48 hours');

  insert into public.notifications(user_id,salon_id,title,body)
  values(p_staff,p_salon,'New appointment',
    v_service.name||' on '||to_char(p_start at time zone 'Africa/Nairobi','DD Mon YYYY HH24:MI')
    ||'. Guest booking: '||btrim(p_guest_name)||' ('||lower(btrim(p_guest_email))||').');

  insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id,meta)
  values(null,p_salon,'booking.guest_create','appointment',v_appointment::text,
    jsonb_build_object('branch_id',p_branch,'deposit_percent',v_deposit_percent,
      'payment_hold_minutes',v_hold_minutes,'guest_verification_hold_hours',48,
      'payment_hold_expires_at',v_hold_expires_at,
      'recipient_age',p_recipient_age,'age_category_id',v_category.id,
      'price_variant_id',v_variant_id,'price',v_price,'price_source',v_source));
  return v_appointment;
end;
$function$;

create or replace function public.claim_guest_booking_for_customer(
  p_token_hash text,
  p_customer uuid
) returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
as $function$
declare
  v_claim public.guest_booking_claims%rowtype;
  v_appointment public.appointments%rowtype;
  v_profile public.profiles%rowtype;
  v_hold_minutes integer;
begin
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' or p_customer is null then
    raise exception 'guest_claim_invalid';
  end if;

  select c.* into v_claim
    from public.guest_booking_claims c
   where c.token_hash=decode(p_token_hash,'hex')
   for update;
  if not found then raise exception 'guest_claim_invalid'; end if;

  select * into v_appointment
    from public.appointments
   where id=v_claim.appointment_id and salon_id=v_claim.salon_id
   for update;
  if not found then raise exception 'guest_claim_invalid'; end if;

  if v_claim.claimed_at is not null then
    if v_claim.claimed_by=p_customer and v_appointment.customer_id=p_customer then
      return v_appointment.id;
    end if;
    raise exception 'guest_claim_already_used';
  end if;

  if v_claim.expires_at<=now()
     or v_appointment.status<>'pending'
     or v_appointment.payment_hold_expires_at is null
     or v_appointment.payment_hold_expires_at<=now() then
    raise exception 'guest_claim_expired';
  end if;
  if v_appointment.customer_id is not null then
    raise exception 'guest_claim_already_used';
  end if;

  select * into v_profile
    from public.profiles
   where id=p_customer and role='customer'
     and suspended_at is null and deleted_at is null;
  if not found then raise exception 'customer_account_required'; end if;
  if lower(coalesce(v_profile.email,''))<>lower(coalesce(v_appointment.guest_email,'')) then
    raise exception 'guest_claim_email_mismatch';
  end if;
  if not exists (
    select 1 from auth.users u
     where u.id=p_customer
       and u.email_confirmed_at is not null
       and lower(coalesce(u.email,''))=lower(coalesce(v_appointment.guest_email,''))
  ) then
    raise exception 'guest_claim_email_unverified';
  end if;

  -- Add the salon/customer relationship in the same transaction. Do not
  -- silently reactivate a relationship previously disabled by salon staff.
  if exists(
    select 1 from public.salon_customers c
     where c.salon_id=v_appointment.salon_id
       and c.customer_id=p_customer and not c.active
  ) then
    raise exception 'customer_salon_link_inactive';
  end if;
  insert into public.salon_customers(salon_id,customer_id,active)
  values(v_appointment.salon_id,p_customer,true)
  on conflict(salon_id,customer_id) do nothing;

  v_hold_minutes:=greatest(1,least(60,
    public.setting_int_for_salon(v_appointment.salon_id,'payment_hold_minutes',10)
  ));

  update public.appointments
     set customer_id=p_customer,
         guest_name=null,
         guest_email=null,
         guest_phone=null,
         idempotency_key=guest_idempotency_key,
         guest_idempotency_key=null,
         payment_hold_expires_at=now()+make_interval(mins=>v_hold_minutes),
         updated_at=now()
   where id=v_appointment.id and customer_id is null;
  if not found then raise exception 'guest_claim_already_used'; end if;

  update public.guest_booking_claims
     set claimed_at=now(),claimed_by=p_customer
   where id=v_claim.id and claimed_at is null;
  if not found then raise exception 'guest_claim_already_used'; end if;

  insert into public.notifications(user_id,salon_id,title,body)
  values(p_customer,v_appointment.salon_id,'Guest booking linked',
    'Your guest booking has been added to your Lilland customer account. The deposit payment window has now started.');

  insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id,meta)
  values(p_customer,v_appointment.salon_id,'booking.guest_claim','appointment',v_appointment.id::text,
    jsonb_build_object('branch_id',v_appointment.branch_id,'payment_hold_minutes',v_hold_minutes));
  return v_appointment.id;
end;
$function$;

revoke all on function public.expire_guest_booking_holds(uuid,uuid) from public,anon,authenticated;
grant execute on function public.expire_guest_booking_holds(uuid,uuid) to service_role;
revoke all on function public.book_guest_appointment_for_salon_with_age(uuid,uuid,text,text,text,uuid,uuid,timestamptz,text,text,integer,text,text) from public,anon,authenticated;
grant execute on function public.book_guest_appointment_for_salon_with_age(uuid,uuid,text,text,text,uuid,uuid,timestamptz,text,text,integer,text,text) to service_role;
revoke all on function public.claim_guest_booking_for_customer(text,uuid) from public,anon,authenticated;
grant execute on function public.claim_guest_booking_for_customer(text,uuid) to service_role;

-- The existing expiry routine sends customer notifications. Exclude guest
-- appointments so it can never attempt to notify a NULL customer; guest holds
-- are expired by expire_guest_booking_holds above.
do $exclude_guest_from_customer_expiry$
declare
  v_definition text;
  v_marker text := $marker$and a.status='pending' and a.payment_status='unpaid'$marker$;
begin
  v_definition:=pg_get_functiondef('public.expire_unpaid_appointment_holds(uuid,uuid,uuid)'::regprocedure);
  if position('and a.customer_id is not null' in v_definition)=0 then
    if position(v_marker in v_definition)=0 then
      raise exception 'guest_expiry_patch_anchor_not_found';
    end if;
    v_definition:=replace(v_definition,v_marker,v_marker||' and a.customer_id is not null');
    execute v_definition;
  end if;
end;
$exclude_guest_from_customer_expiry$;

-- A guest appointment must not accrue customer loyalty until it has been
-- claimed. A WHEN clause is clearer and safer than modifying the trigger body.
drop trigger if exists appointments_loyalty_rewards on public.appointments;
create trigger appointments_loyalty_rewards
  after update of status on public.appointments
  for each row
  when (new.customer_id is not null)
  execute function public.award_customer_loyalty_and_referral();

commit;
