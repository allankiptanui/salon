-- 0010: tenant-scoped booking, status, staff and settings RPCs.
-- All SECURITY DEFINER entry points require an explicit salon context and
-- verify the actor's membership/relationship inside the database.
begin;

-- The membership/relationship tables are intentionally self-readable so the
-- policies above can evaluate their EXISTS predicates for authenticated users.
grant select on public.salons,public.salon_branches,public.salon_memberships,public.salon_customers to authenticated;
create policy "read salons I belong to" on public.salons for select to authenticated using (
  exists(select 1 from public.salon_memberships m where m.salon_id=salons.id and m.user_id=auth.uid() and m.active)
  or exists(select 1 from public.salon_customers c where c.salon_id=salons.id and c.customer_id=auth.uid() and c.active)
);
create policy "read branches in my salons" on public.salon_branches for select to authenticated using (
  exists(select 1 from public.salon_memberships m where m.salon_id=salon_branches.salon_id and m.user_id=auth.uid() and m.active)
  or exists(select 1 from public.salon_customers c where c.salon_id=salon_branches.salon_id and c.customer_id=auth.uid() and c.active)
);
create policy "read own salon memberships" on public.salon_memberships for select to authenticated
using (user_id=auth.uid());
create policy "read own salon customer links" on public.salon_customers for select to authenticated
using (customer_id=auth.uid());

-- Defense-in-depth policies for direct authenticated Supabase access.
-- Server routes still use service_role and must enforce their own explicit scope.
drop policy if exists "read active services" on public.salon_services;
drop policy if exists "read own appointments" on public.appointments;
drop policy if exists "read own notifications" on public.notifications;

create policy "active salon relationships read services" on public.salon_services
for select to authenticated using (
  active and deleted_at is null and (
    exists(select 1 from public.salon_memberships m where m.salon_id=salon_services.salon_id and m.user_id=auth.uid() and m.active)
    or exists(select 1 from public.salon_customers c where c.salon_id=salon_services.salon_id and c.customer_id=auth.uid() and c.active)
  )
);
create policy "salon relationship reads staff profiles" on public.staff_profiles
for select to authenticated using (
  exists(select 1 from public.salon_memberships m where m.salon_id=staff_profiles.salon_id and m.user_id=auth.uid() and m.active)
  or exists(select 1 from public.salon_customers c where c.salon_id=staff_profiles.salon_id and c.customer_id=auth.uid() and c.active)
);
create policy "salon relationship reads staff services" on public.staff_services
for select to authenticated using (
  exists(select 1 from public.salon_memberships m where m.salon_id=staff_services.salon_id and m.user_id=auth.uid() and m.active)
  or exists(select 1 from public.salon_customers c where c.salon_id=staff_services.salon_id and c.customer_id=auth.uid() and c.active)
);
create policy "salon relationship reads staff hours" on public.staff_hours
for select to authenticated using (
  exists(select 1 from public.salon_memberships m where m.salon_id=staff_hours.salon_id and m.user_id=auth.uid() and m.active)
  or exists(select 1 from public.salon_customers c where c.salon_id=staff_hours.salon_id and c.customer_id=auth.uid() and c.active)
);
create policy "read appointments in own salon relationship" on public.appointments
for select to authenticated using (
  (customer_id=auth.uid() and exists(select 1 from public.salon_customers c where c.salon_id=appointments.salon_id and c.customer_id=auth.uid() and c.active))
  or (staff_id=auth.uid() and exists(select 1 from public.salon_memberships m where m.salon_id=appointments.salon_id and m.user_id=auth.uid() and m.active))
  or exists(select 1 from public.salon_memberships m where m.salon_id=appointments.salon_id and m.user_id=auth.uid() and m.active and m.role in ('owner','admin','manager'))
);
create policy "read own notifications in active salon" on public.notifications
for select to authenticated using (
  user_id=auth.uid() and (
    exists(select 1 from public.salon_memberships m where m.salon_id=notifications.salon_id and m.user_id=auth.uid() and m.active)
    or exists(select 1 from public.salon_customers c where c.salon_id=notifications.salon_id and c.customer_id=auth.uid() and c.active)
  )
);

