-- 0005: manager dashboard metrics (computed in the database) + atomic staff management.
-- Run AFTER 0004.

create or replace function public.dashboard_metrics(p_now timestamptz default now())
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  tz constant text := 'Africa/Nairobi';
  today_start timestamptz := date_trunc('day', p_now at time zone tz) at time zone tz;
  month_start timestamptz := date_trunc('month', p_now at time zone tz) at time zone tz;
  prev_start  timestamptz := (date_trunc('month', p_now at time zone tz) - interval '1 month') at time zone tz;
begin
  return jsonb_build_object(
    'today',   (select count(*) from appointments where starts_at >= today_start and starts_at < today_start + interval '1 day' and status in ('pending','confirmed','completed')),
    'pending', (select count(*) from appointments where status = 'pending' and starts_at >= p_now),
    'month', jsonb_build_object(
      'bookings',  (select count(*) from appointments where starts_at >= month_start and starts_at < p_now + interval '1 year' and created_at >= month_start and status <> 'cancelled'),
      'completed', (select count(*) from appointments where starts_at >= month_start and starts_at <= p_now and status = 'completed'),
      'revenue',   (select coalesce(sum(price),0) from appointments where starts_at >= month_start and starts_at <= p_now and status = 'completed'),
      'no_shows',  (select count(*) from appointments where starts_at >= month_start and starts_at <= p_now and status = 'no_show'),
      'cancelled', (select count(*) from appointments where created_at >= month_start and status = 'cancelled')
    ),
    'prev_month', jsonb_build_object(
      'completed', (select count(*) from appointments where starts_at >= prev_start and starts_at < month_start and status = 'completed'),
      'revenue',   (select coalesce(sum(price),0) from appointments where starts_at >= prev_start and starts_at < month_start and status = 'completed')
    ),
    'customers', jsonb_build_object(
      'total',         (select count(*) from profiles where role = 'customer' and deleted_at is null),
      'new_month',     (select count(*) from profiles where role = 'customer' and deleted_at is null and created_at >= month_start),
      'active_90d',    (select count(distinct customer_id) from appointments where status in ('pending','confirmed','completed') and starts_at >= p_now - interval '90 days'),
      'with_completed',(select count(distinct customer_id) from appointments where status = 'completed'),
      'repeat',        (select count(*) from (select customer_id from appointments where status = 'completed' group by customer_id having count(*) >= 2) x)
    ),
    'daily', (
      select coalesce(jsonb_agg(jsonb_build_object('day', dd::text, 'bookings', coalesce(b.n,0), 'revenue', coalesce(b.rev,0)) order by dd), '[]'::jsonb)
      from (select ((p_now at time zone tz)::date - i) as dd from generate_series(0, 13) i) days
      left join lateral (
        select count(*) filter (where a.status <> 'cancelled') as n,
               coalesce(sum(a.price) filter (where a.status = 'completed'), 0) as rev
        from appointments a where (a.starts_at at time zone tz)::date = days.dd
      ) b on true
    ),
    'staff', (
      select coalesce(jsonb_agg(jsonb_build_object('id', sp.user_id, 'name', pr.full_name, 'active', sp.active,
          'completed', coalesce(m.completed,0), 'revenue', coalesce(m.revenue,0), 'no_shows', coalesce(m.no_shows,0)) order by coalesce(m.revenue,0) desc), '[]'::jsonb)
      from staff_profiles sp
      join profiles pr on pr.id = sp.user_id
      left join lateral (
        select count(*) filter (where status = 'completed') as completed,
               coalesce(sum(price) filter (where status = 'completed'), 0) as revenue,
               count(*) filter (where status = 'no_show') as no_shows
        from appointments a where a.staff_id = sp.user_id and a.starts_at >= month_start and a.starts_at <= p_now
      ) m on true
    )
  );
end $$;

-- Replace a stylist's active flag, services and weekly hours in ONE transaction.
create or replace function public.manage_staff(p_actor uuid, p_staff uuid, p_active boolean, p_services uuid[], p_hours jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare
  r text; h jsonb; wd int; st time; en time; seen int[] := '{}';
begin
  select role into r from profiles where id = p_actor and suspended_at is null and deleted_at is null;
  if r is null or r not in ('manager','admin') then raise exception 'forbidden'; end if;
  if not exists (select 1 from staff_profiles where user_id = p_staff) then raise exception 'not_found'; end if;

  if exists (select 1 from unnest(p_services) s where not exists (select 1 from salon_services x where x.id = s and x.deleted_at is null))
    then raise exception 'unknown_service'; end if;

  for h in select * from jsonb_array_elements(coalesce(p_hours, '[]'::jsonb)) loop
    wd := (h->>'weekday')::int; st := (h->>'start')::time; en := (h->>'end')::time;
    if wd < 0 or wd > 6 or en <= st or wd = any(seen) then raise exception 'invalid_hours'; end if;
    seen := seen || wd;
  end loop;

  update staff_profiles set active = p_active where user_id = p_staff;
  delete from staff_services where staff_id = p_staff;
  insert into staff_services (staff_id, service_id) select p_staff, s from unnest(p_services) s;
  delete from staff_hours where staff_id = p_staff;
  insert into staff_hours (staff_id, weekday, start_time, end_time)
    select p_staff, (e->>'weekday')::int, (e->>'start')::time, (e->>'end')::time from jsonb_array_elements(coalesce(p_hours,'[]'::jsonb)) e;

  insert into audit_logs (actor_id, action, entity, entity_id, meta)
    values (p_actor, 'staff.update', 'staff', p_staff::text,
            jsonb_build_object('active', p_active, 'services', coalesce(array_length(p_services,1),0), 'hours', coalesce(jsonb_array_length(p_hours),0)));
end $$;

revoke all on function public.dashboard_metrics(timestamptz) from public, anon, authenticated;
revoke all on function public.manage_staff(uuid, uuid, boolean, uuid[], jsonb) from public, anon, authenticated;
grant execute on function public.dashboard_metrics(timestamptz) to service_role;
grant execute on function public.manage_staff(uuid, uuid, boolean, uuid[], jsonb) to service_role;
