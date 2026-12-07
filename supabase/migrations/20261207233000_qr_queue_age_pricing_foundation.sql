-- Additive foundation for branch QR check-in, private queue status, age categories and service price variants.
-- All tables remain server-mediated; no browser table grants are introduced.

begin;

create table if not exists public.branch_checkin_qr (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  branch_id uuid not null references public.salon_branches(id) on delete cascade,
  token_hash text not null unique check (length(token_hash) = 64),
  active boolean not null default true,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  revoked_at timestamptz,
  constraint branch_checkin_qr_branch_salon_fk
    foreign key (salon_id, branch_id) references public.salon_branches(salon_id, id)
);
create unique index if not exists branch_checkin_qr_one_active_per_branch
  on public.branch_checkin_qr(salon_id, branch_id) where active and revoked_at is null;
create index if not exists branch_checkin_qr_active_branch_idx
  on public.branch_checkin_qr(salon_id, branch_id) where active;

create table if not exists public.salon_age_categories (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  category_key text not null check (category_key ~ '^[a-z][a-z0-9_]{1,30}$'),
  label text not null check (length(trim(label)) between 1 and 50),
  min_age integer not null check (min_age between 0 and 120),
  max_age integer check (max_age between min_age and 120),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (salon_id, category_key),
  unique (salon_id, id)
);
create index if not exists salon_age_categories_active_idx
  on public.salon_age_categories(salon_id, min_age) where active;

create table if not exists public.service_price_variants (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  branch_id uuid,
  service_id uuid not null,
  age_category_id uuid not null,
  price integer not null check (price >= 0),
  currency text not null default 'KES' check (currency = 'KES'),
  active boolean not null default true,
  effective_from date not null default current_date,
  effective_to date check (effective_to is null or effective_to >= effective_from),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint service_price_variants_service_fk
    foreign key (salon_id, service_id) references public.salon_services(salon_id, id),
  constraint service_price_variants_branch_fk
    foreign key (salon_id, branch_id) references public.salon_branches(salon_id, id),
  constraint service_price_variants_category_fk
    foreign key (salon_id, age_category_id) references public.salon_age_categories(salon_id, id)
);
create index if not exists service_price_variants_lookup_idx
  on public.service_price_variants(salon_id, service_id, age_category_id, effective_from desc)
  where active;
create unique index if not exists service_price_variants_global_unique
  on public.service_price_variants(salon_id, service_id, age_category_id, effective_from)
  where active and branch_id is null;
create unique index if not exists service_price_variants_branch_unique
  on public.service_price_variants(salon_id, branch_id, service_id, age_category_id, effective_from)
  where active and branch_id is not null;


alter table public.appointments
  add column if not exists recipient_name text,
  add column if not exists recipient_age integer,
  add column if not exists age_category_id uuid,
  add column if not exists price_variant_id uuid,
  add column if not exists price_source text;
alter table public.appointments add constraint appointments_age_category_fk
  foreign key (salon_id, age_category_id) references public.salon_age_categories(salon_id, id);
alter table public.appointments add constraint appointments_price_variant_fk
  foreign key (price_variant_id) references public.service_price_variants(id);
alter table public.appointments add constraint appointments_recipient_age_check
  check (recipient_age is null or recipient_age between 0 and 120);
alter table public.appointments add constraint appointments_price_source_check
  check (price_source is null or price_source in ('branch_variant','salon_variant','adult_base'));

create table if not exists public.customer_family_members (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  guardian_user_id uuid not null references public.profiles(id) on delete cascade,
  display_name text not null check (length(trim(display_name)) between 2 and 80),
  date_of_birth date,
  relationship text not null default 'child' check (relationship in ('child','dependent','other')),
  guardian_consent_at timestamptz not null,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (salon_id, guardian_user_id, id)
);
create index if not exists customer_family_members_guardian_idx
  on public.customer_family_members(salon_id, guardian_user_id) where active;

create table if not exists public.walk_in_queue_counters (
  branch_id uuid not null references public.salon_branches(id) on delete cascade,
  queue_date date not null,
  last_number integer not null default 0 check (last_number >= 0),
  primary key (branch_id, queue_date)
);

