-- 0008: additive salon/branch tenancy foundation and Phase 1 correctness fixes.
-- Existing rows are backfilled into one default salon and its primary branch.
-- The application remains single-salon until every API query is membership-scoped.
begin;

create table public.salons (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 120),
  slug text not null unique,
  currency char(3) not null default 'KES',
  timezone text not null default 'Africa/Nairobi',
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.salon_branches (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete restrict,
  name text not null check (length(trim(name)) between 1 and 120),
  code text not null,
  address text,
  phone text,
  timezone text not null default 'Africa/Nairobi',
  active boolean not null default true,
  is_primary boolean not null default false,
  created_at timestamptz not null default now(),
  unique (salon_id, id),
  unique (salon_id, code)
);
create unique index salon_one_primary_branch on public.salon_branches(salon_id) where is_primary;

create table public.salon_memberships (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null check (role in ('owner','admin','manager','staff')),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (salon_id, user_id)
);
create index salon_memberships_user_active on public.salon_memberships(user_id, active);

create table public.salon_customers (
  salon_id uuid not null references public.salons(id) on delete cascade,
  customer_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (salon_id, customer_id)
);

-- One tenant + one primary branch is created for the existing installation.
insert into public.salons(name, slug, currency, timezone)
values ('Lilland Salon', 'lilland-salon', 'KES', 'Africa/Nairobi')
on conflict (slug) do nothing;
insert into public.salon_branches(salon_id, name, code, timezone, active, is_primary)
select id, 'Main Branch', 'MAIN', timezone, true, true
from public.salons where slug = 'lilland-salon'
on conflict (salon_id, code) do nothing;

alter table public.salon_services add column salon_id uuid;
alter table public.salon_services add column branch_id uuid;
alter table public.staff_profiles add column salon_id uuid;
alter table public.staff_profiles add column branch_id uuid;
alter table public.staff_services add column salon_id uuid;
alter table public.staff_hours add column salon_id uuid;
alter table public.staff_hours add column branch_id uuid;
alter table public.appointments add column salon_id uuid;
alter table public.appointments add column branch_id uuid;
alter table public.audit_logs add column salon_id uuid;
alter table public.notifications add column salon_id uuid;
alter table public.gallery_images add column salon_id uuid;

update public.salon_services set salon_id = (select id from public.salons where slug='lilland-salon');
update public.staff_profiles set salon_id = (select id from public.salons where slug='lilland-salon'),
  branch_id = (select id from public.salon_branches where salon_id=(select id from public.salons where slug='lilland-salon') and is_primary);
update public.staff_services ss set salon_id = sp.salon_id
from public.staff_profiles sp where sp.user_id = ss.staff_id;
update public.staff_hours sh set salon_id = sp.salon_id,
  branch_id = (select id from public.salon_branches where salon_id=sp.salon_id and is_primary)
from public.staff_profiles sp where sp.user_id = sh.staff_id;
update public.appointments a set salon_id = (select id from public.salons where slug='lilland-salon'),
  branch_id = (select id from public.salon_branches where salon_id=(select id from public.salons where slug='lilland-salon') and is_primary);
update public.audit_logs set salon_id = (select id from public.salons where slug='lilland-salon');
update public.notifications set salon_id = (select id from public.salons where slug='lilland-salon');
update public.gallery_images set salon_id = (select id from public.salons where slug='lilland-salon');

alter table public.salon_services alter column salon_id set not null;
alter table public.staff_profiles alter column salon_id set not null;
alter table public.staff_services alter column salon_id set not null;
alter table public.staff_hours alter column salon_id set not null;
alter table public.appointments alter column salon_id set not null;
alter table public.appointments alter column branch_id set not null;
alter table public.gallery_images alter column salon_id set not null;

