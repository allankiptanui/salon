-- Read-only catalog acceptance for Phase 2C-4.
do $$
declare
  v_definition text;
begin
  if not exists (
    select 1 from supabase_migrations.schema_migrations
    where name='independent_booking_cancellation_rescheduling_v1'
  ) then raise exception 'phase_2c4_migration_not_recorded'; end if;

  if not exists (
    select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='public' and c.relname='independent_booking_reschedule_requests'
      and c.relrowsecurity
  ) then raise exception 'reschedule_request_rls_missing'; end if;

  if has_table_privilege('anon','public.independent_booking_reschedule_requests','SELECT')
     or has_table_privilege('authenticated','public.independent_booking_reschedule_requests','SELECT') then
    raise exception 'reschedule_request_direct_select_must_be_denied';
  end if;

  if has_function_privilege('anon','public.request_independent_booking_reschedule(uuid,timestamptz,text)','EXECUTE')
     or has_function_privilege('anon','public.provider_reschedule_independent_booking(uuid,timestamptz,text,text)','EXECUTE')
     or has_function_privilege('anon','public.respond_independent_booking_reschedule(uuid,text,text)','EXECUTE') then
    raise exception 'anonymous_reschedule_execution_must_be_denied';
  end if;

  if not has_function_privilege('authenticated','public.request_independent_booking_reschedule(uuid,timestamptz,text)','EXECUTE')
     or not has_function_privilege('authenticated','public.provider_reschedule_independent_booking(uuid,timestamptz,text,text)','EXECUTE')
     or not has_function_privilege('authenticated','public.respond_independent_booking_reschedule(uuid,text,text)','EXECUTE') then
    raise exception 'authenticated_reschedule_execution_missing';
  end if;

  select pg_get_functiondef('private.cancel_independent_booking(uuid,text)'::regprocedure) into v_definition;
  if position('customer_cancellation_cutoff_passed' in v_definition)=0 then
    raise exception 'customer_cancellation_cutoff_not_enforced';
  end if;

  select pg_get_functiondef('private.request_independent_booking_reschedule(uuid,timestamptz,text)'::regprocedure) into v_definition;
  if position('customer_reschedule_limit_reached' in v_definition)=0
     or position('reschedule_notice_hours' in v_definition)=0
     or position('create_independent_booking_slot_hold' in v_definition)=0 then
    raise exception 'customer_reschedule_guard_missing';
  end if;

  select pg_get_functiondef('private.respond_independent_booking_reschedule(uuid,text,text)'::regprocedure) into v_definition;
  if position('appointment, hold, request' in v_definition)=0 then
    raise exception 'reschedule_lock_order_guard_missing';
  end if;

  select pg_get_functiondef('private.enqueue_independent_booking_notifications()'::regprocedure) into v_definition;
  if position('booking.customer_rescheduled' in v_definition)=0
     or position('moved the pending' in v_definition)=0 then
    raise exception 'pending_customer_reschedule_provider_notification_missing';
  end if;

  if exists (
    select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public'
      and p.proname in ('get_independent_provider_reschedule_requests','get_my_independent_booking_reschedule_requests')
      and p.prosecdef
  ) then raise exception 'public_reschedule_read_rpc_must_be_invoker'; end if;

  if not exists (
    select 1 from supabase_migrations.schema_migrations
    where name='independent_reschedule_read_rpc_invoker_wrappers_v1'
  ) then raise exception 'reschedule_read_wrapper_migration_not_recorded'; end if;

  if not exists (
    select 1 from supabase_migrations.schema_migrations
    where name='independent_customer_booking_professional_timezone_v1'
  ) or not exists (
    select 1 from supabase_migrations.schema_migrations
    where name='notify_provider_customer_pending_reschedule_v1'
  ) or not exists (
    select 1 from supabase_migrations.schema_migrations
    where name='independent_reschedule_request_lock_order_v1'
  ) then raise exception 'phase_2c4_followup_migrations_not_recorded'; end if;

  if not exists (
    select 1 from information_schema.triggers
    where event_object_schema='public'
      and event_object_table='independent_appointment_events'
      and trigger_name='independent_booking_notification_outbox'
  ) then raise exception 'existing_notification_outbox_trigger_missing'; end if;

  raise notice 'Phase 2C-4 catalog acceptance passed';
end $$;