create table if not exists public.walk_in_queue_entries (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  branch_id uuid not null references public.salon_branches(id) on delete cascade,
  queue_date date not null,
  queue_number integer not null check (queue_number > 0),
  customer_id uuid references public.profiles(id) on delete set null,
  customer_name text not null check (length(trim(customer_name)) between 2 and 80),
  phone_e164 text not null check (phone_e164 ~ '^\+[1-9][0-9]{7,14}),
  email text,
  service_id uuid not null,
  age_category_id uuid not null,
  recipient_age integer not null check (recipient_age between 0 and 120),
  price_snapshot integer not null check (price_snapshot >= 0),
  price_variant_id uuid references public.service_price_variants(id),
  currency text not null default 'KES' check (currency = 'KES'),
  price_source text not null check (price_source in ('branch_variant','salon_variant','adult_base')),
  access_token_hash text not null unique check (length(access_token_hash) = 64),
  idempotency_key text not null check (length(idempotency_key) between 8 and 100),
  request_fingerprint text not null check (length(request_fingerprint) = 64),
  access_expires_at timestamptz not null default (now() + interval '24 hours'),
  status text not null default 'waiting'
    check (status in ('waiting','called','offered','converted','in_service','completed','left','cancelled','expired')),
  checked_in_at timestamptz not null default now(),
  called_at timestamptz,
  converted_at timestamptz,
  completed_at timestamptz,
  appointment_id uuid references public.appointments(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint walk_in_queue_branch_salon_fk
    foreign key (salon_id, branch_id) references public.salon_branches(salon_id, id),
  constraint walk_in_queue_service_fk
    foreign key (salon_id, service_id) references public.salon_services(salon_id, id),
  constraint walk_in_queue_age_category_fk
    foreign key (salon_id, age_category_id) references public.salon_age_categories(salon_id, id),
  unique (branch_id, queue_date, queue_number),
  unique (branch_id, idempotency_key)
);
create index if not exists walk_in_queue_branch_active_idx
  on public.walk_in_queue_entries(salon_id, branch_id, queue_date, status, checked_in_at)
  where status in ('waiting','called','offered');
create index if not exists walk_in_queue_customer_idx
  on public.walk_in_queue_entries(salon_id, customer_id, created_at desc)
  where customer_id is not null;

create table if not exists public.appointment_slot_holds (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  branch_id uuid not null references public.salon_branches(id) on delete cascade,
  queue_entry_id uuid not null references public.walk_in_queue_entries(id) on delete cascade,
  staff_id uuid not null references public.profiles(id),
  service_id uuid not null references public.salon_services(id),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  status text not null default 'held' check (status in ('held','claimed','expired','released')),
  expires_at timestamptz not null,
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at > starts_at),
  constraint appointment_slot_holds_branch_fk
    foreign key (salon_id, branch_id) references public.salon_branches(salon_id, id)
);
create index if not exists appointment_slot_holds_active_idx
  on public.appointment_slot_holds(salon_id, branch_id, staff_id, starts_at, ends_at)
  where status = 'held';

create table if not exists public.walk_in_booking_invites (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  queue_entry_id uuid not null references public.walk_in_queue_entries(id) on delete cascade,
  slot_hold_id uuid not null references public.appointment_slot_holds(id) on delete cascade,
  token_hash text not null unique check (length(token_hash) = 64),
  expires_at timestamptz not null,
  claimed_by uuid references public.profiles(id) on delete set null,
  claimed_at timestamptz,
  consumed_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists walk_in_booking_invites_queue_idx
  on public.walk_in_booking_invites(salon_id, queue_entry_id, expires_at desc);

alter table public.branch_checkin_qr enable row level security;
alter table public.salon_age_categories enable row level security;
alter table public.service_price_variants enable row level security;
alter table public.customer_family_members enable row level security;
alter table public.walk_in_queue_counters enable row level security;
alter table public.walk_in_queue_entries enable row level security;
alter table public.appointment_slot_holds enable row level security;
alter table public.walk_in_booking_invites enable row level security;

revoke all on public.branch_checkin_qr, public.salon_age_categories, public.service_price_variants,
  public.customer_family_members, public.walk_in_queue_counters, public.walk_in_queue_entries,
  public.appointment_slot_holds, public.walk_in_booking_invites from public, anon, authenticated;
grant all on public.branch_checkin_qr, public.salon_age_categories, public.service_price_variants,
  public.customer_family_members, public.walk_in_queue_counters, public.walk_in_queue_entries,
  public.appointment_slot_holds, public.walk_in_booking_invites to service_role;

-- This RPC is called only by the server using the service-role client. It performs
-- branch/QR/service/age/price validation and allocates the queue number atomically.
create or replace function public.create_public_walkin_checkin(
  p_qr_token_hash text,
  p_customer_name text,
  p_phone_e164 text,
  p_email text,
  p_service_id uuid,
  p_recipient_age integer,
  p_access_token_hash text,
  p_idempotency_key text,
  p_request_fingerprint text
) returns jsonb
language plpgsql
security definer
set search_path = public
as $function$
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
     or left(coalesce(p_phone_e164,''),1)<>'+'
     or substring(coalesce(p_phone_e164,'') from 2) !~ '^[1-9][0-9]{7,14}     or p_recipient_age not between 0 and 120 then
    raise exception 'invalid_checkin_details';
  end if;

  select q.salon_id, q.branch_id, b.timezone
    into v_qr
  from public.branch_checkin_qr q
  join public.salon_branches b on b.id=q.branch_id and b.salon_id=q.salon_id
  where q.token_hash=p_qr_token_hash and q.active and q.revoked_at is null and b.active
  limit 1;
  if not found then raise exception 'invalid_or_revoked_qr'; end if;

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
    salon_id,branch_id,queue_date,queue_number,customer_name,phone_e164,email,
    service_id,age_category_id,recipient_age,price_snapshot,price_variant_id,price_source,access_token_hash,idempotency_key,request_fingerprint
  ) values(
    v_qr.salon_id,v_qr.branch_id,
    (now() at time zone coalesce(v_qr.timezone,'Africa/Nairobi'))::date,
    v_number,trim(p_customer_name),p_phone_e164,nullif(trim(coalesce(p_email,'')),''),
    p_service_id,v_category.id,p_recipient_age,v_price,v_price_variant,v_price_source,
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
$function$;

revoke all on function public.create_public_walkin_checkin(text,text,text,text,uuid,integer,text,text,text) from public, anon, authenticated;
grant execute on function public.create_public_walkin_checkin(text,text,text,text,uuid,integer,text,text,text) to service_role;


-- Reception offer: serialize holds per stylist/start time, validate eligibility and
-- create a single-use invitation without creating an appointment prematurely.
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

  perform pg_advisory_xact_lock(hashtextextended(p_staff::text||':'||p_start::text,0));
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

-- Customer claims the guest check-in after authenticating, then the existing
-- authoritative booking RPC creates a normal pending appointment/deposit hold.


create or replace function public.expire_walkin_appointment_offers(p_salon uuid, p_branch uuid default null)
returns integer
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_count integer;
begin
  update public.appointment_slot_holds h
  set status='expired',updated_at=now()
  where h.salon_id=p_salon and (p_branch is null or h.branch_id=p_branch)
    and h.status='held' and h.expires_at<=now();

  update public.walk_in_booking_invites i
  set expires_at=least(i.expires_at,now())
  where i.salon_id=p_salon and i.consumed_at is null and i.expires_at>now()
    and exists(select 1 from public.appointment_slot_holds h
      where h.id=i.slot_hold_id and h.status='expired');

  update public.walk_in_queue_entries e
  set status='waiting',updated_at=now()
  where e.salon_id=p_salon and (p_branch is null or e.branch_id=p_branch)
    and e.status='offered'
    and not exists(select 1 from public.appointment_slot_holds h
      where h.queue_entry_id=e.id and h.status='held' and h.expires_at>now());
  get diagnostics v_count = row_count;
  return v_count;
end;
$function$;
revoke all on function public.expire_walkin_appointment_offers(uuid,uuid) from public,anon,authenticated;
grant execute on function public.expire_walkin_appointment_offers(uuid,uuid) to service_role;

-- Ordinary booking creation must respect active walk-in slot holds. The
-- conversion RPC marks its own hold claimed inside the same transaction first.
create or replace function public.prevent_booking_during_walkin_hold()
returns trigger
language plpgsql
security definer
set search_path = public
as $function$
begin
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
drop trigger if exists prevent_booking_during_walkin_hold on public.appointments;
create trigger prevent_booking_during_walkin_hold
before insert on public.appointments
for each row execute function public.prevent_booking_during_walkin_hold();

create or replace function public.book_walkin_appointment_from_queue(
  p_customer uuid,
  p_salon uuid,
  p_queue_entry uuid,
  p_staff uuid,
  p_start timestamptz
) returns uuid
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_entry public.walk_in_queue_entries%rowtype;
  v_hold public.appointment_slot_holds%rowtype;
  v_service public.salon_services%rowtype;
  v_appointment uuid;
  v_hold_minutes integer;
  v_deposit_percent integer;
  v_expiry timestamptz;
begin
  select * into v_entry from public.walk_in_queue_entries
  where id=p_queue_entry and salon_id=p_salon for update;
  if not found then raise exception 'queue_entry_not_found'; end if;
  if v_entry.appointment_id is not null then
    if v_entry.customer_id=p_customer then return v_entry.appointment_id; end if;
    raise exception 'queue_entry_already_converted';
  end if;
  if v_entry.status<>'offered' then raise exception 'invalid_queue_transition'; end if;

  select * into v_hold from public.appointment_slot_holds h
  where h.queue_entry_id=v_entry.id and h.salon_id=p_salon and h.staff_id=p_staff
    and h.starts_at=p_start and h.status='held' and h.expires_at>now()
  order by h.created_at desc limit 1 for update;
  if not found then raise exception 'slot_hold_expired'; end if;

  select * into v_service from public.salon_services
  where id=v_entry.service_id and salon_id=p_salon and active and deleted_at is null;
  if not found then raise exception 'service_unavailable'; end if;
  if not exists(select 1 from public.get_slots_for_salon(
    p_salon,v_entry.branch_id,v_entry.service_id,p_staff,(p_start at time zone 'Africa/Nairobi')::date
  ) s where s.slot=p_start) then raise exception 'slot_unavailable'; end if;

  v_hold_minutes:=greatest(1,least(60,public.setting_int_for_salon(p_salon,'payment_hold_minutes',10)));
  v_deposit_percent:=greatest(1,least(100,public.setting_int_for_salon(p_salon,'deposit_percent',30)));
  v_expiry:=now()+make_interval(mins=>v_hold_minutes);

  update public.appointment_slot_holds set status='claimed',updated_at=now()
  where id=v_hold.id and salon_id=p_salon and status='held';
  if not found then raise exception 'slot_hold_expired'; end if;

  begin
    insert into public.appointments(
      customer_id,staff_id,service_id,starts_at,ends_at,price,gross_price,discount_amount,
      notes,idempotency_key,salon_id,branch_id,payment_hold_expires_at,
      service_duration_min_snapshot,recipient_name,recipient_age,age_category_id,price_variant_id,price_source
    ) values(
      p_customer,p_staff,v_entry.service_id,p_start,v_hold.ends_at,
      v_entry.price_snapshot,v_entry.price_snapshot,0,'Walk-in QR booking',
      'walkin:'||v_entry.id::text,p_salon,v_entry.branch_id,v_expiry,
      v_service.duration_min,v_entry.customer_name,v_entry.recipient_age,
      v_entry.age_category_id,v_entry.price_variant_id,v_entry.price_source
    )
    on conflict(customer_id,idempotency_key) where idempotency_key is not null
    do nothing
    returning id into v_appointment;
  exception when exclusion_violation then
    raise exception 'slot_unavailable';
  end;

  if v_appointment is null then
    select id into v_appointment from public.appointments
    where salon_id=p_salon and customer_id=p_customer and idempotency_key='walkin:'||v_entry.id::text;
  end if;
  if v_appointment is null then raise exception 'slot_unavailable'; end if;

  insert into public.notifications(user_id,salon_id,title,body)
  values
    (p_customer,p_salon,'Booking received',
      v_service.name||' on '||to_char(p_start at time zone 'Africa/Nairobi','DD Mon YYYY HH24:MI')
      ||'. Pay the '||v_deposit_percent::text||'% deposit within '||v_hold_minutes::text||' minutes to secure this booking.'),
    (p_staff,p_salon,'New appointment',
      v_service.name||' on '||to_char(p_start at time zone 'Africa/Nairobi','DD Mon YYYY HH24:MI'));

  update public.walk_in_queue_entries set customer_id=p_customer,appointment_id=v_appointment,
    status='converted',converted_at=now(),updated_at=now()
  where id=v_entry.id and salon_id=p_salon;
  insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id,meta)
  values(p_customer,p_salon,'walk_in_queue.appointment_created','appointment',v_appointment::text,
    jsonb_build_object('queue_entry_id',v_entry.id,'price_snapshot',v_entry.price_snapshot,
      'age_category_id',v_entry.age_category_id,'price_source',v_entry.price_source,
      'deposit_percent',v_deposit_percent,'payment_hold_expires_at',v_expiry));
  return v_appointment;
end;
$function$;

revoke all on function public.book_walkin_appointment_from_queue(uuid,uuid,uuid,uuid,timestamptz) from public,anon,authenticated;
grant execute on function public.book_walkin_appointment_from_queue(uuid,uuid,uuid,uuid,timestamptz) to service_role;

create or replace function public.accept_walkin_booking_invite(
  p_actor uuid,
  p_token_hash text
) returns uuid
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_invite public.walk_in_booking_invites%rowtype;
  v_entry public.walk_in_queue_entries%rowtype;
  v_hold public.appointment_slot_holds%rowtype;
  v_profile public.profiles%rowtype;
  v_appointment uuid;
begin
  if p_token_hash is null or length(p_token_hash)<>64 then raise exception 'invalid_invite'; end if;
  select * into v_invite from public.walk_in_booking_invites
  where token_hash=p_token_hash
  for update;
  if not found then raise exception 'invite_not_found'; end if;

  select * into v_entry from public.walk_in_queue_entries
  where id=v_invite.queue_entry_id and salon_id=v_invite.salon_id
  for update;
  if not found then raise exception 'queue_entry_not_found'; end if;

  if v_invite.consumed_at is not null then
    if v_invite.claimed_by=p_actor and v_entry.appointment_id is not null then return v_entry.appointment_id; end if;
    raise exception 'invite_already_used';
  end if;
  if v_invite.expires_at<=now() then raise exception 'invite_expired'; end if;

  select * into v_hold from public.appointment_slot_holds
  where id=v_invite.slot_hold_id and salon_id=v_invite.salon_id
  for update;
  if not found or v_hold.status<>'held' or v_hold.expires_at<=now() then raise exception 'slot_hold_expired'; end if;

  select * into v_profile from public.profiles
  where id=p_actor and suspended_at is null and deleted_at is null;
  if not found or v_profile.role<>'customer' then raise exception 'customer_account_required'; end if;
  if exists(select 1 from public.salon_memberships m
    where m.salon_id=v_invite.salon_id and m.user_id=p_actor and m.active) then
    raise exception 'staff_account_cannot_claim_customer_invite';
  end if;

  insert into public.salon_customers(salon_id,customer_id,active)
  values(v_invite.salon_id,p_actor,true)
  on conflict(salon_id,customer_id) do update set active=true;

  v_appointment:=public.book_walkin_appointment_from_queue(
    p_actor,v_invite.salon_id,v_entry.id,v_hold.staff_id,v_hold.starts_at
  );

  update public.walk_in_queue_entries set customer_id=p_actor,appointment_id=v_appointment,
    status='converted',converted_at=now(),updated_at=now()
  where id=v_entry.id and salon_id=v_invite.salon_id;
  update public.appointment_slot_holds set status='claimed',updated_at=now()
  where id=v_hold.id and salon_id=v_invite.salon_id;
  update public.walk_in_booking_invites set claimed_by=p_actor,claimed_at=now(),consumed_at=now()
  where id=v_invite.id and salon_id=v_invite.salon_id;

  insert into public.notifications(user_id,salon_id,title,body)
  values(p_actor,v_invite.salon_id,'Walk-in booking created',
    'Your appointment is ready. Complete the required deposit before the payment hold expires.');
  insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id,meta)
  values(p_actor,v_invite.salon_id,'walk_in_queue.invite_claimed','appointment',v_appointment::text,
    jsonb_build_object('queue_entry_id',v_entry.id,'slot_hold_id',v_hold.id));
  return v_appointment;
