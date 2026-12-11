-- 0015: admin governance queues and multi-branch manager assignments.
begin;

create table if not exists public.salon_branch_assignments (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  branch_id uuid not null,
  user_id uuid not null,
  assigned_by uuid not null references public.profiles(id),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (salon_id, branch_id, user_id),
  constraint salon_branch_assignments_branch_fk
    foreign key (salon_id, branch_id) references public.salon_branches(salon_id, id) on delete cascade,
  constraint salon_branch_assignments_member_fk
    foreign key (salon_id, user_id) references public.salon_memberships(salon_id, user_id) on delete cascade
);
create index if not exists salon_branch_assignments_user_idx
  on public.salon_branch_assignments(salon_id, user_id) where active;

-- Existing managers retain their current primary-branch access during rollout.
insert into public.salon_branch_assignments(salon_id, branch_id, user_id, assigned_by)
select m.salon_id, b.id, m.user_id, owner.user_id
from public.salon_memberships m
join public.salon_branches b on b.salon_id=m.salon_id and b.is_primary and b.active
join lateral (
  select user_id from public.salon_memberships
  where salon_id=m.salon_id and role='owner' and active
  order by created_at limit 1
) owner on true
where m.role='manager' and m.active
on conflict (salon_id, branch_id, user_id) do update set active=true;

create table if not exists public.manager_requests (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  origin_branch_id uuid not null,
  submitted_by uuid not null references public.profiles(id),
  assigned_admin_id uuid references public.profiles(id),
  request_type text not null check (request_type in ('staffing','cross_branch_support','permanent_transfer','branch_resources','policy_change','incident_escalation','service_improvement','pricing_concern','other')),
  priority text not null default 'normal' check (priority in ('low','normal','high','urgent')),
  title text not null check (length(trim(title)) between 3 and 160),
  description text not null check (length(trim(description)) between 1 and 5000),
  status text not null default 'submitted' check (status in ('submitted','under_review','awaiting_information','approved','rejected','in_progress','completed')),
  response text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint manager_requests_branch_fk
    foreign key (salon_id, origin_branch_id) references public.salon_branches(salon_id, id)
);
create index if not exists manager_requests_inbox_idx
  on public.manager_requests(salon_id, status, priority, created_at desc);

create table if not exists public.admin_approval_requests (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  action_type text not null check (action_type in ('admin_suspend','admin_restore','privilege_change','financial_policy','large_refund','branch_deactivation','ownership_change','stylist_movement')),
  target_type text not null,
  target_id text not null,
  requested_by uuid not null references public.profiles(id),
  decided_by uuid references public.profiles(id),
  status text not null default 'pending' check (status in ('pending','approved','rejected','cancelled')),
  reason text not null check (length(trim(reason)) between 5 and 2000),
  payload jsonb not null default '{}'::jsonb,
  decision_note text,
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  constraint approval_no_self_approval check (decided_by is null or decided_by <> requested_by)
);
create index if not exists admin_approval_pending_idx
  on public.admin_approval_requests(salon_id, status, created_at desc);

alter table public.salon_branch_assignments enable row level security;
alter table public.manager_requests enable row level security;
alter table public.admin_approval_requests enable row level security;
revoke all on public.salon_branch_assignments from anon, authenticated;
revoke all on public.manager_requests from anon, authenticated;
revoke all on public.admin_approval_requests from anon, authenticated;
grant all on public.salon_branch_assignments to service_role;
grant all on public.manager_requests to service_role;
grant all on public.admin_approval_requests to service_role;

commit;
