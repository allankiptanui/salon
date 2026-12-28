-- Inventory v1 authorization baseline. Source-only until separately approved for live DB application.
-- Salon owner controls delegated approval limits. Platform-owner identity alone grants no salon stock access.
begin;

create table public.inventory_authorization_policies (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  capability text not null check (capability in (
    'view_stock','view_catalogue','manage_catalogue','receive_delivery',
    'record_retail_sale','record_staff_sale','request_stock','issue_stock',
    'receive_own_stock','record_service_consumption','request_adjustment',
    'approve_adjustment','request_transfer','approve_transfer','dispatch_transfer',
    'receive_transfer','quarantine_stock','report_quality_issue','release_quarantine',
    'writeoff_stock','view_audit_all','view_audit_own'
  )),
  allowed_roles text[] not null check (cardinality(allowed_roles) > 0
    and allowed_roles <@ array['owner','admin','manager','receptionist','staff']::text[]
    and 'owner' = any(allowed_roles)),
  manager_approval_limit_minor bigint not null default 0 check (manager_approval_limit_minor >= 0),
  owner_approval_required boolean not null default true,
  updated_by uuid references public.profiles(id),
  updated_at timestamptz not null default now(),
  constraint inventory_authorization_policies_salon_capability_uq unique (salon_id, capability)
);
alter table public.inventory_authorization_policies enable row level security;
revoke all on public.inventory_authorization_policies from public, anon, authenticated, service_role;

-- Baseline role grants are policy defaults, not a plan or stock-data seed.
-- Manager monetary authority is zero until the salon owner configures a limit.
insert into public.inventory_authorization_policies
  (salon_id, capability, allowed_roles, manager_approval_limit_minor, owner_approval_required)
select s.id, p.capability, p.allowed_roles, 0, true
from public.salons s
cross join (values
 ('view_stock', array['owner','admin','manager','receptionist','staff']::text[]),
 ('view_catalogue', array['owner','admin','manager','receptionist','staff']::text[]),
 ('manage_catalogue', array['owner','admin','manager']::text[]),
 ('receive_delivery', array['owner','admin','manager','receptionist']::text[]),
 ('record_retail_sale', array['owner','admin','manager','receptionist']::text[]),
 ('record_staff_sale', array['owner','admin','manager']::text[]),
 ('request_stock', array['owner','admin','manager','receptionist','staff']::text[]),
 ('issue_stock', array['owner','admin','manager','receptionist']::text[]),
 ('receive_own_stock', array['owner','admin','manager','staff']::text[]),
 ('record_service_consumption', array['owner','admin','manager','staff']::text[]),
 ('request_adjustment', array['owner','admin','manager','receptionist','staff']::text[]),
 ('approve_adjustment', array['owner','admin','manager']::text[]),
 ('request_transfer', array['owner','admin','manager','receptionist']::text[]),
 ('approve_transfer', array['owner','admin','manager']::text[]),
 ('dispatch_transfer', array['owner','admin','manager','receptionist']::text[]),
 ('receive_transfer', array['owner','admin','manager','receptionist']::text[]),
 ('quarantine_stock', array['owner','admin','manager']::text[]),
 ('report_quality_issue', array['owner','admin','manager','receptionist','staff']::text[]),
 ('release_quarantine', array['owner','admin','manager']::text[]),
 ('writeoff_stock', array['owner','admin','manager']::text[]),
 ('view_audit_all', array['owner','admin','manager']::text[]),
 ('view_audit_own', array['owner','admin','manager','receptionist','staff']::text[])
) as p(capability, allowed_roles)
on conflict (salon_id, capability) do nothing;

create or replace function private.has_inventory_capability_v1(
  p_salon_id uuid,
  p_branch_id uuid,
  p_capability text
) returns boolean
language plpgsql stable security definer
set search_path = ''
as $fn$
declare
  v_actor uuid := (select auth.uid());
  v_role text;
  v_allowed text[];
