-- Record exact policy versions accepted during guest booking.
-- The wrapper calls the existing booking RPC and records consent in one transaction.
begin;

alter table public.salon_policy_versions
  drop constraint if exists salon_policy_versions_policy_key_check;
alter table public.salon_policy_versions
  add constraint salon_policy_versions_policy_key_check
  check (policy_key in (
    'booking','deposits','cancellations_refunds','no_show','privacy_notice',
    'data_retention','customer_communications','marketing_consent','tips',
    'staff_hours_overtime','commissions','complaints','promotions_referrals',
    'cookie_notice','incident_response'
  ));

create table if not exists public.appointment_consent_records (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id),
  appointment_id uuid not null references public.appointments(id) on delete cascade,
  consent_type text not null check (consent_type in ('booking_terms','cancellation_terms','marketing')),
  policy_version_id uuid references public.salon_policy_versions(id) on delete restrict,
  accepted boolean not null,
  accepted_at timestamptz not null default now(),
  customer_id uuid references public.profiles(id) on delete set null,
  source text not null default 'guest_booking' check (source in ('guest_booking','customer_booking')),
  created_at timestamptz not null default now(),
  unique (appointment_id, consent_type),
  check (
    (consent_type in ('booking_terms','cancellation_terms') and accepted and policy_version_id is not null)
    or consent_type='marketing'
  ),
  check (consent_type <> 'marketing' or accepted = false or policy_version_id is not null)
);

create index if not exists appointment_consent_records_salon_time_idx
  on public.appointment_consent_records(salon_id, accepted_at desc);
create index if not exists appointment_consent_records_policy_idx
  on public.appointment_consent_records(policy_version_id);
alter table public.appointment_consent_records enable row level security;
revoke all on public.appointment_consent_records from anon, authenticated;
grant select, insert, update on public.appointment_consent_records to service_role;

create or replace function public.book_guest_appointment_with_policy_consent_for_salon(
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
  p_token_hash text,
  p_accepted_policy_ids uuid[],
  p_marketing_consent boolean default false,
  p_marketing_policy_id uuid default null
) returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
as $function$
declare
  v_booking_policy uuid;
  v_cancellation_policy uuid;
  v_marketing_policy uuid;
  v_appointment uuid;
begin
  select id into v_booking_policy from public.salon_policy_versions
   where salon_id=p_salon and policy_key='booking' and status='published' and effective_from<=now()
   order by version desc limit 1;
  select id into v_cancellation_policy from public.salon_policy_versions
   where salon_id=p_salon and policy_key='cancellations_refunds' and status='published' and effective_from<=now()
   order by version desc limit 1;

  if v_booking_policy is null or v_cancellation_policy is null then
    raise exception 'required_policy_unavailable';
  end if;
  if p_accepted_policy_ids is null
     or not (v_booking_policy = any(p_accepted_policy_ids))
     or not (v_cancellation_policy = any(p_accepted_policy_ids))
     or cardinality(p_accepted_policy_ids) <> 2 then
    raise exception 'policy_acceptance_invalid';
  end if;

  if coalesce(p_marketing_consent,false) then
    select id into v_marketing_policy from public.salon_policy_versions
     where id=p_marketing_policy_id and salon_id=p_salon
       and policy_key='marketing_consent' and status='published' and effective_from<=now()
     limit 1;
    if v_marketing_policy is null then raise exception 'marketing_policy_unavailable'; end if;
  end if;

  v_appointment := public.book_guest_appointment_for_salon_with_age(
    p_salon,p_branch,p_guest_name,p_guest_email,p_guest_phone,p_service,p_staff,
    p_start,p_notes,p_key,p_recipient_age,p_recipient_name,p_token_hash
  );

  insert into public.appointment_consent_records(
    salon_id,appointment_id,consent_type,policy_version_id,accepted,source
  ) values
    (p_salon,v_appointment,'booking_terms',v_booking_policy,true,'guest_booking'),
    (p_salon,v_appointment,'cancellation_terms',v_cancellation_policy,true,'guest_booking'),
    (p_salon,v_appointment,'marketing',v_marketing_policy,coalesce(p_marketing_consent,false),'guest_booking')
  on conflict (appointment_id,consent_type) do nothing;

  insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id,meta)
  values(null,p_salon,'booking.guest_consent','appointment',v_appointment::text,
    jsonb_build_object('booking_policy_version_id',v_booking_policy,
      'cancellation_policy_version_id',v_cancellation_policy,
      'marketing_consent',coalesce(p_marketing_consent,false),
      'marketing_policy_version_id',v_marketing_policy));
  return v_appointment;
end;
$function$;

