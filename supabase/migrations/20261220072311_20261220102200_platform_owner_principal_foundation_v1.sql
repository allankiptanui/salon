-- Phase 2D Sequence 4: establish a database-backed, exclusive platform-owner principal.
-- Deliberately creates no owner assignment. Bootstrap requires a separately approved Auth UUID.
create table private.platform_owner_principal (
  singleton boolean primary key default true check (singleton is true),
  user_id uuid not null unique references auth.users(id) on delete restrict,
  assigned_at timestamptz not null default now(),
  assigned_by uuid references auth.users(id) on delete set null,
  constraint platform_owner_not_self_assigned
    check (assigned_by is null or assigned_by <> user_id)
);

alter table private.platform_owner_principal enable row level security;
revoke all on table private.platform_owner_principal from public, anon, authenticated, service_role;

comment on table private.platform_owner_principal is
  'Exclusive Lilland platform-owner principal. Intentionally has no application-role read/write grants; bootstrap and recovery are controlled database operations.';

create or replace function public.is_platform_owner()
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1
    from private.platform_owner_principal owner_record
    join public.profiles profile_record
      on profile_record.id = owner_record.user_id
    where owner_record.singleton is true
      and owner_record.user_id = (select auth.uid())
      and profile_record.suspended_at is null
      and profile_record.deleted_at is null
  );
$function$;

revoke all on function public.is_platform_owner() from public, anon;
grant execute on function public.is_platform_owner() to authenticated;

comment on function public.is_platform_owner() is
  'Returns true only for the explicitly assigned platform-owner Auth user with an active profile. Does not infer ownership from profiles.role or provider memberships.';
