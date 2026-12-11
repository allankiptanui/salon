-- Phase 2 payment schema verification.
-- Run only in a dedicated Supabase staging project after migrations 0008–0014.
do $$
declare
  v_fn text;
  v_provider_constraint text;
  v_functions text[] := array[
    'public.create_mpesa_payment_for_salon(uuid,uuid,uuid,text,integer,text)',
    'public.record_mpesa_stk_request(uuid,text,text)',
    'public.fail_mpesa_payment(uuid,text)',
    'public.process_mpesa_callback(text,text,integer,text,text,numeric,text,jsonb)',
    'public.store_mpesa_callback_for_later(text,text,jsonb)',
    'public.replay_pending_mpesa_callback(text,text)',
    'public.record_salon_balance_payment(uuid,uuid,uuid,text,text,text)',
    'public.record_salon_payment_refund(uuid,uuid,uuid,text,text)',
    'public.expire_unpaid_appointment_holds(uuid,uuid)'
  ];
begin
  if to_regclass('public.salon_payments') is null then raise exception 'FAIL: salon_payments missing'; end if;
  if to_regclass('public.mpesa_callback_inbox') is null then raise exception 'FAIL: mpesa_callback_inbox missing'; end if;
  if not exists(select 1 from information_schema.columns where table_schema='public' and table_name='appointments' and column_name='payment_hold_expires_at') then
    raise exception 'FAIL: appointment payment hold expiry column missing'; end if;
  if not exists(select 1 from pg_trigger where tgrelid='public.appointments'::regclass and tgname='appointments_payment_hold' and not tgisinternal) then
    raise exception 'FAIL: appointment payment hold trigger missing'; end if;
  if to_regprocedure('public.manage_appointment_payment_hold()') is null then
    raise exception 'FAIL: appointment payment hold trigger function missing'; end if;

  if not (select relrowsecurity from pg_class where oid='public.salon_payments'::regclass) then
    raise exception 'FAIL: salon_payments RLS is disabled';
  end if;
  if not (select relrowsecurity from pg_class where oid='public.mpesa_callback_inbox'::regclass) then
    raise exception 'FAIL: callback inbox RLS is disabled';
  end if;

  if has_table_privilege('anon','public.salon_payments','select')
     or has_table_privilege('anon','public.salon_payments','insert')
     or has_table_privilege('anon','public.salon_payments','update')
     or has_table_privilege('anon','public.salon_payments','delete')
     or has_table_privilege('anon','public.salon_payments','truncate')
     or has_table_privilege('anon','public.salon_payments','references')
     or has_table_privilege('anon','public.salon_payments','trigger')
     or has_table_privilege('authenticated','public.salon_payments','select')
     or has_table_privilege('authenticated','public.salon_payments','insert')
     or has_table_privilege('authenticated','public.salon_payments','update')
     or has_table_privilege('authenticated','public.salon_payments','delete')
     or has_table_privilege('authenticated','public.salon_payments','truncate')
     or has_table_privilege('authenticated','public.salon_payments','references')
     or has_table_privilege('authenticated','public.salon_payments','trigger') then
    raise exception 'FAIL: browser roles have payment ledger table privileges';
  end if;
  if has_table_privilege('anon','public.mpesa_callback_inbox','select')
     or has_table_privilege('anon','public.mpesa_callback_inbox','insert')
     or has_table_privilege('anon','public.mpesa_callback_inbox','update')
     or has_table_privilege('anon','public.mpesa_callback_inbox','delete')
     or has_table_privilege('anon','public.mpesa_callback_inbox','truncate')
     or has_table_privilege('anon','public.mpesa_callback_inbox','references')
     or has_table_privilege('anon','public.mpesa_callback_inbox','trigger')
     or has_table_privilege('authenticated','public.mpesa_callback_inbox','select')
     or has_table_privilege('authenticated','public.mpesa_callback_inbox','insert')
     or has_table_privilege('authenticated','public.mpesa_callback_inbox','update')
     or has_table_privilege('authenticated','public.mpesa_callback_inbox','delete')
     or has_table_privilege('authenticated','public.mpesa_callback_inbox','truncate')
     or has_table_privilege('authenticated','public.mpesa_callback_inbox','references')
     or has_table_privilege('authenticated','public.mpesa_callback_inbox','trigger') then
    raise exception 'FAIL: browser roles have callback inbox table privileges';
  end if;

  if not has_table_privilege('service_role','public.salon_payments','select')
     or not has_table_privilege('service_role','public.salon_payments','insert')
     or not has_table_privilege('service_role','public.salon_payments','update')
     or not has_table_privilege('service_role','public.salon_payments','delete') then
    raise exception 'FAIL: service_role lacks payment ledger privileges';
  end if;
  if not has_table_privilege('service_role','public.mpesa_callback_inbox','select')
     or not has_table_privilege('service_role','public.mpesa_callback_inbox','insert')
     or not has_table_privilege('service_role','public.mpesa_callback_inbox','update')
     or not has_table_privilege('service_role','public.mpesa_callback_inbox','delete') then
    raise exception 'FAIL: service_role lacks callback inbox privileges';
  end if;
  if to_regclass('public.mpesa_callback_inbox_id_seq') is not null then
    if not has_sequence_privilege('service_role','public.mpesa_callback_inbox_id_seq','USAGE') then
      raise exception 'FAIL: service_role cannot use callback inbox identity sequence';
    end if;
    if has_sequence_privilege('anon','public.mpesa_callback_inbox_id_seq','USAGE')
       or has_sequence_privilege('authenticated','public.mpesa_callback_inbox_id_seq','USAGE') then
      raise exception 'FAIL: browser role can use callback inbox identity sequence';
    end if;
  end if;
  if to_regclass('public.salon_payments_branch_created') is null
     or to_regclass('public.salon_payments_refunded_at') is null then
    raise exception 'FAIL: Phase 2 payment reporting indexes missing';
  end if;

  if has_function_privilege('anon','public.manage_appointment_payment_hold()','execute')
     or has_function_privilege('authenticated','public.manage_appointment_payment_hold()','execute') then
    raise exception 'FAIL: browser roles can directly execute appointment hold trigger function';
  end if;
  if has_function_privilege('anon','public.handle_new_user()','execute')
     or has_function_privilege('authenticated','public.handle_new_user()','execute') then
    raise exception 'FAIL: browser roles can directly execute auth trigger function';
  end if;
  if has_function_privilege('anon','public.rls_auto_enable()','execute')
     or has_function_privilege('authenticated','public.rls_auto_enable()','execute') then
    raise exception 'FAIL: browser roles can directly execute RLS event trigger function';
  end if;

  foreach v_fn in array v_functions loop
    if to_regprocedure(v_fn) is null then
      raise exception 'FAIL: payment RPC missing: %',v_fn;
    end if;
    if not has_function_privilege('service_role',v_fn,'execute') then
      raise exception 'FAIL: service_role cannot execute %',v_fn;
    end if;
    if not (select p.prosecdef from pg_proc p where p.oid=to_regprocedure(v_fn)) then
      raise exception 'FAIL: payment RPC is not SECURITY DEFINER: %',v_fn;
    end if;
    if not exists (
      select 1 from pg_proc p
      where p.oid=to_regprocedure(v_fn)
        and coalesce(array_to_string(p.proconfig,','),'') like '%search_path=public%'
    ) then
      raise exception 'FAIL: payment RPC has no controlled search_path: %',v_fn;
    end if;
    if has_function_privilege('authenticated',v_fn,'execute')
       or has_function_privilege('anon',v_fn,'execute') then
      raise exception 'FAIL: browser role can execute %',v_fn;
    end if;
  end loop;

  select pg_get_constraintdef(oid) into v_provider_constraint
  from pg_constraint
  where conrelid='public.salon_payments'::regclass
    and conname='salon_payments_provider_check';
  if v_provider_constraint is null
     or v_provider_constraint not like '%cash%'
     or v_provider_constraint not like '%card%'
     or v_provider_constraint not like '%mpesa%' then
    raise exception 'FAIL: payment provider constraint does not allow M-Pesa, cash and card';
  end if;

  raise notice 'PASS: Phase 2 payment ledger, callback inbox, RLS and RPC grants verified';
end $$;