revoke all on function public.book_guest_appointment_with_policy_consent_for_salon(
  uuid,uuid,text,text,text,uuid,uuid,timestamptz,text,text,integer,text,text,uuid[],boolean,uuid
) from public,anon,authenticated;
grant execute on function public.book_guest_appointment_with_policy_consent_for_salon(
  uuid,uuid,text,text,text,uuid,uuid,timestamptz,text,text,integer,text,text,uuid[],boolean,uuid
) to service_role;


create or replace function public.book_appointment_with_policy_consent_for_salon(
  p_salon uuid,
  p_branch uuid,
  p_customer uuid,
  p_service uuid,
  p_staff uuid,
  p_start timestamptz,
  p_notes text,
  p_key text,
  p_recipient_age integer,
  p_recipient_name text,
  p_accepted_policy_ids uuid[],
  p_marketing_consent boolean default false,
  p_marketing_policy_id uuid default null
) returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
as $function$
declare
  v_booking_policy uuid;
  v_cancellation_policy uuid;
  v_marketing_policy uuid;
  v_appointment uuid;
begin
  if not exists (
    select 1 from public.salon_customers
     where salon_id=p_salon and customer_id=p_customer and active
  ) then raise exception 'forbidden'; end if;

  select id into v_booking_policy from public.salon_policy_versions
   where salon_id=p_salon and policy_key='booking' and status='published' and effective_from<=now()
   order by version desc limit 1;
  select id into v_cancellation_policy from public.salon_policy_versions
   where salon_id=p_salon and policy_key='cancellations_refunds' and status='published' and effective_from<=now()
   order by version desc limit 1;

  if v_booking_policy is null or v_cancellation_policy is null then raise exception 'required_policy_unavailable'; end if;
  if p_accepted_policy_ids is null
     or not (v_booking_policy = any(p_accepted_policy_ids))
     or not (v_cancellation_policy = any(p_accepted_policy_ids))
     or cardinality(p_accepted_policy_ids) <> 2 then raise exception 'policy_acceptance_invalid'; end if;

  if coalesce(p_marketing_consent,false) then
    select id into v_marketing_policy from public.salon_policy_versions
     where id=p_marketing_policy_id and salon_id=p_salon and policy_key='marketing_consent'
       and status='published' and effective_from<=now() limit 1;
    if v_marketing_policy is null then raise exception 'marketing_policy_unavailable'; end if;
  end if;

  v_appointment := public.book_appointment_for_salon_with_age(
    p_salon,p_branch,p_customer,p_service,p_staff,p_start,p_notes,p_key,p_recipient_age,p_recipient_name
  );

  insert into public.appointment_consent_records(
    salon_id,appointment_id,consent_type,policy_version_id,accepted,customer_id,source
  ) values
    (p_salon,v_appointment,'booking_terms',v_booking_policy,true,p_customer,'customer_booking'),
    (p_salon,v_appointment,'cancellation_terms',v_cancellation_policy,true,p_customer,'customer_booking'),
    (p_salon,v_appointment,'marketing',v_marketing_policy,coalesce(p_marketing_consent,false),p_customer,'customer_booking')
  on conflict (appointment_id,consent_type) do nothing;

  insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id,meta)
  values(p_customer,p_salon,'booking.customer_consent','appointment',v_appointment::text,
    jsonb_build_object('booking_policy_version_id',v_booking_policy,
      'cancellation_policy_version_id',v_cancellation_policy,
      'marketing_consent',coalesce(p_marketing_consent,false),
      'marketing_policy_version_id',v_marketing_policy));
  return v_appointment;
end;
$function$;

revoke all on function public.book_appointment_with_policy_consent_for_salon(
  uuid,uuid,uuid,uuid,uuid,timestamptz,text,text,integer,text,uuid[],boolean,uuid
) from public,anon,authenticated;
grant execute on function public.book_appointment_with_policy_consent_for_salon(
  uuid,uuid,uuid,uuid,uuid,timestamptz,text,text,integer,text,uuid[],boolean,uuid
) to service_role;

create or replace function public.attach_appointment_consent_customer()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $function$
begin
  if old.customer_id is null and new.customer_id is not null then
    update public.appointment_consent_records set customer_id=new.customer_id
     where appointment_id=new.id and salon_id=new.salon_id and customer_id is null;
  end if;
  return new;
end;
$function$;

drop trigger if exists appointments_attach_consent_customer on public.appointments;
create trigger appointments_attach_consent_customer after update of customer_id on public.appointments
  for each row when (old.customer_id is null and new.customer_id is not null)
  execute function public.attach_appointment_consent_customer();
revoke all on function public.attach_appointment_consent_customer() from public,anon,authenticated;

commit;
