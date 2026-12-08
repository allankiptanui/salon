-- Read-only verification for 20261209010000_staff_break_return_readiness_corrections.sql.
-- Run against the local/test Supabase project after applying the migration.

select
  to_regclass('public.staff_break_return_requests') as break_return_requests,
  to_regclass('public.staff_break_correction_requests') as break_correction_requests;

select table_name, column_name, data_type, column_default
from information_schema.columns
where table_schema='public'
  and ((table_name='staff_time_entries' and column_name='ready_for_bookings_at')
    or table_name in ('staff_break_return_requests','staff_break_correction_requests'))
order by table_name, ordinal_position;

select c.relname as table_name, c.relrowsecurity as rls_enabled
from pg_class c join pg_namespace n on n.oid=c.relnamespace
where n.nspname='public'
  and c.relname in ('staff_break_return_requests','staff_break_correction_requests');

select
  p.proname,
  has_function_privilege('anon',p.oid,'EXECUTE') as anon_can_execute,
  has_function_privilege('authenticated',p.oid,'EXECUTE') as authenticated_can_execute,
  has_function_privilege('service_role',p.oid,'EXECUTE') as service_role_can_execute
from pg_proc p join pg_namespace n on n.oid=p.pronamespace
where n.nspname='public'
  and p.proname in (
    'request_staff_break_return_for_salon',
    'respond_staff_break_return_for_salon',
    'confirm_staff_ready_for_bookings_for_salon',
    'submit_staff_break_correction_for_salon',
    'review_staff_break_correction_for_salon',
    'get_slots_for_salon'
  )
order by p.proname;

select
  position('ready_for_bookings_at is null' in pg_get_functiondef('public.get_slots_for_salon(uuid,uuid,uuid,uuid,date)'::regprocedure)) > 0
    as slot_function_enforces_readiness;

select
  tgname,
  pg_get_triggerdef(oid) as trigger_definition
from pg_trigger
where tgrelid='public.appointments'::regclass
  and not tgisinternal
  and tgname='appointments_require_staff_booking_readiness';

select
  has_table_privilege('service_role','public.staff_break_return_requests','SELECT') as service_role_can_read_return_requests,
  has_table_privilege('service_role','public.staff_break_correction_requests','SELECT') as service_role_can_read_correction_requests;