create or replace function public.setting_int_for_salon(p_salon uuid,p_key text,p_default int)
returns int language sql stable security definer set search_path=public as $fn$
  select coalesce((select value::int from public.salon_settings
    where salon_id=p_salon and key=p_key and value ~ '^[0-9]+
  p_salon uuid, p_branch uuid, p_service uuid, p_staff uuid, p_date date
) returns table(slot timestamptz)
language sql stable security definer set search_path=public as $fn$
  with svc as (
    select duration_min from public.salon_services
    where id=p_service and salon_id=p_salon and active and deleted_at is null
  ), hrs as (
    select (p_date+h.start_time) at time zone 'Africa/Nairobi' s,
           (p_date+h.end_time) at time zone 'Africa/Nairobi' e
    from public.staff_hours h
    join public.staff_profiles sp on sp.user_id=h.staff_id and sp.salon_id=h.salon_id and sp.active
    join public.staff_services ss on ss.salon_id=h.salon_id and ss.staff_id=h.staff_id and ss.service_id=p_service
    where h.salon_id=p_salon and h.branch_id=p_branch and h.staff_id=p_staff
      and h.weekday=extract(dow from p_date)::int
      and sp.branch_id=p_branch
  ), grid as (
    select g slot,g+make_interval(mins=>(select duration_min from svc)) slot_end,hrs.e
    from hrs,generate_series(hrs.s,hrs.e,interval '30 minutes') g
    where exists(select 1 from svc)
  )
  select grid.slot from grid
  where grid.slot_end<=grid.e
    and grid.slot>now()+make_interval(mins=>public.setting_int_for_salon(p_salon,'lead_minutes',60))
    and not exists(
      select 1 from public.appointments a
      where a.salon_id=p_salon and a.branch_id=p_branch and a.staff_id=p_staff
        and a.status in ('pending','confirmed')
        and tstzrange(a.starts_at,a.ends_at)&&tstzrange(grid.slot,grid.slot_end)
    )
  order by grid.slot;
$fn$;

create or replace function public.book_appointment_for_salon(
  p_salon uuid,p_branch uuid,p_customer uuid,p_service uuid,p_staff uuid,
  p_start timestamptz,p_notes text,p_key text
) returns uuid
language plpgsql security definer set search_path=public as $fn$
declare v_svc public.salon_services%rowtype; v_id uuid;
begin
  if not exists(select 1 from public.salon_customers
    where salon_id=p_salon and customer_id=p_customer and active) then raise exception 'forbidden'; end if;
  if p_key is not null then
    select id into v_id from public.appointments
    where salon_id=p_salon and customer_id=p_customer and idempotency_key=p_key;
    if found then return v_id; end if;
  end if;
  select * into v_svc from public.salon_services
  where id=p_service and salon_id=p_salon and active and deleted_at is null;
  if not found then raise exception 'service_unavailable'; end if;
  if not exists(select 1 from public.staff_profiles
    where salon_id=p_salon and branch_id=p_branch and user_id=p_staff and active) then
    raise exception 'service_unavailable';
  end if;
  if not exists(select 1 from public.get_slots_for_salon(p_salon,p_branch,p_service,p_staff,
    (p_start at time zone 'Africa/Nairobi')::date) s where s.slot=p_start) then
    raise exception 'slot_unavailable';
  end if;
  begin
    insert into public.appointments(customer_id,staff_id,service_id,starts_at,ends_at,price,notes,idempotency_key,salon_id,branch_id)
    values(p_customer,p_staff,p_service,p_start,p_start+make_interval(mins=>v_svc.duration_min),
      v_svc.price,left(p_notes,500),p_key,p_salon,p_branch)
    on conflict(customer_id,idempotency_key) where idempotency_key is not null do nothing
    returning id into v_id;
  exception when exclusion_violation then raise exception 'slot_unavailable';
  end;
  if v_id is null and p_key is not null then
    select id into v_id from public.appointments
    where salon_id=p_salon and customer_id=p_customer and idempotency_key=p_key;
    if v_id is not null then return v_id; end if;
  end if;
  if v_id is null then raise exception 'slot_unavailable'; end if;
  insert into public.notifications(user_id,salon_id,title,body)
  values(p_customer,p_salon,'Booking received',v_svc.name||' on '||to_char(p_start at time zone 'Africa/Nairobi','DD Mon YYYY HH24:MI')),
        (p_staff,p_salon,'New appointment',v_svc.name||' on '||to_char(p_start at time zone 'Africa/Nairobi','DD Mon YYYY HH24:MI'));
  insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id)
  values(p_customer,p_salon,'booking.create','appointment',v_id::text);
  return v_id;
