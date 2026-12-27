-- Enforce Option A: every custody account and movement endpoint is physically located
-- and has an accountable holder/department/reference appropriate to its type.
-- Source-only until separately approved for database application.
begin;

alter table public.inventory_custody_accounts
  alter column location_id set not null;

alter table public.inventory_custody_accounts
  drop constraint inventory_custody_accounts_shape_chk,
  add constraint inventory_custody_accounts_shape_chk check (
    (account_type = 'location'
      and (custodian_user_id is not null or nullif(btrim(external_reference), '') is not null))
    or (account_type = 'staff'
      and custodian_user_id is not null)
    or (account_type = 'reservation'
      and custodian_user_id is not null
      and nullif(btrim(external_reference), '') is not null)
    or (account_type = 'in_transit'
      and custodian_user_id is not null
      and nullif(btrim(external_reference), '') is not null)
    or (account_type = 'quarantine'
      and (custodian_user_id is not null or nullif(btrim(external_reference), '') is not null))
    or (account_type in ('supplier','customer')
      and nullif(btrim(external_reference), '') is not null)
  );

alter table public.inventory_movement_lines
  drop constraint inventory_movement_lines_source_shape_chk,
  drop constraint inventory_movement_lines_destination_shape_chk,
  add constraint inventory_movement_lines_source_shape_chk check (
    (source_branch_id is null and source_location_id is null and source_custody_account_id is null)
    or (source_branch_id is not null and source_location_id is not null
        and source_custody_account_id is not null)
  ),
  add constraint inventory_movement_lines_destination_shape_chk check (
    (destination_branch_id is null and destination_location_id is null and destination_custody_account_id is null)
    or (destination_branch_id is not null and destination_location_id is not null
        and destination_custody_account_id is not null)
  );

create or replace function public.inventory_movement_line_insert_guard()
returns trigger
language plpgsql
set search_path = pg_catalog
as $fn$
declare
  v_posted_at timestamptz;
  v_state text;
  v_factor numeric(18,6);
  v_source_custody_location uuid;
  v_destination_custody_location uuid;
begin
  select h.posted_at, h.lifecycle_state
    into v_posted_at, v_state
  from public.inventory_movement_headers h
  where h.salon_id = new.salon_id and h.id = new.header_id
  for update;
  if not found or v_posted_at is not null
     or v_state in ('completed','rejected','cancelled') then
    raise exception using errcode = '55000', message = 'inventory_movement_header_closed';
  end if;

  if new.packaging_id is null then
    if new.quantity_base is distinct from new.quantity then
      raise exception using errcode = '23514', message = 'inventory_base_quantity_mismatch';
    end if;
  else
    select p.base_quantity into v_factor
    from public.inventory_packaging p
    where p.salon_id = new.salon_id
      and p.variant_id = new.variant_id
      and p.id = new.packaging_id
      and p.active;
    if not found or new.quantity_base is distinct from (new.quantity * v_factor) then
      raise exception using errcode = '23514', message = 'inventory_packaging_conversion_mismatch';
    end if;
  end if;

  if new.source_custody_account_id is not null then
    select ca.location_id into v_source_custody_location
    from public.inventory_custody_accounts ca
    where ca.salon_id = new.salon_id and ca.branch_id = new.source_branch_id
      and ca.id = new.source_custody_account_id;
    if not found or v_source_custody_location is distinct from new.source_location_id then
      raise exception using errcode = '23514', message = 'inventory_source_custody_location_mismatch';
    end if;
  end if;

  if new.destination_custody_account_id is not null then
    select ca.location_id into v_destination_custody_location
    from public.inventory_custody_accounts ca
    where ca.salon_id = new.salon_id and ca.branch_id = new.destination_branch_id
      and ca.id = new.destination_custody_account_id;
    if not found or v_destination_custody_location is distinct from new.destination_location_id then
      raise exception using errcode = '23514', message = 'inventory_destination_custody_location_mismatch';
    end if;
  end if;

  return new;
end;
$fn$;

commit;
