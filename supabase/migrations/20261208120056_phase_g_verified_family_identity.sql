begin;

-- Existing deployments may have created family profiles before guardian consent was added.
alter table public.customer_family_members
  add column if not exists guardian_consent_at timestamptz not null default now(),
  add column if not exists linked_customer_id uuid references public.profiles(id) on delete set null,
  add column if not exists link_status text not null default 'unlinked'
    check (link_status in ('unlinked','pending','verified','declined')),
  add column if not exists link_verified_at timestamptz;

alter table public.salon_age_categories drop constraint if exists salon_age_categories_category_key_check;
alter table public.salon_age_categories add constraint salon_age_categories_category_key_check
  check (category_key in ('child','teen','adult'));

create table if not exists public.customer_family_link_requests (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  family_member_id uuid not null references public.customer_family_members(id) on delete cascade,
  guardian_user_id uuid not null references public.profiles(id) on delete cascade,
  target_customer_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending','accepted','declined','cancelled')),
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  constraint family_link_no_self check (guardian_user_id<>target_customer_id)
);
create unique index if not exists customer_family_link_pending_unique
  on public.customer_family_link_requests(family_member_id,target_customer_id) where status='pending';
create index if not exists customer_family_link_inbox_idx
  on public.customer_family_link_requests(salon_id,target_customer_id,status,created_at desc);

alter table public.customer_family_link_requests enable row level security;
revoke all on public.customer_family_link_requests from public,anon,authenticated;
grant all on public.customer_family_link_requests to service_role;

commit;
