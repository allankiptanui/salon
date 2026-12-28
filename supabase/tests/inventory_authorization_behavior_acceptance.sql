-- Behavioural authorization acceptance using disposable CI tenant records.
-- Scenario: one salon operates Rongai (primary) and Karen (secondary) branches.
-- A manager is assigned only to Rongai; a receptionist only to Karen.
-- No live tenant or production records are touched.

begin;

insert into auth.users(id) values
 ('20000000-0000-4000-8000-000000000001'),
 ('20000000-0000-4000-8000-000000000002'),
 ('20000000-0000-4000-8000-000000000003'),
 ('20000000-0000-4000-8000-000000000004'),
 ('20000000-0000-4000-8000-000000000005'),
 ('20000000-0000-4000-8000-000000000006');

insert into public.profiles(id,email,full_name,role) values
 ('20000000-0000-4000-8000-000000000001','owner@ci.invalid','CI Salon Owner','admin'),
 ('20000000-0000-4000-8000-000000000002','manager@ci.invalid','Rongai Manager','manager'),
 ('20000000-0000-4000-8000-000000000003','reception@ci.invalid','Karen Receptionist','receptionist'),
 ('20000000-0000-4000-8000-000000000004','stylist@ci.invalid','Rongai Stylist','staff'),
 ('20000000-0000-4000-8000-000000000005','outsider@ci.invalid','Unassigned Manager','manager'),
 ('20000000-0000-4000-8000-000000000006','suspended@ci.invalid','Suspended Manager','manager');

update public.profiles set suspended_at=clock_timestamp()
where id='20000000-0000-4000-8000-000000000006';

insert into public.salon_branches(id,salon_id,name,code,is_primary)
values ('10000000-0000-4000-8000-000000000003',
        '10000000-0000-4000-8000-000000000001','Karen','KAREN',false);

insert into public.salon_memberships(salon_id,user_id,role) values
 ('10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','owner'),
 ('10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000002','manager'),
 ('10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000003','receptionist'),
 ('10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000004','staff'),
 ('10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000005','manager'),
 ('10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000006','manager');

insert into public.salon_branch_assignments(salon_id,branch_id,user_id,assigned_by,active) values
 ('10000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000002',
  '20000000-0000-4000-8000-000000000002','20000000-0000-4000-8000-000000000001',true),
 ('10000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000003',
  '20000000-0000-4000-8000-000000000003','20000000-0000-4000-8000-000000000001',true),
 ('10000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000002',
  '20000000-0000-4000-8000-000000000004','20000000-0000-4000-8000-000000000001',true),
 ('10000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001',
  '20000000-0000-4000-8000-000000000005','20000000-0000-4000-8000-000000000001',false),
 ('10000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000002',
  '20000000-0000-4000-8000-000000000006','20000000-0000-4000-8000-000000000001',true);

set local role authenticated;

select set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000001',true);
do $assert_owner$
begin
  if not public.has_inventory_capability_v1(
    '10000000-0000-4000-8000-000000000001',null,'view_stock'
  ) then raise exception 'owner_should_view_salon_inventory'; end if;
  if not public.has_inventory_capability_v1(
    '10000000-0000-4000-8000-000000000001',
    '10000000-0000-4000-8000-000000000003','view_stock'
  ) then raise exception 'owner_should_view_active_secondary_branch'; end if;
end
$assert_owner$;

select set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000002',true);
do $assert_manager$
begin
  if not public.has_inventory_capability_v1(
    '10000000-0000-4000-8000-000000000001',
    '10000000-0000-4000-8000-000000000002','view_stock'
  ) then raise exception 'assigned_manager_should_view_rongai'; end if;
  if public.has_inventory_capability_v1(
    '10000000-0000-4000-8000-000000000001',
    '10000000-0000-4000-8000-000000000003','view_stock'
  ) then raise exception 'manager_must_not_view_unassigned_karen_branch'; end if;
  if public.inventory_can_approve_v1(
    '10000000-0000-4000-8000-000000000001',
    '10000000-0000-4000-8000-000000000002','approve_adjustment',
    '20000000-0000-4000-8000-000000000004',1
  ) then raise exception 'manager_must_not_approve_with_zero_owner_delegation'; end if;
  if public.inventory_can_approve_v1(
    '10000000-0000-4000-8000-000000000001',
    '10000000-0000-4000-8000-000000000002','approve_adjustment',
    '20000000-0000-4000-8000-000000000002',0
  ) then raise exception 'manager_must_not_self_approve'; end if;
end
$assert_manager$;

select set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000003',true);
do $assert_reception$
begin
  if not public.has_inventory_capability_v1(
    '10000000-0000-4000-8000-000000000001',
    '10000000-0000-4000-8000-000000000003','view_stock'
  ) then raise exception 'assigned_receptionist_should_view_karen'; end if;
  if public.has_inventory_capability_v1(
    '10000000-0000-4000-8000-000000000001',
    '10000000-0000-4000-8000-000000000002','view_stock'
  ) then raise exception 'receptionist_must_not_view_unassigned_rongai_branch'; end if;
  if public.has_inventory_capability_v1(
    '10000000-0000-4000-8000-000000000001',
    '10000000-0000-4000-8000-000000000003','approve_adjustment'
  ) then raise exception 'receptionist_must_not_approve_adjustments'; end if;
end
$assert_reception$;

select set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000004',true);
do $assert_stylist$
begin
  if not public.has_inventory_capability_v1(
    '10000000-0000-4000-8000-000000000001',
    '10000000-0000-4000-8000-000000000002','view_stock'
  ) then raise exception 'assigned_stylist_should_view_rongai_stock'; end if;
  if public.has_inventory_capability_v1(
    '10000000-0000-4000-8000-000000000001',
    '10000000-0000-4000-8000-000000000002','receive_delivery'
  ) then raise exception 'stylist_must_not_receive_supplier_deliveries'; end if;
end
$assert_stylist$;

select set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000005',true);
do $assert_unassigned$
begin
  if public.has_inventory_capability_v1(
    '10000000-0000-4000-8000-000000000001',
    '10000000-0000-4000-8000-000000000002','view_stock'
  ) then raise exception 'inactive_branch_assignment_must_deny_access'; end if;
end
$assert_unassigned$;

select set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000006',true);
do $assert_suspended$
begin
  if public.has_inventory_capability_v1(
    '10000000-0000-4000-8000-000000000001',
    '10000000-0000-4000-8000-000000000002','view_stock'
  ) then raise exception 'suspended_user_must_be_denied_inventory_access'; end if;
end
$assert_suspended$;

reset role;
rollback;
