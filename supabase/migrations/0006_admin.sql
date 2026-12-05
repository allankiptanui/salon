-- 0006: admin centre: settings, role + suspension rules, broadcast notifications.
-- Run AFTER 0005.

-- ---------- operational settings ----------
create table public.salon_settings (
  key text primary key,
  value text not null,
  updated_at timestamptz not null default now(),
  updated_by uuid
);
alter table public.salon_settings enable row level security;   -- no policies: service key only
insert into public.salon_settings (key, value) values
  ('salon_name', 'Lilland Salon'), ('salon_phone', ''), ('salon_address', ''),
  ('lead_minutes', '60'), ('cancel_hours', '2');

create or replace function public.setting_int(p_key text, p_default int) returns int
language sql stable security definer set search_path = public as $$
  select coalesce((select value::int from salon_settings where key = p_key and value ~ '^\d+$'), p_default);
$$;

-- slots now honour the configurable booking lead time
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
    and slot > now() + make_interval(mins => setting_int('lead_minutes', 60))
    and not exists (
      select 1 from appointments a
      where a.staff_id = p_staff and a.status in ('pending','confirmed')
        and tstzrange(a.starts_at, a.ends_at) && tstzrange(grid.slot, grid.slot_end)
    )
  order by slot;
$$;

-- status changes: cancellation window is now configurable
create or replace function public.set_appointment_status(p_actor uuid, p_id uuid, p_status text)
returns void language plpgsql security definer set search_path = public as $$
declare a appointments%rowtype; r text;
begin
  select role into r from profiles where id = p_actor and suspended_at is null and deleted_at is null;
  if r is null then raise exception 'forbidden'; end if;
  select * into a from appointments where id = p_id for update;
  if not found then raise exception 'not_found'; end if;

  if r = 'customer' then
    if a.customer_id <> p_actor then raise exception 'forbidden'; end if;
    if p_status <> 'cancelled' then raise exception 'forbidden'; end if;
    if a.starts_at < now() + make_interval(hours => setting_int('cancel_hours', 2)) then raise exception 'too_late_to_cancel'; end if;
  elsif r = 'staff' then
    if a.staff_id <> p_actor then raise exception 'forbidden'; end if;
  end if;

  if not ((a.status = 'pending' and p_status in ('confirmed','cancelled'))
       or (a.status = 'confirmed' and p_status in ('completed','no_show','cancelled'))) then raise exception 'invalid_transition'; end if;
  if p_status in ('completed','no_show') and a.starts_at > now() then raise exception 'too_early'; end if;

  update appointments set status = p_status, updated_at = now() where id = p_id;
  insert into notifications (user_id, title, body)
    values (a.customer_id, 'Appointment ' || replace(p_status, '_', ' '), 'Your appointment status is now ' || replace(p_status, '_', ' ') || '.');
  insert into audit_logs (actor_id, action, entity, entity_id, meta)
    values (p_actor, 'appointment.' || p_status, 'appointment', p_id::text, jsonb_build_object('from', a.status));
end $$;

-- ---------- users: role + suspension (admin only, audited, guard-railed) ----------
create or replace function public.admin_set_role(p_actor uuid, p_user uuid, p_role text)
returns void language plpgsql security definer set search_path = public as $$
declare actor_role text; t profiles%rowtype;
begin
  select role into actor_role from profiles where id = p_actor and suspended_at is null and deleted_at is null;
  if actor_role is distinct from 'admin' then raise exception 'forbidden'; end if;
  if p_role not in ('customer','staff','manager','admin') then raise exception 'invalid_role'; end if;
  select * into t from profiles where id = p_user and deleted_at is null for update;
  if not found then raise exception 'not_found'; end if;
  if p_user = p_actor then raise exception 'cannot_change_self'; end if;
  if t.role = p_role then return; end if;

  if t.role = 'admin' and (select count(*) from profiles where role = 'admin' and suspended_at is null and deleted_at is null and id <> p_user) < 1
    then raise exception 'last_admin'; end if;
  if t.role = 'staff' and exists (select 1 from appointments where staff_id = p_user and status in ('pending','confirmed') and starts_at > now())
    then raise exception 'has_future_appointments'; end if;

  update profiles set role = p_role where id = p_user;
  if p_role = 'staff' then
    insert into staff_profiles (user_id) values (p_user) on conflict (user_id) do update set active = true;
  elsif t.role = 'staff' then
    update staff_profiles set active = false where user_id = p_user;
  end if;
  insert into audit_logs (actor_id, action, entity, entity_id, meta)
    values (p_actor, 'user.role', 'user', p_user::text, jsonb_build_object('from', t.role, 'to', p_role));
end $$;

