-- Phase F-I database verification for the final integration pass.
-- Run in the local Supabase SQL editor after applying all project migrations.
do $$
declare
  v_table text;
  v_fn text;
  v_tables text[] := array[
    'appointment_replacement_requests',
    'customer_family_link_requests',
    'cash_expense_limits',
    'cash_expense_approval_requests',
    'cash_drawer_open_requests',
    'cash_drawer_entries',
    'cash_day_reconciliations'
  ];
  v_functions text[] := array[
    'public.record_workforce_time_for_salon(uuid,uuid,uuid,uuid,text,text)',
    'public.request_appointment_replacement_for_salon(uuid,uuid,uuid,text)',
    'public.propose_appointment_replacement_for_salon(uuid,uuid,uuid,uuid)',
    'public.respond_appointment_replacement_for_salon(uuid,uuid,uuid,boolean)',
    'public.decide_appointment_replacement_for_salon(uuid,uuid,uuid,boolean,text)',
    'public.set_manager_staff_active(uuid,uuid,uuid,boolean,text)',
    'public.decide_cash_expense_request_for_salon(uuid,uuid,uuid,boolean,text)',
    'public.decide_cash_drawer_open_request_for_salon(uuid,uuid,uuid,boolean,text)',
    'public.open_cash_drawer_for_salon(uuid,uuid,uuid,integer)'
  ];
begin
  foreach v_table in array v_tables loop
    if to_regclass(format('public.%I',v_table)) is null then
      raise exception 'FAIL: required Phase F-I table is missing: %',v_table;
    end if;
    if not (select relrowsecurity from pg_class where oid=to_regclass(format('public.%I',v_table))) then
      raise exception 'FAIL: RLS is disabled on public.%',v_table;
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
  end loop;

  foreach v_fn in array v_functions loop
    if to_regprocedure(v_fn) is null then raise exception 'FAIL: required RPC missing: %',v_fn; end if;
    if not has_function_privilege('service_role',v_fn,'execute') then raise exception 'FAIL: service_role cannot execute %',v_fn; end if;
    if has_function_privilege('anon',v_fn,'execute') or has_function_privilege('authenticated',v_fn,'execute') then
      raise exception 'FAIL: browser role can execute privileged RPC %',v_fn;
    end if;
    if not (select prosecdef from pg_proc where oid=to_regprocedure(v_fn)) then
      raise exception 'FAIL: expected SECURITY DEFINER RPC: %',v_fn;
    end if;
    if not exists(select 1 from pg_proc where oid=to_regprocedure(v_fn)
      and coalesce(array_to_string(proconfig,','),'') like '%search_path=public%') then
      raise exception 'FAIL: RPC search_path is not pinned: %',v_fn;
    end if;
  end loop;

  if not exists(select 1 from information_schema.columns where table_schema='public' and table_name='profiles' and column_name='global_suspension_reason')
     or not exists(select 1 from information_schema.columns where table_schema='public' and table_name='profiles' and column_name='global_suspended_by') then
    raise exception 'FAIL: global account suspension audit columns are missing';
  end if;
  if not exists(select 1 from information_schema.columns where table_schema='public' and table_name='customer_family_members' and column_name='linked_customer_id')
     or not exists(select 1 from information_schema.columns where table_schema='public' and table_name='customer_family_members' and column_name='link_status') then
    raise exception 'FAIL: verified family-link columns are missing';
  end if;
  if to_regclass('public.appointment_replacement_one_open_per_appointment') is null
     or to_regclass('public.customer_family_link_pending_unique') is null
     or to_regclass('public.cash_expense_approval_inbox_idx') is null
     or to_regclass('public.cash_drawer_one_pending_open_request') is null then
    raise exception 'FAIL: a required Phase F-I concurrency/index guard is missing';
  end if;
  if not exists(select 1 from pg_constraint where conrelid='public.appointment_replacement_requests'::regclass
    and pg_get_constraintdef(oid) like '%customer_status%' and pg_get_constraintdef(oid) like '%accepted%') then
    raise exception 'FAIL: replacement consent status constraint is missing';
  end if;
  raise notice 'PASS: Phase F-I tables, RLS, RPC grants, search_path, identity/access columns and concurrency indexes verified';
end $$;
