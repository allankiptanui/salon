-- Module 1: roles, salon domain, concurrency-safe booking, audit log, notifications.
-- Run in Supabase SQL Editor AFTER 0001. Run once.

create extension if not exists btree_gist;

-- ---------- catalogue ----------
create table public.salon_services (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text,
  duration_min integer not null check (duration_min between 15 and 480 and duration_min % 15 = 0),
  price integer not null check (price >= 0),
  active boolean not null default true,
  deleted_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.staff_profiles (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  bio text,
  active boolean not null default true
);

create table public.staff_services (
  staff_id uuid not null references public.staff_profiles(user_id) on delete cascade,
  service_id uuid not null references public.salon_services(id) on delete cascade,
  primary key (staff_id, service_id)
);

-- weekday: 0 = Sunday ... 6 = Saturday (Nairobi local time)
create table public.staff_hours (
  staff_id uuid not null references public.staff_profiles(user_id) on delete cascade,
  weekday smallint not null check (weekday between 0 and 6),
  start_time time not null,
  end_time time not null check (end_time > start_time),
  primary key (staff_id, weekday)
);

-- ---------- appointments ----------
create table public.appointments (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.profiles(id),
  staff_id uuid not null references public.staff_profiles(user_id),
  service_id uuid not null references public.salon_services(id),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  status text not null default 'pending'
    check (status in ('pending','confirmed','completed','cancelled','no_show')),
  price integer not null check (price >= 0),           -- snapshot of price at booking time
  payment_status text not null default 'unpaid' check (payment_status in ('unpaid','paid','refunded')),
  notes text,
  idempotency_key text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at > starts_at),
  -- THE double-booking guard: the database refuses overlapping active bookings for one staff member
  constraint no_double_booking exclude using gist (
    staff_id with =, tstzrange(starts_at, ends_at) with &&
  ) where (status in ('pending','confirmed'))
);
create unique index appointments_idem on public.appointments (customer_id, idempotency_key) where idempotency_key is not null;
create index appointments_customer on public.appointments (customer_id, starts_at desc);
create index appointments_staff on public.appointments (staff_id, starts_at);
create index appointments_status on public.appointments (status, starts_at);