end;
$function$;

revoke all on function public.accept_walkin_booking_invite(uuid,text) from public,anon,authenticated;
grant execute on function public.accept_walkin_booking_invite(uuid,text) to service_role;

commit;

     or p_recipient_age not between 0 and 120 then
    raise exception 'invalid_checkin_details';
  end if;

  select q.salon_id, q.branch_id, b.timezone
    into v_qr
  from public.branch_checkin_qr q
  join public.salon_branches b on b.id=q.branch_id and b.salon_id=q.salon_id
  where q.token_hash=p_qr_token_hash and q.active and q.revoked_at is null and b.active
  limit 1;
  if not found then raise exception 'invalid_or_revoked_qr'; end if;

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
    salon_id,branch_id,queue_date,queue_number,customer_name,phone_e164,email,
    service_id,age_category_id,recipient_age,price_snapshot,price_variant_id,price_source,access_token_hash,idempotency_key,request_fingerprint
  ) values(
    v_qr.salon_id,v_qr.branch_id,
    (now() at time zone coalesce(v_qr.timezone,'Africa/Nairobi'))::date,
    v_number,trim(p_customer_name),p_phone_e164,nullif(trim(coalesce(p_email,'')),''),
    p_service_id,v_category.id,p_recipient_age,v_price,v_price_variant,v_price_source,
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
$function$;

revoke all on function public.create_public_walkin_checkin(text,text,text,text,uuid,integer,text,text,text) from public, anon, authenticated;
grant execute on function public.create_public_walkin_checkin(text,text,text,text,uuid,integer,text,text,text) to service_role;


-- Reception offer: serialize holds per stylist/start time, validate eligibility and
-- create a single-use invitation without creating an appointment prematurely.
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

  perform pg_advisory_xact_lock(hashtextextended(p_staff::text||':'||p_start::text,0));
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

-- Customer claims the guest check-in after authenticating, then the existing
-- authoritative booking RPC creates a normal pending appointment/deposit hold.


create or replace function public.expire_walkin_appointment_offers(p_salon uuid, p_branch uuid default null)
returns integer
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_count integer;
begin
  update public.appointment_slot_holds h
  set status='expired',updated_at=now()
  where h.salon_id=p_salon and (p_branch is null or h.branch_id=p_branch)
    and h.status='held' and h.expires_at<=now();

  update public.walk_in_booking_invites i
  set expires_at=least(i.expires_at,now())
  where i.salon_id=p_salon and i.consumed_at is null and i.expires_at>now()
    and exists(select 1 from public.appointment_slot_holds h
      where h.id=i.slot_hold_id and h.status='expired');

  update public.walk_in_queue_entries e
  set status='waiting',updated_at=now()
  where e.salon_id=p_salon and (p_branch is null or e.branch_id=p_branch)
    and e.status='offered'
    and not exists(select 1 from public.appointment_slot_holds h
      where h.queue_entry_id=e.id and h.status='held' and h.expires_at>now());
  get diagnostics v_count = row_count;
  return v_count;
end;
$function$;
revoke all on function public.expire_walkin_appointment_offers(uuid,uuid) from public,anon,authenticated;
grant execute on function public.expire_walkin_appointment_offers(uuid,uuid) to service_role;

-- Ordinary booking creation must respect active walk-in slot holds. The
-- conversion RPC marks its own hold claimed inside the same transaction first.
create or replace function public.prevent_booking_during_walkin_hold()
returns trigger
language plpgsql
security definer
set search_path = public
as $function$
begin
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
drop trigger if exists prevent_booking_during_walkin_hold on public.appointments;
create trigger prevent_booking_during_walkin_hold
before insert on public.appointments
for each row execute function public.prevent_booking_during_walkin_hold();

create or replace function public.book_walkin_appointment_from_queue(
  p_customer uuid,
  p_salon uuid,
  p_queue_entry uuid,
  p_staff uuid,
  p_start timestamptz
) returns uuid
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_entry public.walk_in_queue_entries%rowtype;
  v_hold public.appointment_slot_holds%rowtype;
  v_service public.salon_services%rowtype;
  v_appointment uuid;
  v_hold_minutes integer;
  v_deposit_percent integer;
  v_expiry timestamptz;
begin
  select * into v_entry from public.walk_in_queue_entries
  where id=p_queue_entry and salon_id=p_salon for update;
  if not found then raise exception 'queue_entry_not_found'; end if;
  if v_entry.appointment_id is not null then
    if v_entry.customer_id=p_customer then return v_entry.appointment_id; end if;
    raise exception 'queue_entry_already_converted';
  end if;
  if v_entry.status<>'offered' then raise exception 'invalid_queue_transition'; end if;

  select * into v_hold from public.appointment_slot_holds h
  where h.queue_entry_id=v_entry.id and h.salon_id=p_salon and h.staff_id=p_staff
    and h.starts_at=p_start and h.status='held' and h.expires_at>now()
  order by h.created_at desc limit 1 for update;
  if not found then raise exception 'slot_hold_expired'; end if;

  select * into v_service from public.salon_services
  where id=v_entry.service_id and salon_id=p_salon and active and deleted_at is null;
  if not found then raise exception 'service_unavailable'; end if;
  if not exists(select 1 from public.get_slots_for_salon(
    p_salon,v_entry.branch_id,v_entry.service_id,p_staff,(p_start at time zone 'Africa/Nairobi')::date
  ) s where s.slot=p_start) then raise exception 'slot_unavailable'; end if;

  v_hold_minutes:=greatest(1,least(60,public.setting_int_for_salon(p_salon,'payment_hold_minutes',10)));
  v_deposit_percent:=greatest(1,least(100,public.setting_int_for_salon(p_salon,'deposit_percent',30)));
  v_expiry:=now()+make_interval(mins=>v_hold_minutes);

  update public.appointment_slot_holds set status='claimed',updated_at=now()
  where id=v_hold.id and salon_id=p_salon and status='held';
  if not found then raise exception 'slot_hold_expired'; end if;

  begin
    insert into public.appointments(
      customer_id,staff_id,service_id,starts_at,ends_at,price,gross_price,discount_amount,
      notes,idempotency_key,salon_id,branch_id,payment_hold_expires_at,
      service_duration_min_snapshot,recipient_name,recipient_age,age_category_id,price_variant_id,price_source
    ) values(
      p_customer,p_staff,v_entry.service_id,p_start,v_hold.ends_at,
      v_entry.price_snapshot,v_entry.price_snapshot,0,'Walk-in QR booking',
      'walkin:'||v_entry.id::text,p_salon,v_entry.branch_id,v_expiry,
      v_service.duration_min,v_entry.customer_name,v_entry.recipient_age,
      v_entry.age_category_id,v_entry.price_variant_id,v_entry.price_source
    )
    on conflict(customer_id,idempotency_key) where idempotency_key is not null
    do nothing
    returning id into v_appointment;
  exception when exclusion_violation then
    raise exception 'slot_unavailable';
  end;

  if v_appointment is null then
    select id into v_appointment from public.appointments
    where salon_id=p_salon and customer_id=p_customer and idempotency_key='walkin:'||v_entry.id::text;
  end if;
  if v_appointment is null then raise exception 'slot_unavailable'; end if;

  insert into public.notifications(user_id,salon_id,title,body)
  values
    (p_customer,p_salon,'Booking received',
      v_service.name||' on '||to_char(p_start at time zone 'Africa/Nairobi','DD Mon YYYY HH24:MI')
      ||'. Pay the '||v_deposit_percent::text||'% deposit within '||v_hold_minutes::text||' minutes to secure this booking.'),
    (p_staff,p_salon,'New appointment',
      v_service.name||' on '||to_char(p_start at time zone 'Africa/Nairobi','DD Mon YYYY HH24:MI'));

  update public.walk_in_queue_entries set customer_id=p_customer,appointment_id=v_appointment,
    status='converted',converted_at=now(),updated_at=now()
  where id=v_entry.id and salon_id=p_salon;
  insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id,meta)
  values(p_customer,p_salon,'walk_in_queue.appointment_created','appointment',v_appointment::text,
    jsonb_build_object('queue_entry_id',v_entry.id,'price_snapshot',v_entry.price_snapshot,
      'age_category_id',v_entry.age_category_id,'price_source',v_entry.price_source,
      'deposit_percent',v_deposit_percent,'payment_hold_expires_at',v_expiry));
  return v_appointment;
