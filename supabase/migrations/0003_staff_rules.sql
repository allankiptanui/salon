-- 0003: completed / no_show can only be set once the appointment has started.
create or replace function public.set_appointment_status(p_actor uuid, p_id uuid, p_status text)
returns void language plpgsql security definer set search_path = public as $$
declare
  a appointments%rowtype;
  r text;
begin
  select role into r from profiles where id = p_actor and suspended_at is null and deleted_at is null;
  if r is null then raise exception 'forbidden'; end if;

  select * into a from appointments where id = p_id for update;
  if not found then raise exception 'not_found'; end if;

  if r = 'customer' then
    if a.customer_id <> p_actor then raise exception 'forbidden'; end if;
    if p_status <> 'cancelled' then raise exception 'forbidden'; end if;
    if a.starts_at < now() + interval '2 hours' then raise exception 'too_late_to_cancel'; end if;
  elsif r = 'staff' then
    if a.staff_id <> p_actor then raise exception 'forbidden'; end if;
  end if;

  if not (
       (a.status = 'pending'   and p_status in ('confirmed','cancelled'))
    or (a.status = 'confirmed' and p_status in ('completed','no_show','cancelled'))
  ) then raise exception 'invalid_transition'; end if;

  if p_status in ('completed','no_show') and a.starts_at > now() then
    raise exception 'too_early';
  end if;

  update appointments set status = p_status, updated_at = now() where id = p_id;
  insert into notifications (user_id, title, body)
    values (a.customer_id, 'Appointment ' || replace(p_status, '_', ' '),
            'Your appointment status is now ' || replace(p_status, '_', ' ') || '.');
  insert into audit_logs (actor_id, action, entity, entity_id, meta)
    values (p_actor, 'appointment.' || p_status, 'appointment', p_id::text, jsonb_build_object('from', a.status));
end $$;
revoke all on function public.set_appointment_status(uuid, uuid, text) from public, anon, authenticated;