-- ---------- audit + notifications ----------
create table public.audit_logs (
  id bigint generated always as identity primary key,
  actor_id uuid,
  action text not null,
  entity text not null,
  entity_id text,
  meta jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index audit_created on public.audit_logs (created_at desc);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  body text,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_user on public.notifications (user_id, created_at desc);

-- ---------- RLS: browser may only READ its own rows; all writes go through the API ----------
alter table public.salon_services enable row level security;
alter table public.staff_profiles enable row level security;
alter table public.staff_services enable row level security;
alter table public.staff_hours enable row level security;
alter table public.appointments enable row level security;
alter table public.audit_logs enable row level security;
alter table public.notifications enable row level security;

create policy "read active services" on public.salon_services for select using (active and deleted_at is null);
create policy "read own appointments" on public.appointments for select
  using (auth.uid() = customer_id or auth.uid() = staff_id);
create policy "read own notifications" on public.notifications for select using (auth.uid() = user_id);
-- audit_logs, staff_*: no policies = service key only

-- ---------- availability ----------
create or replace function public.get_slots(p_service uuid, p_staff uuid, p_date date)
returns table (slot timestamptz)
language sql stable security definer set search_path = public as $$
  with svc as (select duration_min from salon_services where id = p_service and active and deleted_at is null),
  hrs as (
    select (p_date + h.start_time) at time zone 'Africa/Nairobi' as s,
           (p_date + h.end_time)   at time zone 'Africa/Nairobi' as e
    from staff_hours h
    join staff_profiles sp on sp.user_id = h.staff_id and sp.active
    join staff_services ss on ss.staff_id = h.staff_id and ss.service_id = p_service
    where h.staff_id = p_staff and h.weekday = extract(dow from p_date)::int
  ),
  grid as (
    select g as slot, g + make_interval(mins => (select duration_min from svc)) as slot_end, hrs.e
    from hrs, generate_series(hrs.s, hrs.e, interval '30 minutes') g
    where exists (select 1 from svc)
  )
  select slot from grid
  where slot_end <= e
    and slot > now() + interval '1 hour'
    and not exists (
      select 1 from appointments a
      where a.staff_id = p_staff and a.status in ('pending','confirmed')
        and tstzrange(a.starts_at, a.ends_at) && tstzrange(grid.slot, grid.slot_end)
    )
  order by slot;
$$;

-- ---------- booking (single transaction, idempotent) ----------
create or replace function public.book_appointment(
  p_customer uuid, p_service uuid, p_staff uuid, p_start timestamptz, p_notes text, p_key text
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_svc salon_services%rowtype;
  v_id uuid;
begin
  if p_key is not null then
    select id into v_id from appointments where customer_id = p_customer and idempotency_key = p_key;
    if found then return v_id; end if;
  end if;

  select * into v_svc from salon_services where id = p_service and active and deleted_at is null;
  if not found then raise exception 'service_unavailable'; end if;

  -- must be one of the offered slots (checks hours, service match, lead time and conflicts)
  if not exists (select 1 from get_slots(p_service, p_staff, (p_start at time zone 'Africa/Nairobi')::date) s where s.slot = p_start) then
    raise exception 'slot_unavailable';
  end if;

  begin
    insert into appointments (customer_id, staff_id, service_id, starts_at, ends_at, price, notes, idempotency_key)
    values (p_customer, p_staff, p_service, p_start, p_start + make_interval(mins => v_svc.duration_min),
            v_svc.price, left(p_notes, 500), p_key)
    returning id into v_id;
  exception when exclusion_violation then
    raise exception 'slot_unavailable';   -- someone booked it a millisecond earlier
  end;

  insert into notifications (user_id, title, body)
  values (p_customer, 'Booking received', v_svc.name || ' on ' ||
          to_char(p_start at time zone 'Africa/Nairobi', 'DD Mon YYYY HH24:MI'));
  insert into notifications (user_id, title, body)
  values (p_staff, 'New appointment', v_svc.name || ' on ' ||
          to_char(p_start at time zone 'Africa/Nairobi', 'DD Mon YYYY HH24:MI'));
  insert into audit_logs (actor_id, action, entity, entity_id) values (p_customer, 'booking.create', 'appointment', v_id::text);
  return v_id;
end $$;

-- only the server (service role) may call these
revoke all on function public.get_slots(uuid, uuid, date) from public, anon, authenticated;
revoke all on function public.book_appointment(uuid, uuid, uuid, timestamptz, text, text) from public, anon, authenticated;

-- ---------- status changes (single transaction, role + transition rules, audited) ----------
create or replace function public.set_appointment_status(p_actor uuid, p_id uuid, p_status text)
returns void language plpgsql security definer set search_path = public as $$
declare
  a appointments%rowtype;
  r text;
begin
  select role into r from profiles where id = p_actor and suspended_at is null and deleted_at is null;
  if r is null then raise exception 'forbidden'; end if;

  select * into a from appointments where id = p_id for update;   -- row lock: no conflicting updates
  if not found then raise exception 'not_found'; end if;

  if r = 'customer' then
    if a.customer_id <> p_actor then raise exception 'forbidden'; end if;
    if p_status <> 'cancelled' then raise exception 'forbidden'; end if;
    if a.starts_at < now() + interval '2 hours' then raise exception 'too_late_to_cancel'; end if;
  elsif r = 'staff' then
    if a.staff_id <> p_actor then raise exception 'forbidden'; end if;
  end if; -- manager/admin: any appointment

  if not (
       (a.status = 'pending'   and p_status in ('confirmed','cancelled'))
    or (a.status = 'confirmed' and p_status in ('completed','no_show','cancelled'))
  ) then raise exception 'invalid_transition'; end if;

  update appointments set status = p_status, updated_at = now() where id = p_id;
  insert into notifications (user_id, title, body)
    values (a.customer_id, 'Appointment ' || p_status, 'Your appointment status is now ' || p_status || '.');
  insert into audit_logs (actor_id, action, entity, entity_id, meta)
    values (p_actor, 'appointment.' || p_status, 'appointment', p_id::text, jsonb_build_object('from', a.status));
end $$;
revoke all on function public.set_appointment_status(uuid, uuid, text) from public, anon, authenticated;