end;
$fn$;

create or replace function public.set_appointment_status_for_salon(
  p_actor uuid,p_salon uuid,p_id uuid,p_status text
) returns void language plpgsql security definer set search_path=public as $fn$
declare a public.appointments%rowtype; m_role text; is_customer boolean;
begin
  select role into m_role from public.salon_memberships
  where salon_id=p_salon and user_id=p_actor and active;
  select exists(select 1 from public.salon_customers
    where salon_id=p_salon and customer_id=p_actor) into is_customer;
  if not exists(select 1 from public.profiles
    where id=p_actor and suspended_at is null and deleted_at is null) then raise exception 'forbidden'; end if;
  select * into a from public.appointments
  where id=p_id and salon_id=p_salon for update;
  if not found then raise exception 'not_found'; end if;
  if is_customer and m_role is null then
    if a.customer_id<>p_actor or p_status<>'cancelled' then raise exception 'forbidden'; end if;
    if a.starts_at<now()+make_interval(hours=>public.setting_int_for_salon(p_salon,'cancel_hours',2)) then raise exception 'too_late_to_cancel'; end if;
  elsif m_role='staff' then
    if a.staff_id<>p_actor then raise exception 'forbidden'; end if;
  elsif m_role not in ('owner','admin','manager') then
    raise exception 'forbidden';
  end if;
  if not ((a.status='pending' and p_status in ('confirmed','cancelled'))
       or (a.status='confirmed' and p_status in ('completed','no_show','cancelled'))) then
    raise exception 'invalid_transition';
  end if;
  if p_status in ('completed','no_show') and a.starts_at>now() then raise exception 'too_early'; end if;
  update public.appointments set status=p_status,updated_at=now()
  where id=p_id and salon_id=p_salon;
  insert into public.notifications(user_id,salon_id,title,body)
  values(a.customer_id,p_salon,'Appointment '||replace(p_status,'_',' '),
    'Your appointment status is now '||replace(p_status,'_',' ')||'.');
  insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id,meta)
  values(p_actor,p_salon,'appointment.'||p_status,'appointment',p_id::text,jsonb_build_object('from',a.status));
end;
$fn$;

