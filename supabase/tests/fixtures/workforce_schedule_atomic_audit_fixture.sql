-- Disposable PostgreSQL schema for workforce schedule RPC acceptance.
create extension if not exists btree_gist;
create role anon nologin;
create role authenticated nologin;
create role service_role nologin;

create table public.profiles (
  id uuid primary key,
  suspended_at timestamptz,
  deleted_at timestamptz
);
create table public.salons (id uuid primary key, active boolean not null default true);
create table public.salon_memberships (
  salon_id uuid not null,
  user_id uuid not null,
  role text not null,
  active boolean not null default true,
  primary key (salon_id,user_id)
);
create table public.salon_branches (
  id uuid primary key,
  salon_id uuid not null,
  active boolean not null default true,
  unique (salon_id,id)
);
create table public.salon_branch_assignments (
  salon_id uuid not null,
  branch_id uuid not null,
  user_id uuid not null,
  active boolean not null default true,
  primary key (salon_id,branch_id,user_id)
);
create table public.workforce_schedules (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null,
  branch_id uuid not null,
  user_id uuid not null,
  weekday smallint not null check (weekday between 0 and 6),
  start_time time not null,
  end_time time not null check (end_time>start_time),
  assigned_by uuid not null,
  created_at timestamptz not null default now(),
  exclude using gist (
    salon_id with =, user_id with =, weekday with =,
    tsrange(('2000-01-01'::date + start_time), ('2000-01-01'::date + end_time), '[)') with &&
  )
);
grant select on public.workforce_schedules to service_role;

create table public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid not null,
  salon_id uuid not null,
  action text not null,
  entity text not null,
  entity_id text not null,
  meta jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

grant select on public.audit_logs to service_role;

insert into public.salons(id) values
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),
 ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
insert into public.profiles(id) values
 ('11111111-1111-4111-8111-111111111111'),
 ('22222222-2222-4222-8222-222222222222'),
 ('33333333-3333-4333-8333-333333333333'),
 ('44444444-4444-4444-8444-444444444444'),
 ('55555555-5555-4555-8555-555555555555');
update public.profiles set suspended_at=now() where id='55555555-5555-4555-8555-555555555555';
insert into public.salon_memberships(salon_id,user_id,role) values
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','11111111-1111-4111-8111-111111111111','admin'),
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','22222222-2222-4222-8222-222222222222','manager'),
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','33333333-3333-4333-8333-333333333333','receptionist'),
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','55555555-5555-4555-8555-555555555555','admin'),
 ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','44444444-4444-4444-8444-444444444444','manager');
insert into public.salon_branches(id,salon_id) values
 ('aaaaaaaa-0000-4000-8000-000000000001','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),
 ('bbbbbbbb-0000-4000-8000-000000000001','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
insert into public.salon_branch_assignments(salon_id,branch_id,user_id) values
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','aaaaaaaa-0000-4000-8000-000000000001','22222222-2222-4222-8222-222222222222'),
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','aaaaaaaa-0000-4000-8000-000000000001','33333333-3333-4333-8333-333333333333'),
 ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','bbbbbbbb-0000-4000-8000-000000000001','44444444-4444-4444-8444-444444444444');
insert into public.workforce_schedules(id,salon_id,branch_id,user_id,weekday,start_time,end_time,assigned_by) values
 ('bbbbbbbb-1111-4111-8111-111111111111','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  'bbbbbbbb-0000-4000-8000-000000000001','44444444-4444-4444-8444-444444444444',2,'09:00','17:00',
  '44444444-4444-4444-8444-444444444444');
