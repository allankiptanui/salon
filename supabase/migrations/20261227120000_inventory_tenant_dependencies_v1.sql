-- Inventory tenant dependency foundation.
-- This migration intentionally creates only the tenancy/branch structures
-- required by Inventory. It does not rewrite appointments, services, settings,
-- audit logs, notifications, or any other existing application table.
-- Apply only after reconciling the target database migration ledger and schema.

begin;

create table public.salons (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 120),
  slug text not null unique check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  currency char(3) not null default 'KES',
  timezone text not null default 'Africa/Nairobi',
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.salon_branches (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete restrict,
  name text not null check (length(btrim(name)) between 1 and 120),
  code text not null check (length(btrim(code)) between 1 and 32),
  address text,
  phone text,
  timezone text not null default 'Africa/Nairobi',
  active boolean not null default true,
  is_primary boolean not null default false,
  created_at timestamptz not null default now(),
  constraint salon_branches_salon_id_id_uq unique (salon_id, id),
  constraint salon_branches_salon_code_uq unique (salon_id, code)
);
create unique index salon_branches_one_primary_uq
  on public.salon_branches(salon_id) where is_primary;

create table public.salon_memberships (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null check (role in ('owner','admin','manager','staff')),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  constraint salon_memberships_salon_user_uq unique (salon_id, user_id)
);
create index salon_memberships_user_active_idx
  on public.salon_memberships(user_id, salon_id) where active;

create table public.salon_customers (
  salon_id uuid not null references public.salons(id) on delete cascade,
  customer_id uuid not null references public.profiles(id) on delete cascade,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  primary key (salon_id, customer_id)
);

create table public.salon_branch_assignments (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  branch_id uuid not null,
  user_id uuid not null,
  assigned_by uuid not null references public.profiles(id),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  constraint salon_branch_assignments_salon_branch_user_uq unique (salon_id, branch_id, user_id),
  constraint salon_branch_assignments_branch_fk
    foreign key (salon_id, branch_id)
    references public.salon_branches(salon_id, id) on delete cascade,
  constraint salon_branch_assignments_member_fk
    foreign key (salon_id, user_id)
    references public.salon_memberships(salon_id, user_id) on delete cascade
);
create index salon_branch_assignments_user_active_idx
  on public.salon_branch_assignments(salon_id, user_id, branch_id) where active;

-- Backfill the existing standalone installation into one tenant and one
-- primary branch. Existing application tables and rows are not modified.
insert into public.salons(name, slug, currency, timezone)
values (
  coalesce(nullif(btrim((select value from public.salon_settings where key = 'salon_name' limit 1)), ''), 'Lilland Salon'),
  'lilland-salon',
  'KES',
  'Africa/Nairobi'
);

insert into public.salon_branches(salon_id, name, code, timezone, active, is_primary)
select s.id, 'Main Branch', 'MAIN', s.timezone, true, true
from public.salons s
where s.slug = 'lilland-salon';

insert into public.salon_memberships(salon_id, user_id, role, active)
select s.id, p.id,
       case p.role when 'admin' then 'owner'
                   when 'manager' then 'manager'
                   when 'staff' then 'staff' end,
       p.suspended_at is null and p.deleted_at is null
from public.salons s
cross join public.profiles p
where s.slug = 'lilland-salon'
  and p.role in ('admin','manager','staff')
on conflict (salon_id, user_id) do nothing;

insert into public.salon_customers(salon_id, customer_id, active)
select s.id, p.id, p.suspended_at is null and p.deleted_at is null
from public.salons s
cross join public.profiles p
where s.slug = 'lilland-salon' and p.role = 'customer'
on conflict (salon_id, customer_id) do nothing;

-- Preserve access for existing managers and staff to the only branch that
-- exists at migration time. New assignments must be created by an authorized
-- application workflow; this migration backfill is not a reusable grant API.
insert into public.salon_branch_assignments(salon_id, branch_id, user_id, assigned_by, active)
select m.salon_id, b.id, m.user_id, owner.user_id, m.active
from public.salon_memberships m
join public.salon_branches b
  on b.salon_id = m.salon_id and b.is_primary and b.active
join lateral (
  select owner_membership.user_id
  from public.salon_memberships owner_membership
  where owner_membership.salon_id = m.salon_id
    and owner_membership.role in ('owner','admin')
    and owner_membership.active
  order by owner_membership.created_at, owner_membership.user_id
  limit 1
) owner on true
where m.role in ('manager','staff')
on conflict (salon_id, branch_id, user_id) do nothing;

alter table public.salons enable row level security;
alter table public.salon_branches enable row level security;
alter table public.salon_memberships enable row level security;
alter table public.salon_customers enable row level security;
alter table public.salon_branch_assignments enable row level security;

revoke all on public.salons, public.salon_branches, public.salon_memberships,
  public.salon_customers, public.salon_branch_assignments
  from public, anon, authenticated;

grant all on public.salons, public.salon_branches, public.salon_memberships,
  public.salon_customers, public.salon_branch_assignments
  to service_role;

commit;