end;
$function$;

revoke all on function public.book_walkin_appointment_from_queue(uuid,uuid,uuid,uuid,timestamptz) from public,anon,authenticated;
grant execute on function public.book_walkin_appointment_from_queue(uuid,uuid,uuid,uuid,timestamptz) to service_role;

create or replace function public.accept_walkin_booking_invite(
  p_actor uuid,
  p_token_hash text
) returns uuid
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_invite public.walk_in_booking_invites%rowtype;
  v_entry public.walk_in_queue_entries%rowtype;
  v_hold public.appointment_slot_holds%rowtype;
  v_profile public.profiles%rowtype;
  v_appointment uuid;
begin
  if p_token_hash is null or length(p_token_hash)<>64 then raise exception 'invalid_invite'; end if;
  select * into v_invite from public.walk_in_booking_invites
  where token_hash=p_token_hash
  for update;
  if not found then raise exception 'invite_not_found'; end if;

  select * into v_entry from public.walk_in_queue_entries
  where id=v_invite.queue_entry_id and salon_id=v_invite.salon_id
  for update;
  if not found then raise exception 'queue_entry_not_found'; end if;

  if v_invite.consumed_at is not null then
    if v_invite.claimed_by=p_actor and v_entry.appointment_id is not null then return v_entry.appointment_id; end if;
    raise exception 'invite_already_used';
  end if;
  if v_invite.expires_at<=now() then raise exception 'invite_expired'; end if;

  select * into v_hold from public.appointment_slot_holds
  where id=v_invite.slot_hold_id and salon_id=v_invite.salon_id
  for update;
  if not found or v_hold.status<>'held' or v_hold.expires_at<=now() then raise exception 'slot_hold_expired'; end if;

  select * into v_profile from public.profiles
  where id=p_actor and suspended_at is null and deleted_at is null;
  if not found or v_profile.role<>'customer' then raise exception 'customer_account_required'; end if;
  if exists(select 1 from public.salon_memberships m
    where m.salon_id=v_invite.salon_id and m.user_id=p_actor and m.active) then
    raise exception 'staff_account_cannot_claim_customer_invite';
  end if;

  insert into public.salon_customers(salon_id,customer_id,active)
  values(v_invite.salon_id,p_actor,true)
  on conflict(salon_id,customer_id) do update set active=true;

  v_appointment:=public.book_walkin_appointment_from_queue(
    p_actor,v_invite.salon_id,v_entry.id,v_hold.staff_id,v_hold.starts_at
  );

  update public.walk_in_queue_entries set customer_id=p_actor,appointment_id=v_appointment,
    status='converted',converted_at=now(),updated_at=now()
  where id=v_entry.id and salon_id=v_invite.salon_id;
  update public.appointment_slot_holds set status='claimed',updated_at=now()
  where id=v_hold.id and salon_id=v_invite.salon_id;
  update public.walk_in_booking_invites set claimed_by=p_actor,claimed_at=now(),consumed_at=now()
  where id=v_invite.id and salon_id=v_invite.salon_id;

  insert into public.notifications(user_id,salon_id,title,body)
  values(p_actor,v_invite.salon_id,'Walk-in booking created',
    'Your appointment is ready. Complete the required deposit before the payment hold expires.');
  insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id,meta)
  values(p_actor,v_invite.salon_id,'walk_in_queue.invite_claimed','appointment',v_appointment::text,
    jsonb_build_object('queue_entry_id',v_entry.id,'slot_hold_id',v_hold.id));
  return v_appointment;
end;
$function$;

revoke all on function public.accept_walkin_booking_invite(uuid,text) from public,anon,authenticated;
grant execute on function public.accept_walkin_booking_invite(uuid,text) to service_role;

commit;