begin
  if v_actor is null or p_salon_id is null or p_capability is null then
    return false;
  end if;

  if not exists (
    select 1 from public.profiles p
    where p.id = v_actor and p.suspended_at is null and p.deleted_at is null
  ) then return false; end if;

  select m.role into v_role
  from public.salon_memberships m
  where m.salon_id = p_salon_id and m.user_id = v_actor and m.active
  limit 1;
  if v_role is null then return false; end if;

  select policy.allowed_roles into v_allowed
  from public.inventory_authorization_policies policy
  where policy.salon_id = p_salon_id and policy.capability = p_capability;
  if v_allowed is null or not (v_role = any(v_allowed)) then return false; end if;

  if v_role in ('owner','admin') then
    return p_branch_id is null or exists (
      select 1 from public.salon_branches b
      where b.salon_id = p_salon_id and b.id = p_branch_id and b.active
    );
  end if;

  if p_branch_id is null then return false; end if;
  return exists (
    select 1 from public.salon_branch_assignments a
    join public.salon_branches b
      on b.salon_id = a.salon_id and b.id = a.branch_id and b.active
    where a.salon_id = p_salon_id and a.branch_id = p_branch_id
      and a.user_id = v_actor and a.active
  );
end;
$fn$;

revoke all on function private.has_inventory_capability_v1(uuid,uuid,text)
  from public, anon, authenticated, service_role;
grant execute on function private.has_inventory_capability_v1(uuid,uuid,text)
  to authenticated;

create or replace function public.has_inventory_capability_v1(
  p_salon_id uuid, p_branch_id uuid, p_capability text
) returns boolean
language sql stable security invoker
set search_path = ''
as $fn$
  select private.has_inventory_capability_v1(p_salon_id,p_branch_id,p_capability);
$fn$;
revoke all on function public.has_inventory_capability_v1(uuid,uuid,text)
  from public, anon, service_role;
grant execute on function public.has_inventory_capability_v1(uuid,uuid,text)
  to authenticated;

create or replace function private.inventory_can_approve_v1(
  p_salon_id uuid,
  p_branch_id uuid,
  p_capability text,
  p_requester_id uuid,
  p_amount_minor bigint
) returns boolean
language plpgsql stable security definer
set search_path = ''
as $fn$
declare
  v_actor uuid := (select auth.uid());
  v_role text;
  v_limit bigint;
  v_owner_required boolean;
begin
  if v_actor is null or p_requester_id is null or p_amount_minor is null
     or p_amount_minor < 0 or v_actor = p_requester_id then return false; end if;

  if not private.has_inventory_capability_v1(p_salon_id,p_branch_id,p_capability) then
    return false;
  end if;

  select m.role into v_role
  from public.salon_memberships m
  where m.salon_id=p_salon_id and m.user_id=v_actor and m.active;
  if v_role in ('owner','admin') then return true; end if;
  if v_role <> 'manager' then return false; end if;

  select p.manager_approval_limit_minor,p.owner_approval_required
    into v_limit,v_owner_required
  from public.inventory_authorization_policies p
  where p.salon_id=p_salon_id and p.capability=p_capability;
  return coalesce(not v_owner_required,false) and p_amount_minor <= coalesce(v_limit,0);
end;
$fn$;
revoke all on function private.inventory_can_approve_v1(uuid,uuid,text,uuid,bigint)
  from public, anon, authenticated, service_role;
grant execute on function private.inventory_can_approve_v1(uuid,uuid,text,uuid,bigint)
  to authenticated;

create or replace function public.inventory_can_approve_v1(
  p_salon_id uuid,p_branch_id uuid,p_capability text,p_requester_id uuid,p_amount_minor bigint
) returns boolean
language sql stable security invoker
set search_path = ''
as $fn$
  select private.inventory_can_approve_v1(
    p_salon_id,p_branch_id,p_capability,p_requester_id,p_amount_minor
  );
$fn$;
revoke all on function public.inventory_can_approve_v1(uuid,uuid,text,uuid,bigint)
  from public, anon, service_role;