create or replace function public.manage_staff_for_salon(
  p_actor uuid,p_salon uuid,p_staff uuid,p_active boolean,p_services uuid[],p_hours jsonb
) returns void language plpgsql security definer set search_path=public as $fn$
declare h jsonb; wd int; st time; en time; seen int[]:='{}'; v_branch uuid;
begin
  if not public.has_salon_membership(p_actor,p_salon,array['owner','admin','manager']) then raise exception 'forbidden'; end if;
  select branch_id into v_branch from public.staff_profiles
  where salon_id=p_salon and user_id=p_staff for update;
  if not found then raise exception 'not_found'; end if;
  if exists(select 1 from unnest(coalesce(p_services,'{}'::uuid[])) s
    where not exists(select 1 from public.salon_services x where x.id=s and x.salon_id=p_salon and x.deleted_at is null)) then
    raise exception 'unknown_service';
  end if;
  for h in select * from jsonb_array_elements(coalesce(p_hours,'[]'::jsonb)) loop
    wd:=(h->>'weekday')::int; st:=(h->>'start')::time; en:=(h->>'end')::time;
    if wd<0 or wd>6 or en<=st or wd=any(seen) then raise exception 'invalid_hours'; end if;
    seen:=seen||wd;
  end loop;
  update public.staff_profiles set active=p_active
  where salon_id=p_salon and user_id=p_staff;
  delete from public.staff_services where salon_id=p_salon and staff_id=p_staff;
  insert into public.staff_services(salon_id,staff_id,service_id)
    select p_salon,p_staff,s from unnest(coalesce(p_services,'{}'::uuid[])) s;
  delete from public.staff_hours where salon_id=p_salon and staff_id=p_staff;
  insert into public.staff_hours(salon_id,branch_id,staff_id,weekday,start_time,end_time)
    select p_salon,v_branch,p_staff,(e->>'weekday')::int,(e->>'start')::time,(e->>'end')::time
    from jsonb_array_elements(coalesce(p_hours,'[]'::jsonb)) e;
  insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id,meta)
  values(p_actor,p_salon,'staff.update','staff',p_staff::text,
    jsonb_build_object('active',p_active,'services',coalesce(array_length(p_services,1),0),'hours',coalesce(jsonb_array_length(p_hours),0)));
end;
$fn$;

create or replace function public.save_salon_settings(
  p_actor uuid,p_salon uuid,p_values jsonb
) returns void language plpgsql security definer set search_path=public as $fn$
declare k text; v text;
begin
  if not public.has_salon_membership(p_actor,p_salon,array['owner','admin']) then raise exception 'forbidden'; end if;
  for k,v in select key,value from jsonb_each_text(p_values) loop
    if k not in ('salon_name','salon_phone','salon_address','opening_hours','lead_minutes','cancel_hours') then raise exception 'invalid_setting'; end if;
    if k='lead_minutes' and not(v ~ '^[0-9]+$' and v::int between 0 and 1440) then raise exception 'invalid_setting'; end if;
    if k='cancel_hours' and not(v ~ '^[0-9]+$' and v::int between 0 and 72) then raise exception 'invalid_setting'; end if;
    if k in ('salon_name','salon_phone','salon_address') and length(v)>120 then raise exception 'invalid_setting'; end if;
    if k='opening_hours' and length(v)>200 then raise exception 'invalid_setting'; end if;
    insert into public.salon_settings(salon_id,key,value,updated_by)
    values(p_salon,k,v,p_actor)
    on conflict(salon_id,key) do update set value=excluded.value,updated_at=now(),updated_by=p_actor;
  end loop;
  insert into public.audit_logs(actor_id,salon_id,action,entity,meta)
  values(p_actor,p_salon,'settings.update','settings',p_values);
end;
$fn$;

create or replace function public.dashboard_metrics_for_salon(p_actor uuid,p_salon uuid,p_now timestamptz default now())
returns jsonb language plpgsql stable security definer set search_path=public as $fn$
declare
  tz constant text:='Africa/Nairobi';
  today_start timestamptz:=date_trunc('day',p_now at time zone tz) at time zone tz;
  month_start timestamptz:=date_trunc('month',p_now at time zone tz) at time zone tz;
  next_month_start timestamptz:=(date_trunc('month',p_now at time zone tz)+interval '1 month') at time zone tz;
  prev_start timestamptz:=(date_trunc('month',p_now at time zone tz)-interval '1 month') at time zone tz;