alter table public.salon_services add constraint salon_services_salon_fk foreign key(salon_id) references public.salons(id);
alter table public.salon_services add constraint salon_services_salon_id_id_uq unique(salon_id,id);
alter table public.staff_profiles add constraint staff_profiles_salon_fk foreign key(salon_id) references public.salons(id);
alter table public.staff_profiles add constraint staff_profiles_salon_user_uq unique(salon_id,user_id);
alter table public.staff_profiles add constraint staff_profiles_branch_fk foreign key(salon_id,branch_id) references public.salon_branches(salon_id,id);
alter table public.staff_services add constraint staff_services_staff_tenant_fk foreign key(salon_id,staff_id) references public.staff_profiles(salon_id,user_id);
alter table public.staff_services add constraint staff_services_service_tenant_fk foreign key(salon_id,service_id) references public.salon_services(salon_id,id);
alter table public.staff_hours add constraint staff_hours_staff_tenant_fk foreign key(salon_id,staff_id) references public.staff_profiles(salon_id,user_id);
alter table public.appointments add constraint appointments_staff_tenant_fk foreign key(salon_id,staff_id) references public.staff_profiles(salon_id,user_id);
alter table public.appointments add constraint appointments_service_tenant_fk foreign key(salon_id,service_id) references public.salon_services(salon_id,id);
alter table public.staff_services add constraint staff_services_salon_fk foreign key(salon_id) references public.salons(id);
alter table public.staff_hours add constraint staff_hours_salon_fk foreign key(salon_id) references public.salons(id);
alter table public.staff_hours add constraint staff_hours_branch_fk foreign key(salon_id,branch_id) references public.salon_branches(salon_id,id);
alter table public.appointments add constraint appointments_salon_fk foreign key(salon_id) references public.salons(id);
alter table public.appointments add constraint appointments_branch_fk foreign key(salon_id,branch_id) references public.salon_branches(salon_id,id);
alter table public.gallery_images add constraint gallery_images_salon_fk foreign key(salon_id) references public.salons(id);

create index salon_services_tenant_active on public.salon_services(salon_id,active) where deleted_at is null;
create index staff_profiles_tenant_active on public.staff_profiles(salon_id,active);
create index staff_hours_tenant_branch on public.staff_hours(salon_id,branch_id,weekday);
create index appointments_tenant_start on public.appointments(salon_id,starts_at desc);
create index appointments_branch_start on public.appointments(branch_id,starts_at);
create index notifications_tenant_user on public.notifications(salon_id,user_id,created_at desc);
create index audit_logs_tenant_created on public.audit_logs(salon_id,created_at desc);

-- Compatibility defaults keep legacy API writes operating against the
-- initial salon while the remaining API routes are migrated to explicit tenant context.
create or replace function public.apply_default_salon_context()
returns trigger language plpgsql set search_path=public as $
declare v_salon uuid; v_branch uuid;
begin
  select id into v_salon from public.salons where slug='lilland-salon';
  select id into v_branch from public.salon_branches where salon_id=v_salon and is_primary;
  if tg_table_name='salon_services' then new.salon_id:=coalesce(new.salon_id,v_salon);
  elsif tg_table_name='staff_profiles' then
    new.salon_id:=coalesce(new.salon_id,v_salon);
    new.branch_id:=coalesce(new.branch_id,v_branch);
  elsif tg_table_name='staff_services' then new.salon_id:=coalesce(new.salon_id,v_salon);
  elsif tg_table_name='staff_hours' then
    new.salon_id:=coalesce(new.salon_id,v_salon);
    new.branch_id:=coalesce(new.branch_id,v_branch);
  elsif tg_table_name='appointments' then
    new.salon_id:=coalesce(new.salon_id,v_salon);
    new.branch_id:=coalesce(new.branch_id,v_branch);
  elsif tg_table_name='gallery_images' then new.salon_id:=coalesce(new.salon_id,v_salon);
  end if;
  return new;
end $;

