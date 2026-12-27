-- Read-only verification for the Inventory tenant dependency and 17-table schema.
-- Run only after the two Inventory foundation migrations have been applied to
-- an isolated database. This script performs assertions and changes no data.

do $verify$
declare
  v_expected text[] := array[
    'inventory_units','inventory_categories','inventory_products','inventory_variants',
    'inventory_packaging','inventory_barcodes','inventory_price_history','inventory_locations',
    'inventory_custody_accounts','inventory_batches','inventory_quality_events',
    'inventory_movement_headers','inventory_movement_lines','inventory_stock_balances',
    'inventory_idempotency','inventory_branch_costing','inventory_control_events'
  ];
  v_missing text[];
  v_unprotected text[];
  v_table text;
begin
  if to_regclass('public.salons') is null
     or to_regclass('public.salon_branches') is null
     or to_regclass('public.salon_memberships') is null
     or to_regclass('public.salon_customers') is null
     or to_regclass('public.salon_branch_assignments') is null then
    raise exception 'inventory_tenant_dependencies_missing';
  end if;

  select array_agg(t) into v_missing
  from unnest(v_expected) as t
  where to_regclass('public.' || t) is null;
  if v_missing is not null then
    raise exception 'inventory_tables_missing: %', array_to_string(v_missing, ', ');
  end if;

  select array_agg(c.relname) into v_unprotected
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public'
    and c.relname = any(v_expected)
    and c.relkind = 'r'
    and not c.relrowsecurity;
  if v_unprotected is not null then
    raise exception 'inventory_rls_disabled: %', array_to_string(v_unprotected, ', ');
  end if;

  foreach v_table in array v_expected loop
    if has_table_privilege('anon', 'public.' || v_table, 'SELECT')
       or has_table_privilege('anon', 'public.' || v_table, 'INSERT')
       or has_table_privilege('anon', 'public.' || v_table, 'UPDATE')
       or has_table_privilege('anon', 'public.' || v_table, 'DELETE')
       or has_table_privilege('authenticated', 'public.' || v_table, 'SELECT')
       or has_table_privilege('authenticated', 'public.' || v_table, 'INSERT')
       or has_table_privilege('authenticated', 'public.' || v_table, 'UPDATE')
       or has_table_privilege('authenticated', 'public.' || v_table, 'DELETE') then
      raise exception 'browser_role_has_inventory_table_privilege: %', v_table;
    end if;
  end loop;

  if has_table_privilege('service_role','public.inventory_movement_lines','UPDATE')
     or has_table_privilege('service_role','public.inventory_movement_lines','DELETE')
     or has_table_privilege('service_role','public.inventory_stock_balances','INSERT')
     or has_table_privilege('service_role','public.inventory_stock_balances','UPDATE')
     or has_table_privilege('service_role','public.inventory_stock_balances','DELETE')
     or has_table_privilege('service_role','public.inventory_branch_costing','INSERT')
     or has_table_privilege('service_role','public.inventory_branch_costing','UPDATE')
     or has_table_privilege('service_role','public.inventory_branch_costing','DELETE')
     or has_table_privilege('service_role','public.inventory_control_events','UPDATE')
     or has_table_privilege('service_role','public.inventory_control_events','DELETE') then
    raise exception 'service_role_direct_ledger_or_projection_write_granted';
  end if;

  if not exists (
    select 1 from pg_trigger
    where tgrelid = 'public.inventory_movement_lines'::regclass
      and tgname = 'inventory_movement_lines_immutable' and not tgisinternal
  ) then raise exception 'inventory_movement_lines_immutable_trigger_missing'; end if;

  if not exists (
    select 1 from pg_trigger
    where tgrelid = 'public.inventory_control_events'::regclass
      and tgname = 'inventory_control_events_immutable' and not tgisinternal
  ) then raise exception 'inventory_control_events_immutable_trigger_missing'; end if;

  if not exists (
    select 1 from pg_trigger
    where tgrelid = 'public.inventory_idempotency'::regclass
      and tgname = 'inventory_idempotency_identity_immutable' and not tgisinternal
  ) then raise exception 'inventory_idempotency_identity_trigger_missing'; end if;

  if to_regclass('public.inventory_stock_balances_identity_uq') is null then
    raise exception 'inventory_stock_balance_identity_index_missing';
  end if;

  if to_regclass('public.inventory_usable_stock_v1') is null then
    raise exception 'inventory_usable_stock_view_missing';
  end if;

  if not has_table_privilege('service_role','public.inventory_usable_stock_v1','SELECT') then
    raise exception 'inventory_usable_stock_view_not_readable_by_service_role';
  end if;

  if has_table_privilege('anon','public.inventory_usable_stock_v1','SELECT')
     or has_table_privilege('authenticated','public.inventory_usable_stock_v1','SELECT') then
    raise exception 'inventory_usable_stock_view_exposed_to_browser';
  end if;
end;
$verify$;

-- Human-readable postcondition summary.
select
  (select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace
   where n.nspname='public' and c.relname like 'inventory_%' and c.relkind='r') as inventory_table_count,
  (select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace
   where n.nspname='public' and c.relname like 'inventory_%' and c.relkind='r' and c.relrowsecurity) as inventory_rls_enabled_count,
  (select count(*) from public.salons where slug='lilland-salon') as default_salon_count,
  (select count(*) from public.salon_branches b join public.salons s on s.id=b.salon_id
   where s.slug='lilland-salon' and b.is_primary and b.active) as active_primary_branch_count;