begin
 if not public.has_salon_membership(p_actor,p_salon,array['owner','admin','manager']) then raise exception 'forbidden'; end if;
 return jsonb_build_object(
  'today',(select count(*) from public.appointments where salon_id=p_salon and starts_at>=today_start and starts_at<today_start+interval '1 day' and status in ('pending','confirmed','completed')),
  'pending',(select count(*) from public.appointments where salon_id=p_salon and status='pending' and starts_at>=p_now),
  'month',jsonb_build_object(
    'bookings',(select count(*) from public.appointments where salon_id=p_salon and starts_at>=month_start and starts_at<next_month_start and created_at<next_month_start and status<>'cancelled'),
    'completed',(select count(*) from public.appointments where salon_id=p_salon and starts_at>=month_start and starts_at<=p_now and status='completed'),
    'revenue',(select coalesce(sum(price),0) from public.appointments where salon_id=p_salon and starts_at>=month_start and starts_at<=p_now and status='completed'),
    'no_shows',(select count(*) from public.appointments where salon_id=p_salon and starts_at>=month_start and starts_at<=p_now and status='no_show'),
    'cancelled',(select count(*) from public.appointments where salon_id=p_salon and created_at>=month_start and created_at<next_month_start and status='cancelled')),
  'prev_month',jsonb_build_object(
    'completed',(select count(*) from public.appointments where salon_id=p_salon and starts_at>=prev_start and starts_at<month_start and status='completed'),
    'revenue',(select coalesce(sum(price),0) from public.appointments where salon_id=p_salon and starts_at>=prev_start and starts_at<month_start and status='completed')),
  'customers',jsonb_build_object(
    'total',(select count(*) from public.salon_customers where salon_id=p_salon and active),
    'new_month',(select count(*) from public.salon_customers sc join public.profiles p on p.id=sc.customer_id where sc.salon_id=p_salon and sc.active and p.created_at>=month_start and p.created_at<next_month_start),
    'active_90d',(select count(distinct customer_id) from public.appointments where salon_id=p_salon and status in ('pending','confirmed','completed') and starts_at>=p_now-interval '90 days'),
    'with_completed',(select count(distinct customer_id) from public.appointments where salon_id=p_salon and status='completed'),
    'repeat',(select count(*) from (select customer_id from public.appointments where salon_id=p_salon and status='completed' group by customer_id having count(*)>=2) x)),
  'daily',(select coalesce(jsonb_agg(jsonb_build_object('day',dd::text,'bookings',coalesce(b.n,0),'revenue',coalesce(b.rev,0)) order by dd),'[]'::jsonb)
    from (select ((p_now at time zone tz)::date-i) dd from generate_series(0,13) i) days
    left join lateral (select count(*) filter(where a.status<>'cancelled') n,
      coalesce(sum(a.price) filter(where a.status='completed'),0) rev
      from public.appointments a where a.salon_id=p_salon and (a.starts_at at time zone tz)::date=days.dd) b on true),
  'staff',(select coalesce(jsonb_agg(jsonb_build_object('id',sp.user_id,'name',pr.full_name,'active',sp.active,
      'completed',coalesce(m.completed,0),'revenue',coalesce(m.revenue,0),'no_shows',coalesce(m.no_shows,0)) order by coalesce(m.revenue,0) desc),'[]'::jsonb)
    from public.staff_profiles sp join public.profiles pr on pr.id=sp.user_id
    left join lateral (select count(*) filter(where status='completed') completed,
      coalesce(sum(price) filter(where status='completed'),0) revenue,
      count(*) filter(where status='no_show') no_shows from public.appointments a
      where a.salon_id=p_salon and a.staff_id=sp.user_id and a.starts_at>=month_start and a.starts_at<=p_now) m on true
    where sp.salon_id=p_salon)
 );
end;
$fn$;
revoke all on function public.dashboard_metrics_for_salon(uuid,uuid,timestamptz) from public,anon,authenticated;
grant execute on function public.dashboard_metrics_for_salon(uuid,uuid,timestamptz) to service_role;

revoke all on function public.setting_int_for_salon(uuid,text,integer) from public,anon,authenticated;
grant execute on function public.setting_int_for_salon(uuid,text,integer) to service_role;
revoke all on function public.get_slots_for_salon(uuid,uuid,uuid,uuid,date) from public,anon,authenticated;
revoke all on function public.book_appointment_for_salon(uuid,uuid,uuid,uuid,uuid,timestamptz,text,text) from public,anon,authenticated;
revoke all on function public.set_appointment_status_for_salon(uuid,uuid,uuid,text) from public,anon,authenticated;
revoke all on function public.manage_staff_for_salon(uuid,uuid,uuid,boolean,uuid[],jsonb) from public,anon,authenticated;
revoke all on function public.save_salon_settings(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.get_slots_for_salon(uuid,uuid,uuid,uuid,date) to service_role;
grant execute on function public.book_appointment_for_salon(uuid,uuid,uuid,uuid,uuid,timestamptz,text,text) to service_role;
grant execute on function public.set_appointment_status_for_salon(uuid,uuid,uuid,text) to service_role;
grant execute on function public.manage_staff_for_salon(uuid,uuid,uuid,boolean,uuid[],jsonb) to service_role;
grant execute on function public.save_salon_settings(uuid,uuid,jsonb) to service_role;

commit;
),p_default);
$fn$;