create trigger salon_services_default_context before insert on public.salon_services
for each row execute function public.apply_default_salon_context();
create trigger staff_profiles_default_context before insert on public.staff_profiles
for each row execute function public.apply_default_salon_context();
create trigger staff_services_default_context before insert on public.staff_services
for each row execute function public.apply_default_salon_context();
create trigger staff_hours_default_context before insert on public.staff_hours
for each row execute function public.apply_default_salon_context();
create trigger appointments_default_context before insert on public.appointments
for each row execute function public.apply_default_salon_context();
create trigger gallery_images_default_context before insert on public.gallery_images
for each row execute function public.apply_default_salon_context();

-- A user can be a member of multiple salons; legacy profile.role remains the
-- platform/legacy role until all authorization checks are migrated to memberships.
insert into public.salon_memberships(salon_id,user_id,role)
select (select id from public.salons where slug='lilland-salon'), id,
  case role when 'admin' then 'owner' when 'manager' then 'manager' when 'staff' then 'staff' else 'staff' end
from public.profiles
where role in ('admin','manager','staff')
on conflict (salon_id,user_id) do nothing;

insert into public.salon_customers(salon_id,customer_id)
select (select id from public.salons where slug='lilland-salon'), id
from public.profiles where role='customer'
on conflict do nothing;

-- Settings become salon-scoped while preserving the existing settings values.
alter table public.salon_settings add column salon_id uuid;
update public.salon_settings set salon_id=(select id from public.salons where slug='lilland-salon');
alter table public.salon_settings alter column salon_id set not null;
alter table public.salon_settings drop constraint salon_settings_pkey;
alter table public.salon_settings add constraint salon_settings_pkey primary key(salon_id,key);
alter table public.salon_settings add constraint salon_settings_salon_fk foreign key(salon_id) references public.salons(id);

-- RLS is enabled on the new tenancy tables. No client policies are added:
-- all current reads/writes remain server-mediated and must authorize membership.
alter table public.salons enable row level security;
alter table public.salon_branches enable row level security;
alter table public.salon_memberships enable row level security;
alter table public.salon_customers enable row level security;
revoke all on public.salons, public.salon_branches, public.salon_memberships, public.salon_customers from anon, authenticated;
grant all on public.salons, public.salon_branches, public.salon_memberships, public.salon_customers to service_role;

-- Explicit helper for server-side membership checks; caller must still supply
-- the authenticated actor ID obtained from verified Supabase claims.
create or replace function public.has_salon_membership(p_user uuid,p_salon uuid,p_roles text[] default null)
returns boolean language sql stable security definer set search_path=public as $$
  select exists (
    select 1 from public.salon_memberships m
    join public.profiles p on p.id=m.user_id
    where m.user_id=p_user and m.salon_id=p_salon and m.active
      and p.suspended_at is null and p.deleted_at is null
      and (p_roles is null or m.role=any(p_roles))
  );
$$;
revoke all on function public.has_salon_membership(uuid,uuid,text[]) from public,anon,authenticated;
grant execute on function public.has_salon_membership(uuid,uuid,text[]) to service_role;

-- Keep this function server-only. Same-key concurrent retries now resolve to
-- the already-created appointment instead of leaking unique_violation.
create or replace function public.book_appointment(
  p_customer uuid,p_service uuid,p_staff uuid,p_start timestamptz,p_notes text,p_key text
) returns uuid language plpgsql security definer set search_path=public as $$
declare
  v_svc public.salon_services%rowtype;
  v_staff public.staff_profiles%rowtype;
  v_id uuid;
  v_salon uuid;
  v_branch uuid;
