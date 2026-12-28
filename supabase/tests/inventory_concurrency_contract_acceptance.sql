-- Concurrency/idempotency safety contract for inventory lifecycle RPCs.
-- This verifies database-enforced serialization primitives are present. It is
-- intentionally not represented as a multi-session load/stress test.
begin;

do $inventory_concurrency_contract$
declare
  v_def text;
  v_unique_constraint boolean;
  v_functions text[] := array[
    'inventory_approve_transfer_v1',
    'inventory_dispatch_transfer_v1',
    'inventory_receive_transfer_v1',
    'inventory_submit_transfer_reconciliation_v1'
  ];
  v_name text;
begin
  select exists (
    select 1
    from pg_constraint c
    where c.conrelid='public.inventory_idempotency'::regclass
      and c.conname='inventory_idempotency_scope_uq'
      and c.contype='u'
  ) into v_unique_constraint;
  if not v_unique_constraint then
    raise exception 'inventory_idempotency_scope_unique_constraint_missing';
  end if;

  foreach v_name in array v_functions loop
    select pg_get_functiondef(p.oid) into v_def
    from pg_proc p
    join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='private' and p.proname=v_name
    order by p.oid desc limit 1;

    if v_def is null then
      raise exception 'inventory_concurrency_rpc_missing: %',v_name;
    end if;
    if position('FOR UPDATE' in upper(v_def))=0 then
      raise exception 'inventory_concurrency_row_lock_missing: %',v_name;
    end if;
  end loop;

  -- The request path uses the unique idempotency scope to serialize concurrent
  -- inserts, then locks the winning row before replay/mismatch evaluation.
  select pg_get_functiondef(p.oid) into v_def
  from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='private' and p.proname='inventory_request_transfer_v1'
  order by p.oid desc limit 1;
  if v_def is null
     or position('ON CONFLICT' in upper(v_def))=0
     or position('FOR UPDATE' in upper(v_def))=0
     or position('REQUEST_SHA256' in upper(v_def))=0 then
    raise exception 'inventory_transfer_request_idempotency_serialization_missing';
  end if;

  -- Receipt and shortage submission must both lock the transfer header before
  -- changing quantities or reconciliation state.
  foreach v_name in array array[
    'inventory_receive_transfer_v1',
    'inventory_submit_transfer_reconciliation_v1'
  ] loop
    select pg_get_functiondef(p.oid) into v_def
    from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='private' and p.proname=v_name
    order by p.oid desc limit 1;
    if position('FOR UPDATE' in upper(v_def))=0
       or position('INVENTORY_MOVEMENT_HEADERS' in upper(v_def))=0 then
      raise exception 'inventory_transfer_header_serialization_missing: %',v_name;
    end if;
  end loop;
end
$inventory_concurrency_contract$;

rollback;
