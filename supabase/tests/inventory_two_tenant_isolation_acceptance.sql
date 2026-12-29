-- Two-tenant inventory isolation acceptance.
-- Uses two independent salons and branch-scoped actors in disposable CI PostgreSQL.
-- No production tenant data or hosted Supabase project is accessed.

begin;

insert into public.salons(id,name,slug)
values ('11000000-0000-4000-8000-000000000001',
        'Second CI Salon','second-ci-salon');

insert into public.salon_branches(id,salon_id,name,code,is_primary)
values ('11000000-0000-4000-8000-000000000002',
        '11000000-0000-4000-8000-000000000001',
        'Second Salon Branch','SECOND',true);

insert into auth.users(id) values
 ('21000000-0000-4000-8000-000000000001'),
 ('21000000-0000-4000-8000-000000000002'),
 ('21000000-0000-4000-8000-000000000003'),
 ('21000000-0000-4000-8000-000000000004');

insert into public.profiles(id,email,full_name,role) values
 ('21000000-0000-4000-8000-000000000001','salon-a-owner@ci.invalid','Salon A Owner','admin'),
 ('21000000-0000-4000-8000-000000000002','salon-a-manager@ci.invalid','Salon A Manager','manager'),
 ('21000000-0000-4000-8000-000000000003','salon-b-owner@ci.invalid','Salon B Owner','admin'),
 ('21000000-0000-4000-8000-000000000004','salon-b-manager@ci.invalid','Salon B Manager','manager');

insert into public.salon_memberships(salon_id,user_id,role) values
 ('10000000-0000-4000-8000-000000000001','21000000-0000-4000-8000-000000000001','owner'),
 ('10000000-0000-4000-8000-000000000001','21000000-0000-4000-8000-000000000002','manager'),
 ('11000000-0000-4000-8000-000000000001','21000000-0000-4000-8000-000000000003','owner'),
 ('11000000-0000-4000-8000-000000000001','21000000-0000-4000-8000-000000000004','manager');

insert into public.salon_branch_assignments(salon_id,branch_id,user_id,assigned_by,active) values
 ('10000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000002',
  '21000000-0000-4000-8000-000000000002','21000000-0000-4000-8000-000000000001',true),
 ('11000000-0000-4000-8000-000000000001','11000000-0000-4000-8000-000000000002',
  '21000000-0000-4000-8000-000000000004','21000000-0000-4000-8000-000000000003',true);

-- The inventory migration seeds policies for salons present at migration time.
-- Seed the second disposable tenant's default stock-view policy explicitly.
insert into public.inventory_authorization_policies
  (salon_id,capability,allowed_roles,manager_approval_limit_minor,owner_approval_required)
values
 ('11000000-0000-4000-8000-000000000001','view_stock',
  array['owner','admin','manager','receptionist','staff']::text[],0,true);

set local role authenticated;

-- Salon A owner: access to A only, never B.
select set_config('request.jwt.claim.sub','21000000-0000-4000-8000-000000000001',true);
do $salon_a_owner$
begin
  if not public.has_inventory_capability_v1(
    '10000000-0000-4000-8000-000000000001',
    '10000000-0000-4000-8000-000000000002','view_stock'
  ) then raise exception 'salon_a_owner_should_access_own_salon'; end if;
  if public.has_inventory_capability_v1(
    '11000000-0000-4000-8000-000000000001',
    '11000000-0000-4000-8000-000000000002','view_stock'
  ) then raise exception 'salon_a_owner_cross_tenant_access_to_salon_b'; end if;
end
$salon_a_owner$;

-- Salon B owner: access to B only, never A.
select set_config('request.jwt.claim.sub','21000000-0000-4000-8000-000000000003',true);
do $salon_b_owner$
begin
  if not public.has_inventory_capability_v1(
    '11000000-0000-4000-8000-000000000001',
    '11000000-0000-4000-8000-000000000002','view_stock'
  ) then raise exception 'salon_b_owner_should_access_own_salon'; end if;
  if public.has_inventory_capability_v1(
    '10000000-0000-4000-8000-000000000001',
    '10000000-0000-4000-8000-000000000002','view_stock'
  ) then raise exception 'salon_b_owner_cross_tenant_access_to_salon_a'; end if;
end
$salon_b_owner$;

-- Salon A manager: branch assignment is valid only within Salon A.
select set_config('request.jwt.claim.sub','21000000-0000-4000-8000-000000000002',true);
do $salon_a_manager$
begin
  if not public.has_inventory_capability_v1(
    '10000000-0000-4000-8000-000000000001',
    '10000000-0000-4000-8000-000000000002','view_stock'
  ) then raise exception 'salon_a_manager_should_access_assigned_branch'; end if;
  if public.has_inventory_capability_v1(
    '11000000-0000-4000-8000-000000000001',
    '11000000-0000-4000-8000-000000000002','view_stock'
  ) then raise exception 'salon_a_manager_cross_tenant_branch_access'; end if;
  if public.has_inventory_capability_v1(
    '11000000-0000-4000-8000-000000000001',
    '10000000-0000-4000-8000-000000000002','view_stock'
  ) then raise exception 'salon_a_manager_cross_tenant_branch_id_substitution'; end if;
end
$salon_a_manager$;

-- Salon B manager: branch assignment is valid only within Salon B.
select set_config('request.jwt.claim.sub','21000000-0000-4000-8000-000000000004',true);
do $salon_b_manager$
begin
  if not public.has_inventory_capability_v1(
    '11000000-0000-4000-8000-000000000001',
    '11000000-0000-4000-8000-000000000002','view_stock'
  ) then raise exception 'salon_b_manager_should_access_assigned_branch'; end if;
  if public.has_inventory_capability_v1(
    '10000000-0000-4000-8000-000000000001',
    '10000000-0000-4000-8000-000000000002','view_stock'
  ) then raise exception 'salon_b_manager_cross_tenant_branch_access'; end if;
  if public.has_inventory_capability_v1(
    '10000000-0000-4000-8000-000000000001',
    '11000000-0000-4000-8000-000000000002','view_stock'
  ) then raise exception 'salon_b_manager_cross_tenant_branch_id_substitution'; end if;
end
$salon_b_manager$;

reset role;
rollback;