begin
  if p_key is not null then
    select id into v_id from public.appointments
    where customer_id=p_customer and idempotency_key=p_key;
    if found then return v_id; end if;
  end if;

  select * into v_svc from public.salon_services
  where id=p_service and active and deleted_at is null;
  if not found then raise exception 'service_unavailable'; end if;

  select * into v_staff from public.staff_profiles
  where user_id=p_staff and active and salon_id=v_svc.salon_id;
  if not found then raise exception 'service_unavailable'; end if;

  v_salon := v_svc.salon_id;
  v_branch := coalesce(v_staff.branch_id,
    (select id from public.salon_branches where salon_id=v_salon and is_primary));

  if not exists (
    select 1 from public.get_slots(p_service,p_staff,(p_start at time zone 'Africa/Nairobi')::date) s
    where s.slot=p_start
  ) then raise exception 'slot_unavailable'; end if;

  begin
    insert into public.appointments(customer_id,staff_id,service_id,starts_at,ends_at,price,notes,idempotency_key,salon_id,branch_id)
    values(p_customer,p_staff,p_service,p_start,p_start+make_interval(mins=>v_svc.duration_min),
      v_svc.price,left(p_notes,500),p_key,v_salon,v_branch)
    on conflict (customer_id,idempotency_key) where idempotency_key is not null do nothing
    returning id into v_id;
  exception when exclusion_violation then
    raise exception 'slot_unavailable';
  end;

  if v_id is null and p_key is not null then
    select id into v_id from public.appointments
    where customer_id=p_customer and idempotency_key=p_key;
    if v_id is not null then return v_id; end if;
  end if;
  if v_id is null then raise exception 'slot_unavailable'; end if;

  insert into public.notifications(user_id,salon_id,title,body)
  values(p_customer,v_salon,'Booking received',v_svc.name || ' on ' || to_char(p_start at time zone 'Africa/Nairobi','DD Mon YYYY HH24:MI')),
        (p_staff,v_salon,'New appointment',v_svc.name || ' on ' || to_char(p_start at time zone 'Africa/Nairobi','DD Mon YYYY HH24:MI'));
  insert into public.audit_logs(actor_id,salon_id,action,entity,entity_id)
  values(p_customer,v_salon,'booking.create','appointment',v_id::text);
  return v_id;
end $$;
revoke all on function public.book_appointment(uuid,uuid,uuid,timestamptz,text,text) from public,anon,authenticated;
grant execute on function public.book_appointment(uuid,uuid,uuid,timestamptz,text,text) to service_role;