grant execute on function public.inventory_can_approve_v1(uuid,uuid,text,uuid,bigint)
  to authenticated;

-- Only the salon owner can change delegated manager thresholds or role grants.
create or replace function private.inventory_owner_update_authorization_policy_v1(
  p_salon_id uuid,p_capability text,p_allowed_roles text[],
  p_manager_limit_minor bigint,p_owner_approval_required boolean
) returns void
language plpgsql security definer
set search_path = ''
as $fn$
declare
  v_actor uuid := (select auth.uid());
begin
  if v_actor is null or not exists (
    select 1 from public.profiles p where p.id=v_actor
      and p.suspended_at is null and p.deleted_at is null
  ) then
    raise exception using errcode='28000',message='active_salon_owner_required';
  end if;
  if not exists (
    select 1 from public.salon_memberships m
    where m.salon_id=p_salon_id and m.user_id=v_actor
      and m.role='owner' and m.active
  ) then
    raise exception using errcode='42501',message='salon_owner_required';
  end if;
  if p_allowed_roles is null or cardinality(p_allowed_roles)=0
     or not (p_allowed_roles <@ array['owner','admin','manager','receptionist','staff']::text[])
     or not ('owner' = any(p_allowed_roles))
     or p_manager_limit_minor is null or p_manager_limit_minor < 0
     or p_owner_approval_required is null then
    raise exception using errcode='22023',message='inventory_authorization_policy_invalid';
  end if;

  update public.inventory_authorization_policies
  set allowed_roles=p_allowed_roles,
      manager_approval_limit_minor=p_manager_limit_minor,
      owner_approval_required=p_owner_approval_required,
      updated_by=v_actor,updated_at=now()
  where salon_id=p_salon_id and capability=p_capability;
  if not found then
    raise exception using errcode='P0002',message='inventory_authorization_policy_not_found';
  end if;

  insert into public.inventory_control_events(
    salon_id,branch_id,actor_id,event_type,entity_type,entity_id,reason,metadata
  ) values (
    p_salon_id,null,v_actor,'authorization.policy_updated','authorization_policy',
    p_capability,'Salon owner changed inventory authorization policy',
    jsonb_build_object('allowed_roles',p_allowed_roles,
      'manager_approval_limit_minor',p_manager_limit_minor,
      'owner_approval_required',p_owner_approval_required)
  );
end;
$fn$;
revoke all on function private.inventory_owner_update_authorization_policy_v1(uuid,text,text[],bigint,boolean)
  from public, anon, authenticated, service_role;
grant execute on function private.inventory_owner_update_authorization_policy_v1(uuid,text,text[],bigint,boolean)
  to authenticated;

create or replace function public.inventory_owner_update_authorization_policy_v1(
  p_salon_id uuid,p_capability text,p_allowed_roles text[],
  p_manager_limit_minor bigint,p_owner_approval_required boolean
) returns void
language sql security invoker
set search_path = ''
as $fn$
  select private.inventory_owner_update_authorization_policy_v1(
    p_salon_id,p_capability,p_allowed_roles,p_manager_limit_minor,p_owner_approval_required
  );
$fn$;
revoke all on function public.inventory_owner_update_authorization_policy_v1(uuid,text,text[],bigint,boolean)
  from public, anon, service_role;
grant execute on function public.inventory_owner_update_authorization_policy_v1(uuid,text,text[],bigint,boolean)
  to authenticated;

comment on function private.has_inventory_capability_v1(uuid,uuid,text) is
  'Branch-scoped salon inventory capability check. Platform-owner identity alone never grants tenant stock access.';
comment on function private.inventory_can_approve_v1(uuid,uuid,text,uuid,bigint) is
  'Approval gate prevents self-approval; manager approval is fail-closed until owner sets a delegated limit and disables owner-only approval.';
comment on function private.inventory_owner_update_authorization_policy_v1(uuid,text,text[],bigint,boolean) is
  'Only an active salon owner may alter inventory role grants and manager approval limits; each change is audited.';

commit;
