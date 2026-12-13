-- Phase 2 cash-management verification.
-- Run only AFTER reviewing and applying 0054_branch_cash_management.sql
-- in an isolated local/staging database. This script is read-only.
do $$
declare
  v_fn text;
  v_functions text[] := array[
    'public.cash_actor_can_access_branch(uuid,uuid,uuid,text[])',
    'public.open_cash_drawer_for_salon(uuid,uuid,uuid,integer)',
    'public.record_cash_payment_for_salon(uuid,uuid,uuid,uuid,integer,text,boolean)',
    'public.add_cash_expense_for_salon(uuid,uuid,uuid,integer,text,text,text)',
    'public.close_cash_drawer_for_salon(uuid,uuid,uuid,integer,text)',
    'public.request_cash_refund_for_salon(uuid,uuid,uuid,text)',
    'public.complete_cash_refund_for_salon(uuid,uuid,uuid,text,uuid,text,boolean)',
    'public.approve_cash_refund_for_salon(uuid,uuid,uuid,uuid,boolean,text,boolean)',
    'public.reconcile_branch_cash_day_for_salon(uuid,uuid,uuid,date,integer,text)',
    'public.book_walk_in_appointment_for_salon(uuid,uuid,uuid,uuid,uuid,uuid,timestamptz,text,text)',
    'public.expire_unpaid_appointment_holds(uuid,uuid,uuid)',
    'public.set_salon_member_role(uuid,uuid,uuid,text)',
    'public.record_salon_payment_refund(uuid,uuid,uuid,text,text)'
  ];
  v_table text;
begin
  foreach v_table in array array[
    'cash_drawer_sessions','cash_drawer_entries','cash_refund_requests','cash_day_reconciliations'
  ] loop
    if to_regclass(format('public.%I',v_table)) is null then
      raise exception 'FAIL: required cash table missing: %',v_table;
    end if;
    if not (select relrowsecurity from pg_class where oid=to_regclass(format('public.%I',v_table))) then
      raise exception 'FAIL: RLS disabled on public.%',v_table;
    end if;
    if has_table_privilege('anon',format('public.%I',v_table),'select')
       or has_table_privilege('anon',format('public.%I',v_table),'insert')
       or has_table_privilege('anon',format('public.%I',v_table),'update')
       or has_table_privilege('anon',format('public.%I',v_table),'delete')
       or has_table_privilege('authenticated',format('public.%I',v_table),'select')
       or has_table_privilege('authenticated',format('public.%I',v_table),'insert')
       or has_table_privilege('authenticated',format('public.%I',v_table),'update')
       or has_table_privilege('authenticated',format('public.%I',v_table),'delete') then
      raise exception 'FAIL: browser role has direct privileges on public.%',v_table;
    end if;
    if not has_table_privilege('service_role',format('public.%I',v_table),'select')
       or not has_table_privilege('service_role',format('public.%I',v_table),'insert')
       or not has_table_privilege('service_role',format('public.%I',v_table),'update')
       or not has_table_privilege('service_role',format('public.%I',v_table),'delete') then
      raise exception 'FAIL: service_role privileges incomplete on public.%',v_table;
    end if;
  end loop;

  if to_regclass('public.cash_receipt_seq') is null then
    raise exception 'FAIL: cash receipt sequence missing';
  end if;
  if not has_sequence_privilege('service_role','public.cash_receipt_seq','USAGE')
     or has_sequence_privilege('anon','public.cash_receipt_seq','USAGE')
     or has_sequence_privilege('authenticated','public.cash_receipt_seq','USAGE') then
    raise exception 'FAIL: cash receipt sequence grants are incorrect';
  end if;

  if to_regclass('public.cash_drawer_one_open_per_branch') is null
     or to_regclass('public.cash_drawer_entries_session_date') is null
     or to_regclass('public.cash_refund_inbox_idx') is null
     or to_regclass('public.cash_day_reconciliation_date') is null
     or to_regclass('public.salon_payments_receipt_number_uq') is null then
    raise exception 'FAIL: one or more cash-management indexes are missing';
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid='public.appointments'::regclass
      and conname='appointments_no_overlapping_active'
      and contype='x'
  ) then raise exception 'FAIL: active appointment overlap exclusion constraint missing'; end if;

  if not exists (
    select 1 from information_schema.columns
    where table_schema='public' and table_name='salon_payments' and column_name='receipt_number'
  ) or not exists (
    select 1 from information_schema.columns
    where table_schema='public' and table_name='salon_payments' and column_name='amount_received'
  ) or not exists (
    select 1 from information_schema.columns
    where table_schema='public' and table_name='salon_payments' and column_name='collected_by'
  ) or not exists (
    select 1 from information_schema.columns
    where table_schema='public' and table_name='salon_payments' and column_name='cash_drawer_session_id'
  ) then raise exception 'FAIL: cash receipt/payment ledger columns missing'; end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid='public.profiles'::regclass
      and conname='profiles_role_check'
      and pg_get_constraintdef(oid) like '%receptionist%'
  ) then raise exception 'FAIL: receptionist profile role constraint missing'; end if;
  if not exists (
    select 1 from pg_constraint
    where conrelid='public.salon_memberships'::regclass
      and conname='salon_memberships_role_check'
      and pg_get_constraintdef(oid) like '%receptionist%'
  ) then raise exception 'FAIL: receptionist membership role constraint missing'; end if;

  foreach v_fn in array v_functions loop
    if to_regprocedure(v_fn) is null then
      raise exception 'FAIL: cash-management RPC missing: %',v_fn;
    end if;
    if not has_function_privilege('service_role',v_fn,'execute') then
      raise exception 'FAIL: service_role cannot execute %',v_fn;
    end if;
    if has_function_privilege('anon',v_fn,'execute')
       or has_function_privilege('authenticated',v_fn,'execute') then
      raise exception 'FAIL: browser role can execute privileged RPC %',v_fn;
    end if;
    if not (select prosecdef from pg_proc where oid=to_regprocedure(v_fn)) then
      raise exception 'FAIL: expected SECURITY DEFINER RPC: %',v_fn;
    end if;
    if not exists (
      select 1 from pg_proc
      where oid=to_regprocedure(v_fn)
        and coalesce(array_to_string(proconfig,','),'') like '%search_path=public%'
    ) then raise exception 'FAIL: RPC search_path is not pinned: %',v_fn; end if;
  end loop;

  raise notice 'PASS: cash drawer, cash ledger, receipts, refunds, walk-ins, RLS and RPC grants verified';
end $$;