-- Settings are keyed by salon after migration 0008. Resolve the actor's
-- active membership instead of writing to a global key namespace.
create or replace function public.save_settings(p_actor uuid,p_values jsonb)
returns void language plpgsql security definer set search_path=public as $
declare v_salon uuid; k text; v text;
begin
  select m.salon_id into v_salon from public.salon_memberships m
  join public.profiles p on p.id=m.user_id
  where m.user_id=p_actor and m.active and m.role in ('owner','admin')
    and p.suspended_at is null and p.deleted_at is null
  order by m.created_at limit 1;
  if v_salon is null then raise exception 'forbidden'; end if;
  for k,v in select key,value from jsonb_each_text(p_values) loop
    if k not in ('salon_name','salon_phone','salon_address','opening_hours','lead_minutes','cancel_hours')
      then raise exception 'invalid_setting'; end if;
    if k='lead_minutes' and not (v ~ '^\\d+
-- calendar month. Exclude future months and use one unambiguous date window.
create or replace function public.dashboard_metrics(p_now timestamptz default now())
returns jsonb language plpgsql stable security definer set search_path=public as $$
declare
  tz constant text:='Africa/Nairobi';
  today_start timestamptz:=date_trunc('day',p_now at time zone tz) at time zone tz;
  month_start timestamptz:=date_trunc('month',p_now at time zone tz) at time zone tz;
  next_month_start timestamptz:=(date_trunc('month',p_now at time zone tz)+interval '1 month') at time zone tz;
  prev_start timestamptz:=(date_trunc('month',p_now at time zone tz)-interval '1 month') at time zone tz;
begin
 return jsonb_build_object(
  'today',(select count(*) from appointments where starts_at>=today_start and starts_at<today_start+interval '1 day' and status in ('pending','confirmed','completed')),
  'pending',(select count(*) from appointments where status='pending' and starts_at>=p_now),
  'month',jsonb_build_object(
    'bookings',(select count(*) from appointments where starts_at>=month_start and starts_at<next_month_start and created_at<next_month_start and status<>'cancelled'),
    'completed',(select count(*) from appointments where starts_at>=month_start and starts_at<=p_now and status='completed'),
    'revenue',(select coalesce(sum(price),0) from appointments where starts_at>=month_start and starts_at<=p_now and status='completed'),
    'no_shows',(select count(*) from appointments where starts_at>=month_start and starts_at<=p_now and status='no_show'),
    'cancelled',(select count(*) from appointments where created_at>=month_start and created_at<next_month_start and status='cancelled')),
  'prev_month',jsonb_build_object(
    'completed',(select count(*) from appointments where starts_at>=prev_start and starts_at<month_start and status='completed'),
    'revenue',(select coalesce(sum(price),0) from appointments where starts_at>=prev_start and starts_at<month_start and status='completed')),
  'customers',jsonb_build_object(
    'total',(select count(*) from profiles where role='customer' and deleted_at is null),
    'new_month',(select count(*) from profiles where role='customer' and deleted_at is null and created_at>=month_start and created_at<next_month_start),
    'active_90d',(select count(distinct customer_id) from appointments where status in ('pending','confirmed','completed') and starts_at>=p_now-interval '90 days'),
    'with_completed',(select count(distinct customer_id) from appointments where status='completed'),
    'repeat',(select count(*) from (select customer_id from appointments where status='completed' group by customer_id having count(*)>=2) x)),
  'daily',(select coalesce(jsonb_agg(jsonb_build_object('day',dd::text,'bookings',coalesce(b.n,0),'revenue',coalesce(b.rev,0)) order by dd),'[]'::jsonb)
    from (select ((p_now at time zone tz)::date-i) dd from generate_series(0,13) i) days
    left join lateral (select count(*) filter(where a.status<>'cancelled') n,
      coalesce(sum(a.price) filter(where a.status='completed'),0) rev
      from appointments a where (a.starts_at at time zone tz)::date=days.dd) b on true),
  'staff',(select coalesce(jsonb_agg(jsonb_build_object('id',sp.user_id,'name',pr.full_name,'active',sp.active,
      'completed',coalesce(m.completed,0),'revenue',coalesce(m.revenue,0),'no_shows',coalesce(m.no_shows,0)) order by coalesce(m.revenue,0) desc),'[]'::jsonb)
    from staff_profiles sp join profiles pr on pr.id=sp.user_id
    left join lateral (select count(*) filter(where status='completed') completed,
      coalesce(sum(price) filter(where status='completed'),0) revenue,
      count(*) filter(where status='no_show') no_shows from appointments a
      where a.staff_id=sp.user_id and a.starts_at>=month_start and a.starts_at<=p_now) m on true)
 );
end $$;
revoke all on function public.dashboard_metrics(timestamptz) from public,anon,authenticated;
grant execute on function public.dashboard_metrics(timestamptz) to service_role;

commit;
 and v::int between 0 and 1440) then raise exception 'invalid_setting'; end if;
    if k='cancel_hours' and not (v ~ '^\\d+
-- calendar month. Exclude future months and use one unambiguous date window.
create or replace function public.dashboard_metrics(p_now timestamptz default now())
returns jsonb language plpgsql stable security definer set search_path=public as $$
declare
  tz constant text:='Africa/Nairobi';
  today_start timestamptz:=date_trunc('day',p_now at time zone tz) at time zone tz;
  month_start timestamptz:=date_trunc('month',p_now at time zone tz) at time zone tz;
  next_month_start timestamptz:=(date_trunc('month',p_now at time zone tz)+interval '1 month') at time zone tz;
  prev_start timestamptz:=(date_trunc('month',p_now at time zone tz)-interval '1 month') at time zone tz;
begin
 return jsonb_build_object(
  'today',(select count(*) from appointments where starts_at>=today_start and starts_at<today_start+interval '1 day' and status in ('pending','confirmed','completed')),
  'pending',(select count(*) from appointments where status='pending' and starts_at>=p_now),
  'month',jsonb_build_object(
    'bookings',(select count(*) from appointments where starts_at>=month_start and starts_at<next_month_start and created_at<next_month_start and status<>'cancelled'),
    'completed',(select count(*) from appointments where starts_at>=month_start and starts_at<=p_now and status='completed'),
    'revenue',(select coalesce(sum(price),0) from appointments where starts_at>=month_start and starts_at<=p_now and status='completed'),
    'no_shows',(select count(*) from appointments where starts_at>=month_start and starts_at<=p_now and status='no_show'),
    'cancelled',(select count(*) from appointments where created_at>=month_start and created_at<next_month_start and status='cancelled')),
  'prev_month',jsonb_build_object(
    'completed',(select count(*) from appointments where starts_at>=prev_start and starts_at<month_start and status='completed'),
    'revenue',(select coalesce(sum(price),0) from appointments where starts_at>=prev_start and starts_at<month_start and status='completed')),
  'customers',jsonb_build_object(
    'total',(select count(*) from profiles where role='customer' and deleted_at is null),
    'new_month',(select count(*) from profiles where role='customer' and deleted_at is null and created_at>=month_start and created_at<next_month_start),
    'active_90d',(select count(distinct customer_id) from appointments where status in ('pending','confirmed','completed') and starts_at>=p_now-interval '90 days'),
    'with_completed',(select count(distinct customer_id) from appointments where status='completed'),
    'repeat',(select count(*) from (select customer_id from appointments where status='completed' group by customer_id having count(*)>=2) x)),
  'daily',(select coalesce(jsonb_agg(jsonb_build_object('day',dd::text,'bookings',coalesce(b.n,0),'revenue',coalesce(b.rev,0)) order by dd),'[]'::jsonb)
    from (select ((p_now at time zone tz)::date-i) dd from generate_series(0,13) i) days
    left join lateral (select count(*) filter(where a.status<>'cancelled') n,
      coalesce(sum(a.price) filter(where a.status='completed'),0) rev
      from appointments a where (a.starts_at at time zone tz)::date=days.dd) b on true),
  'staff',(select coalesce(jsonb_agg(jsonb_build_object('id',sp.user_id,'name',pr.full_name,'active',sp.active,
      'completed',coalesce(m.completed,0),'revenue',coalesce(m.revenue,0),'no_shows',coalesce(m.no_shows,0)) order by coalesce(m.revenue,0) desc),'[]'::jsonb)
    from staff_profiles sp join profiles pr on pr.id=sp.user_id
    left join lateral (select count(*) filter(where status='completed') completed,
      coalesce(sum(price) filter(where status='completed'),0) revenue,
      count(*) filter(where status='no_show') no_shows from appointments a
      where a.staff_id=sp.user_id and a.starts_at>=month_start and a.starts_at<=p_now) m on true)
 );
end $$;
revoke all on function public.dashboard_metrics(timestamptz) from public,anon,authenticated;
grant execute on function public.dashboard_metrics(timestamptz) to service_role;

commit;
 and v::int between 0 and 72) then raise exception 'invalid_setting'; end if;
    if k in ('salon_name','salon_phone','salon_address') and length(v)>120 then raise exception 'invalid_setting'; end if;
    if k='opening_hours' and length(v)>200 then raise exception 'invalid_setting'; end if;
    insert into public.salon_settings(salon_id,key,value,updated_by)
    values(v_salon,k,v,p_actor)
    on conflict(salon_id,key) do update set value=excluded.value,updated_at=now(),updated_by=p_actor;
  end loop;
  insert into public.audit_logs(actor_id,salon_id,action,entity,meta)
  values(p_actor,v_salon,'settings.update','settings',p_values);