create or replace function public.get_slots_for_salon(
  p_salon uuid, p_branch uuid, p_service uuid, p_staff uuid, p_date date
) returns table(slot timestamptz)
language sql stable security definer set search_path=public as $fn$
  with svc as (
    select duration_min from public.salon_services
    where id=p_service and salon_id=p_salon and active and deleted_at is null
  ), hrs as (
    select (p_date+h.start_time) at time zone 'Africa/Nairobi' s,
           (p_date+h.end_time) at time zone 'Africa/Nairobi' e
    from public.staff_hours h
    join public.staff_profiles sp on sp.user_id=h.staff_id and sp.salon_id=h.salon_id and sp.active
    join public.staff_services ss on ss.salon_id=h.salon_id and ss.staff_id=h.staff_id and ss.service_id=p_service
    where h.salon_id=p_salon and h.branch_id=p_branch and h.staff_id=p_staff
      and h.weekday=extract(dow from p_date)::int
      and sp.branch_id=p_branch
  ), grid as (
    select g slot,g+make_interval(mins=>(select duration_min from svc)) slot_end,hrs.e
    from hrs,generate_series(hrs.s,hrs.e,interval '30 minutes') g
    where exists(select 1 from svc)
  )
  select grid.slot from grid
  where grid.slot_end<=grid.e
    and grid.slot>now()+make_interval(mins=>public.setting_int('lead_minutes',60))
    and not exists(
      select 1 from public.appointments a
      where a.salon_id=p_salon and a.branch_id=p_branch and a.staff_id=p_staff
        and a.status in ('pending','confirmed')
        and tstzrange(a.starts_at,a.ends_at)&&tstzrange(grid.slot,grid.slot_end)
    )
  order by grid.slot;
$fn$;

create or replace function public.book_appointment_for_salon(
  p_salon uuid,p_branch uuid,p_customer uuid,p_service uuid,p_staff uuid,
  p_start timestamptz,p_notes text,p_key text
) returns uuid
language plpgsql security definer set search_path=public as $fn$
declare v_svc public.salon_services%rowtype; v_id uuid;
begin
  if not exists(select 1 from public.salon_customers
    where salon_id=p_salon and customer_id=p_customer and active) then raise exception 'forbidden'; end if;
  if p_key is not null then
    select id into v_id from public.appointments
    where salon_id=p_salon and customer_id=p_customer and idempotency_key=p_key;
    if found then return v_id; end if;
  end if;
  select * into v_svc from public.salon_services
  where id=p_service and salon_id=p_salon and active and deleted_at is null;
  if not found then raise exception 'service_unavailable'; end if;
  if not exists(select 1 from public.staff_profiles
    where salon_id=p_salon and branch_id=p_branch and user_id=p_staff and active) then
    raise exception 'service_unavailable';
  end if;
  if not exists(select 1 from public.get_slots_for_salon(p_salon,p_branch,p_service,p_staff,
    (p_start at time zone 'Africa/Nairobi')::date) s where s.slot=p_start) then
    raise exception 'slot_unavailable';
  end if;
  begin
    insert into public.appointments(customer_id,staff_id,service_id,starts_at,ends_at,price,notes,idempotency_key,salon_id,branch_id)
    values(p_customer,p_staff,p_service,p_start,p_start+make_interval(mins=>v_svc.duration_min),
      v_svc.price,left(p_notes,500),p_key,p_salon,p_branch)
    on conflict(customer_id,idempotency_key) where idempotency_key is not null do nothing
    returning id into v_id;
  exception when exclusion_violation then raise exception 'slot_unavailable';
  end;
  if v_id is null and p_key is not null then
    select id into v_id from public.appointments
    where salon_id=p_salon and customer_id=p_customer and idempotency_key=p_key;
    if v_id is not null then return v_id; end if;
  end if;
  if v_id is null then raise exception 'slot_unavailable'; end if;
  insert into public.notifications(user_id,salon_id,title,body)
  values(p_customer,p_salon,'Booking received',v_svc.name||' on '||to_char(p_start at time zone 'Africa/Nairobi','DD Mon YYYY HH24:MI')),
        (p_staff,p_salon,'New appointment',v_svc.name||' on '||to_char(p_start at time zone 'Africa/Nairobi','DD Mon YYYY HH24:MI'));
  insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id)
  values(p_customer,p_salon,'booking.create','appointment',v_id::text);
  return v_id;