create or replace function public.admin_set_suspended(p_actor uuid, p_user uuid, p_suspend boolean)
returns void language plpgsql security definer set search_path = public as $$
declare actor_role text; t profiles%rowtype;
begin
  select role into actor_role from profiles where id = p_actor and suspended_at is null and deleted_at is null;
  if actor_role is distinct from 'admin' then raise exception 'forbidden'; end if;
  select * into t from profiles where id = p_user and deleted_at is null for update;
  if not found then raise exception 'not_found'; end if;
  if p_user = p_actor then raise exception 'cannot_change_self'; end if;

  if p_suspend then
    if t.role = 'admin' and (select count(*) from profiles where role = 'admin' and suspended_at is null and deleted_at is null and id <> p_user) < 1
      then raise exception 'last_admin'; end if;
    if t.role = 'staff' and exists (select 1 from appointments where staff_id = p_user and status in ('pending','confirmed') and starts_at > now())
      then raise exception 'has_future_appointments'; end if;
    update profiles set suspended_at = now() where id = p_user;
    update staff_profiles set active = false where user_id = p_user;
    -- free the slots a suspended customer was holding
    update appointments set status = 'cancelled', updated_at = now()
      where customer_id = p_user and status in ('pending','confirmed') and starts_at > now();
  else
    update profiles set suspended_at = null where id = p_user;   -- stylists are re-enabled in Team
  end if;
  insert into audit_logs (actor_id, action, entity, entity_id)
    values (p_actor, case when p_suspend then 'user.suspend' else 'user.restore' end, 'user', p_user::text);
end $$;

-- ---------- notifications to a whole group ----------
create or replace function public.broadcast_notification(p_actor uuid, p_audience text, p_title text, p_body text)
returns integer language plpgsql security definer set search_path = public as $$
declare actor_role text; n integer;
begin
  select role into actor_role from profiles where id = p_actor and suspended_at is null and deleted_at is null;
  if actor_role is distinct from 'admin' then raise exception 'forbidden'; end if;
  if p_audience not in ('customers','staff','managers','all') then raise exception 'invalid_audience'; end if;
  if length(trim(coalesce(p_title,''))) = 0 or length(p_title) > 80 or length(coalesce(p_body,'')) > 500 then raise exception 'invalid_message'; end if;
  insert into notifications (user_id, title, body)
    select id, trim(p_title), nullif(trim(coalesce(p_body,'')), '') from profiles
    where suspended_at is null and deleted_at is null
      and (p_audience = 'all'
        or (p_audience = 'customers' and role = 'customer')
        or (p_audience = 'staff' and role = 'staff')
        or (p_audience = 'managers' and role in ('manager','admin')));
  get diagnostics n = row_count;
  insert into audit_logs (actor_id, action, entity, meta) values (p_actor, 'broadcast.send', 'notification', jsonb_build_object('audience', p_audience, 'recipients', n));
  return n;
end $$;

-- ---------- settings (validated, atomic, audited) ----------
create or replace function public.save_settings(p_actor uuid, p_values jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare actor_role text; k text; v text;
begin
  select role into actor_role from profiles where id = p_actor and suspended_at is null and deleted_at is null;
  if actor_role is distinct from 'admin' then raise exception 'forbidden'; end if;
  for k, v in select key, value from jsonb_each_text(p_values) loop
    if k not in ('salon_name','salon_phone','salon_address','lead_minutes','cancel_hours') then raise exception 'invalid_setting'; end if;
    if k = 'lead_minutes' and not (v ~ '^\d+$' and v::int between 0 and 1440) then raise exception 'invalid_setting'; end if;
    if k = 'cancel_hours' and not (v ~ '^\d+$' and v::int between 0 and 72) then raise exception 'invalid_setting'; end if;
    if k in ('salon_name','salon_phone','salon_address') and length(v) > 120 then raise exception 'invalid_setting'; end if;
    insert into salon_settings (key, value, updated_by) values (k, v, p_actor)
      on conflict (key) do update set value = excluded.value, updated_at = now(), updated_by = p_actor;
  end loop;
  insert into audit_logs (actor_id, action, entity, meta) values (p_actor, 'settings.update', 'settings', p_values);
end $$;

revoke all on function public.setting_int(text, int) from public, anon, authenticated;
revoke all on function public.get_slots(uuid, uuid, date) from public, anon, authenticated;
revoke all on function public.set_appointment_status(uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.admin_set_role(uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.admin_set_suspended(uuid, uuid, boolean) from public, anon, authenticated;
revoke all on function public.broadcast_notification(uuid, text, text, text) from public, anon, authenticated;
revoke all on function public.save_settings(uuid, jsonb) from public, anon, authenticated;
grant all on table public.salon_settings to service_role;
grant execute on all functions in schema public to service_role;