end $;
revoke all on function public.save_settings(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.save_settings(uuid,jsonb) to service_role;

-- Dashboard bookings means appointments scheduled in the current Nairobi
-- calendar month. Exclude future months and use one unambiguous date window.
create or replace function public.dashboard_metrics(p_now timestamptz default now())
returns jsonb language plpgsql stable security definer set search_path=public as $$
declare
  tz constant text:='Africa/Nairobi';
  today_start timestamptz:=date_trunc('day',p_now at time zone tz) at time zone tz;
  month_start timestamptz:=date_trunc('month',p_now at time zone tz) at time zone tz;
  next_month_start timestamptz:=(date_trunc('month',p_now at time zone tz)+interval '1 month') at time zone tz;
  prev_start timestamptz:=(date_trunc('month',p_now at time zone tz)-interval '1 month') at time zone tz;
begin
 return jsonb_build_object(
  'today',(select count(*) from appointments where starts_at>=today_start and starts_at<today_start+interval '1 day' and status in ('pending','confirmed','completed')),
  'pending',(select count(*) from appointments where status='pending' and starts_at>=p_now),
  'month',jsonb_build_object(
    'bookings',(select count(*) from appointments where starts_at>=month_start and starts_at<next_month_start and created_at<next_month_start and status<>'cancelled'),
    'completed',(select count(*) from appointments where starts_at>=month_start and starts_at<=p_now and status='completed'),
    'revenue',(select coalesce(sum(price),0) from appointments where starts_at>=month_start and starts_at<=p_now and status='completed'),
    'no_shows',(select count(*) from appointments where starts_at>=month_start and starts_at<=p_now and status='no_show'),
    'cancelled',(select count(*) from appointments where created_at>=month_start and created_at<next_month_start and status='cancelled')),
  'prev_month',jsonb_build_object(
    'completed',(select count(*) from appointments where starts_at>=prev_start and starts_at<month_start and status='completed'),
    'revenue',(select coalesce(sum(price),0) from appointments where starts_at>=prev_start and starts_at<month_start and status='completed')),
  'customers',jsonb_build_object(
    'total',(select count(*) from profiles where role='customer' and deleted_at is null),
    'new_month',(select count(*) from profiles where role='customer' and deleted_at is null and created_at>=month_start and created_at<next_month_start),
    'active_90d',(select count(distinct customer_id) from appointments where status in ('pending','confirmed','completed') and starts_at>=p_now-interval '90 days'),
    'with_completed',(select count(distinct customer_id) from appointments where status='completed'),
    'repeat',(select count(*) from (select customer_id from appointments where status='completed' group by customer_id having count(*)>=2) x)),
  'daily',(select coalesce(jsonb_agg(jsonb_build_object('day',dd::text,'bookings',coalesce(b.n,0),'revenue',coalesce(b.rev,0)) order by dd),'[]'::jsonb)
    from (select ((p_now at time zone tz)::date-i) dd from generate_series(0,13) i) days
    left join lateral (select count(*) filter(where a.status<>'cancelled') n,
      coalesce(sum(a.price) filter(where a.status='completed'),0) rev
      from appointments a where (a.starts_at at time zone tz)::date=days.dd) b on true),
  'staff',(select coalesce(jsonb_agg(jsonb_build_object('id',sp.user_id,'name',pr.full_name,'active',sp.active,
      'completed',coalesce(m.completed,0),'revenue',coalesce(m.revenue,0),'no_shows',coalesce(m.no_shows,0)) order by coalesce(m.revenue,0) desc),'[]'::jsonb)
    from staff_profiles sp join profiles pr on pr.id=sp.user_id
    left join lateral (select count(*) filter(where status='completed') completed,
      coalesce(sum(price) filter(where status='completed'),0) revenue,
      count(*) filter(where status='no_show') no_shows from appointments a
      where a.staff_id=sp.user_id and a.starts_at>=month_start and a.starts_at<=p_now) m on true)
 );
end $$;
revoke all on function public.dashboard_metrics(timestamptz) from public,anon,authenticated;
grant execute on function public.dashboard_metrics(timestamptz) to service_role;

commit;