end;
$fn$;

create or replace function public.set_appointment_status_for_salon(
  p_actor uuid,p_salon uuid,p_id uuid,p_status text
) returns void language plpgsql security definer set search_path=public as $fn$
declare a public.appointments%rowtype; m_role text; is_customer boolean;
begin
  select role into m_role from public.salon_memberships
  where salon_id=p_salon and user_id=p_actor and active;
  select exists(select 1 from public.salon_customers
    where salon_id=p_salon and customer_id=p_actor) into is_customer;
  if not exists(select 1 from public.profiles
    where id=p_actor and suspended_at is null and deleted_at is null) then raise exception 'forbidden'; end if;
  select * into a from public.appointments
  where id=p_id and salon_id=p_salon for update;
  if not found then raise exception 'not_found'; end if;
  if is_customer and m_role is null then
    if a.customer_id<>p_actor or p_status<>'cancelled' then raise exception 'forbidden'; end if;
    if a.starts_at<now()+make_interval(hours=>public.setting_int('cancel_hours',2)) then raise exception 'too_late_to_cancel'; end if;
  elsif m_role='staff' then
    if a.staff_id<>p_actor then raise exception 'forbidden'; end if;
  elsif m_role not in ('owner','admin','manager') then
    raise exception 'forbidden';
  end if;
  if not ((a.status='pending' and p_status in ('confirmed','cancelled'))
       or (a.status='confirmed' and p_status in ('completed','no_show','cancelled'))) then
    raise exception 'invalid_transition';
  end if;
  if p_status in ('completed','no_show') and a.starts_at>now() then raise exception 'too_early'; end if;
  update public.appointments set status=p_status,updated_at=now()
  where id=p_id and salon_id=p_salon;
  insert into public.notifications(user_id,salon_id,title,body)
  values(a.customer_id,p_salon,'Appointment '||replace(p_status,'_',' '),
    'Your appointment status is now '||replace(p_status,'_',' ')||'.');
  insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id,meta)
  values(p_actor,p_salon,'appointment.'||p_status,'appointment',p_id::text,jsonb_build_object('from',a.status));
end;
$fn$;

