-- Six-role inventory authorization acceptance against disposable CI tenant fixtures.
-- Explicitly distinguishes the salon owner from salon admin and the customer.
-- "Stylist" is the existing salon membership role "staff"; no new global role is introduced.
-- This test performs writes only inside the disposable PostgreSQL CI database and rolls them back.

begin;

insert into auth.users(id) values
 ('30000000-0000-4000-8000-000000000007'),
 ('30000000-0000-4000-8000-000000000008');

insert into public.profiles(id,email,full_name,role) values
 ('30000000-0000-4000-8000-000000000007','admin@ci.invalid','CI Salon Admin','admin'),
 ('30000000-0000-4000-8000-000000000008','customer@ci.invalid','CI Salon Customer','customer');

insert into public.salon_memberships(salon_id,user_id,role) values
 ('10000000-0000-4000-8000-000000000001',
  '30000000-0000-4000-8000-000000000007','admin');

set local role authenticated;

-- Salon admin is a distinct tenant membership role, not the salon owner.
-- Admin has salon-wide inventory access and may approve for another actor.
select set_config('request.jwt.claim.sub','30000000-0000-4000-8000-000000000007',true);
do $assert_admin$
declare
  v_owner_policy_rejected boolean := false;
begin
  if not public.has_inventory_capability_v1(
    '10000000-0000-4000-8000-000000000001',
    '10000000-0000-4000-8000-000000000002','view_stock'
  ) then
    raise exception 'salon_admin_should_view_inventory_without_branch_assignment';
  end if;

  if not public.has_inventory_capability_v1(
    '10000000-0000-4000-8000-000000000001',null,'manage_catalogue'
  ) then
    raise exception 'salon_admin_should_have_salon_scoped_catalogue_management';
  end if;

  if not public.inventory_can_approve_v1(
    '10000000-0000-4000-8000-000000000001',
    '10000000-0000-4000-8000-000000000002','approve_adjustment',
    '20000000-0000-4000-8000-000000000002',1
  ) then
    raise exception 'salon_admin_should_approve_for_another_actor';
  end if;

  begin
    perform public.inventory_owner_update_authorization_policy_v1(
      '10000000-0000-4000-8000-000000000001',
      'view_stock',
      array['owner','admin','manager','receptionist','staff']::text[],
      0,
      true
    );
  exception when insufficient_privilege then
    v_owner_policy_rejected := true;
  end;

  if not v_owner_policy_rejected then
    raise exception 'salon_admin_must_not_change_owner_controlled_authorization_policy';
  end if;
end
$assert_admin$;

-- Customer is a supported application role but is not a salon inventory member.
-- No customer membership row is inserted; every inventory capability must fail closed.
select set_config('request.jwt.claim.sub','30000000-0000-4000-8000-000000000008',true);
do $assert_customer$
begin
  if public.has_inventory_capability_v1(
    '10000000-0000-4000-8000-000000000001',null,'view_stock'
  ) then
    raise exception 'customer_must_not_view_inventory';
  end if;

  if public.has_inventory_capability_v1(
    '10000000-0000-4000-8000-000000000001',
    '10000000-0000-4000-8000-000000000002','request_stock'
  ) then
    raise exception 'customer_must_not_request_inventory_stock';
  end if;

  if public.inventory_can_approve_v1(
    '10000000-0000-4000-8000-000000000001',
    '10000000-0000-4000-8000-000000000002','approve_adjustment',
    '20000000-0000-4000-8000-000000000002',1
  ) then
    raise exception 'customer_must_not_approve_inventory_operations';
  end if;
end
$assert_customer$;

reset role;
rollback;
