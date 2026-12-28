-- Inventory tenant dependency preflight for the existing Lilland Salon database.
--
-- The tenant and branch tables already exist in the selected lilland-salon
-- project. This migration must NOT recreate, reseed, or narrow them.
-- It is deliberately validation-only: fail closed if the existing schema
-- does not satisfy the inventory foundation's required tenant relationships.
--
-- A new/empty database must first receive the separately reviewed salon
-- tenancy foundation. This inventory migration is not a tenant bootstrap.

begin;

do $inventory_tenant_preflight$
declare
  v_role_check text;
begin
  if to_regclass('public.salons') is null
     or to_regclass('public.salon_branches') is null
     or to_regclass('public.salon_memberships') is null
     or to_regclass('public.salon_customers') is null
     or to_regclass('public.salon_branch_assignments') is null then
    raise exception 'inventory_tenant_dependencies_missing'
      using hint = 'Reconcile and install the approved salon tenancy foundation separately; do not bootstrap it from the inventory migration.';
  end if;

  if not exists (
    select 1 from pg_constraint c
    where c.conrelid = 'public.salon_branches'::regclass
      and c.contype = 'u'
      and pg_get_constraintdef(c.oid) = 'UNIQUE (salon_id, id)'
  ) then
    raise exception 'inventory_tenant_branch_composite_key_missing';
  end if;

  if not exists (
    select 1 from pg_constraint c
    where c.conrelid = 'public.salon_branch_assignments'::regclass
      and c.contype = 'f'
      and pg_get_constraintdef(c.oid) like 'FOREIGN KEY (salon_id, branch_id) REFERENCES salon_branches(salon_id, id)%'
  ) then
    raise exception 'inventory_tenant_branch_assignment_fk_missing';
  end if;

  if not exists (
    select 1 from pg_constraint c
    where c.conrelid = 'public.salon_branch_assignments'::regclass
      and c.contype = 'f'
      and pg_get_constraintdef(c.oid) like 'FOREIGN KEY (salon_id, user_id) REFERENCES salon_memberships(salon_id, user_id)%'
  ) then
    raise exception 'inventory_tenant_membership_assignment_fk_missing';
  end if;

  select pg_get_constraintdef(c.oid)
    into v_role_check
  from pg_constraint c
  where c.conrelid = 'public.salon_memberships'::regclass
    and c.contype = 'c'
    and pg_get_constraintdef(c.oid) like '%role%';

  if v_role_check is null
     or v_role_check not like '%owner%'
     or v_role_check not like '%admin%'
     or v_role_check not like '%manager%'
     or v_role_check not like '%receptionist%'
     or v_role_check not like '%staff%' then
    raise exception 'inventory_tenant_membership_role_constraint_mismatch';
  end if;
end;
$inventory_tenant_preflight$;

commit;