create or replace function public.manage_staff_for_salon(
  p_actor uuid,p_salon uuid,p_staff uuid,p_active boolean,p_services uuid[],p_hours jsonb
) returns void language plpgsql security definer set search_path=public as $fn$
declare h jsonb; wd int; st time; en time; seen int[]:='{}'; v_branch uuid;
begin
  if not public.has_salon_membership(p_actor,p_salon,array['owner','admin','manager']) then raise exception 'forbidden'; end if;
  select branch_id into v_branch from public.staff_profiles
  where salon_id=p_salon and user_id=p_staff for update;
  if not found then raise exception 'not_found'; end if;
  if exists(select 1 from unnest(coalesce(p_services,'{}'::uuid[])) s
    where not exists(select 1 from public.salon_services x where x.id=s and x.salon_id=p_salon and x.deleted_at is null)) then
    raise exception 'unknown_service';
  end if;
  for h in select * from jsonb_array_elements(coalesce(p_hours,'[]'::jsonb)) loop
    wd:=(h->>'weekday')::int; st:=(h->>'start')::time; en:=(h->>'end')::time;
    if wd<0 or wd>6 or en<=st or wd=any(seen) then raise exception 'invalid_hours'; end if;
    seen:=seen||wd;
  end loop;
  update public.staff_profiles set active=p_active
  where salon_id=p_salon and user_id=p_staff;
  delete from public.staff_services where salon_id=p_salon and staff_id=p_staff;
  insert into public.staff_services(salon_id,staff_id,service_id)
    select p_salon,p_staff,s from unnest(coalesce(p_services,'{}'::uuid[])) s;
  delete from public.staff_hours where salon_id=p_salon and staff_id=p_staff;
  insert into public.staff_hours(salon_id,branch_id,staff_id,weekday,start_time,end_time)
    select p_salon,v_branch,p_staff,(e->>'weekday')::int,(e->>'start')::time,(e->>'end')::time
    from jsonb_array_elements(coalesce(p_hours,'[]'::jsonb)) e;
  insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id,meta)
  values(p_actor,p_salon,'staff.update','staff',p_staff::text,
    jsonb_build_object('active',p_active,'services',coalesce(array_length(p_services,1),0),'hours',coalesce(jsonb_array_length(p_hours),0)));
end;
$fn$;

create or replace function public.save_salon_settings(
  p_actor uuid,p_salon uuid,p_values jsonb
) returns void language plpgsql security definer set search_path=public as $fn$
declare k text; v text;
begin
  if not public.has_salon_membership(p_actor,p_salon,array['owner','admin']) then raise exception 'forbidden'; end if;
  for k,v in select key,value from jsonb_each_text(p_values) loop
    if k not in ('salon_name','salon_phone','salon_address','opening_hours','lead_minutes','cancel_hours') then raise exception 'invalid_setting'; end if;
    if k='lead_minutes' and not(v ~ '^[0-9]+$' and v::int between 0 and 1440) then raise exception 'invalid_setting'; end if;
    if k='cancel_hours' and not(v ~ '^[0-9]+$' and v::int between 0 and 72) then raise exception 'invalid_setting'; end if;
    if k in ('salon_name','salon_phone','salon_address') and length(v)>120 then raise exception 'invalid_setting'; end if;
    if k='opening_hours' and length(v)>200 then raise exception 'invalid_setting'; end if;
    insert into public.salon_settings(salon_id,key,value,updated_by)
    values(p_salon,k,v,p_actor)
    on conflict(salon_id,key) do update set value=excluded.value,updated_at=now(),updated_by=p_actor;
  end loop;
  insert into public.audit_logs(actor_id,salon_id,action,entity,meta)
  values(p_actor,p_salon,'settings.update','settings',p_values);
end;
$fn$;

revoke all on function public.get_slots_for_salon(uuid,uuid,uuid,uuid,date) from public,anon,authenticated;
revoke all on function public.book_appointment_for_salon(uuid,uuid,uuid,uuid,uuid,timestamptz,text,text) from public,anon,authenticated;
revoke all on function public.set_appointment_status_for_salon(uuid,uuid,uuid,text) from public,anon,authenticated;
revoke all on function public.manage_staff_for_salon(uuid,uuid,uuid,boolean,uuid[],jsonb) from public,anon,authenticated;
revoke all on function public.save_salon_settings(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.get_slots_for_salon(uuid,uuid,uuid,uuid,date) to service_role;
grant execute on function public.book_appointment_for_salon(uuid,uuid,uuid,uuid,uuid,timestamptz,text,text) to service_role;
grant execute on function public.set_appointment_status_for_salon(uuid,uuid,uuid,text) to service_role;
grant execute on function public.manage_staff_for_salon(uuid,uuid,uuid,boolean,uuid[],jsonb) to service_role;
grant execute on function public.save_salon_settings(uuid,uuid,jsonb) to service_role;

commit;
