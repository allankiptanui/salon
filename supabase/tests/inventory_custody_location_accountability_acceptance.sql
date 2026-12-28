-- Structural acceptance for the approved Option A custody/location invariant.
-- Run only after the forward migration is applied to an isolated database.
do $verify$
declare
  v_custody text;
  v_source text;
  v_destination text;
  v_guard text;
begin
  select pg_get_constraintdef(oid) into v_custody
  from pg_constraint
  where conrelid = 'public.inventory_custody_accounts'::regclass
    and conname = 'inventory_custody_accounts_shape_chk';
  if v_custody is null
     or position('reservation' in v_custody) = 0
     or position('in_transit' in v_custody) = 0
     or position('external_reference' in v_custody) = 0 then
    raise exception 'inventory_custody_accountability_constraint_missing_or_incomplete';
  end if;

  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'inventory_custody_accounts'
      and column_name = 'location_id'
      and is_nullable <> 'NO'
  ) then
    raise exception 'inventory_custody_location_must_be_required';
  end if;

  select pg_get_constraintdef(oid) into v_source
  from pg_constraint
  where conrelid = 'public.inventory_movement_lines'::regclass
    and conname = 'inventory_movement_lines_source_shape_chk';
  select pg_get_constraintdef(oid) into v_destination
  from pg_constraint
  where conrelid = 'public.inventory_movement_lines'::regclass
    and conname = 'inventory_movement_lines_destination_shape_chk';
  if v_source is null or position('SOURCE_LOCATION_ID IS NOT NULL' in upper(v_source)) = 0
     or position('SOURCE_CUSTODY_ACCOUNT_ID IS NOT NULL' in upper(v_source)) = 0 then
    raise exception 'inventory_movement_source_requires_location_and_custody';
  end if;
  if v_destination is null or position('DESTINATION_LOCATION_ID IS NOT NULL' in upper(v_destination)) = 0
     or position('DESTINATION_CUSTODY_ACCOUNT_ID IS NOT NULL' in upper(v_destination)) = 0 then
    raise exception 'inventory_movement_destination_requires_location_and_custody';
  end if;

  select pg_get_functiondef('public.inventory_movement_line_insert_guard()'::regprocedure)
    into v_guard;
  if position('v_source_custody_location is distinct from new.source_location_id' in lower(v_guard)) = 0
     or position('v_destination_custody_location is distinct from new.destination_location_id' in lower(v_guard)) = 0 then
    raise exception 'inventory_movement_guard_location_match_missing';
  end if;
end;
$verify$;
