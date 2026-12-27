-- Structural acceptance for independent Marketplace booking-policy enforcement.
-- Run after the ordered Marketplace migrations in an isolated database.
-- Authenticated behavioral cases still require disposable JWT fixtures.
do $verify$
declare
  v_core text;
  v_booking text;
  v_booking_v2 text;
  v_wrapper text;
begin
  select pg_get_functiondef('private.compute_independent_booking_slots_core(uuid,uuid,date,boolean)'::regprocedure)
    into v_core;
  if v_core is null
     or position('professional_booking_policies' in v_core) = 0
     or position('minimum_notice_hours' in v_core) = 0
     or position('advance_booking_days' in v_core) = 0
     or position('make_interval(hours' in v_core) = 0
     or position('make_interval(days' in v_core) = 0
     or position('owner_profile.suspended_at' in v_core) = 0
     or position('owner_profile.deleted_at' in v_core) = 0 then
    raise exception 'marketplace_slot_core_policy_or_owner_guard_missing';
  end if;

  select pg_get_functiondef('private.compute_independent_booking_slots(uuid,uuid,date)'::regprocedure)
    into v_wrapper;
  if v_wrapper is null or position('compute_independent_booking_slots_core' in v_wrapper) = 0 then
    raise exception 'marketplace_booking_slot_wrapper_not_using_guarded_core';
  end if;

  select pg_get_functiondef('private.confirm_independent_booking(uuid,text,uuid)'::regprocedure)
    into v_booking;
  if v_booking is null
     or position('owner_profile.suspended_at' in v_booking) = 0
     or position('owner_profile.deleted_at' in v_booking) = 0 then
    raise exception 'legacy_marketplace_confirmation_owner_guard_missing';
  end if;

  select pg_get_functiondef(
    'private.confirm_independent_booking_v2(uuid,text,text,uuid,uuid,text,numeric,numeric,text)'::regprocedure
  ) into v_booking_v2;
  if v_booking_v2 is null
     or position('owner_profile.suspended_at' in v_booking_v2) = 0
     or position('owner_profile.deleted_at' in v_booking_v2) = 0 then
    raise exception 'current_marketplace_confirmation_owner_guard_missing';
  end if;
end;
$verify$;

select
  has_function_privilege('authenticated',
    'private.compute_independent_booking_slots(uuid,uuid,date)', 'EXECUTE')
    as authenticated_booking_slot_execute,
  has_function_privilege('anon',
    'private.compute_independent_booking_slots(uuid,uuid,date)', 'EXECUTE')
    as anon_booking_slot_execute,
  has_function_privilege('authenticated',
    'private.confirm_independent_booking(uuid,text,uuid)', 'EXECUTE')
    as authenticated_legacy_confirm_execute,
  has_function_privilege('anon',
    'private.confirm_independent_booking(uuid,text,uuid)', 'EXECUTE')
    as anon_legacy_confirm_execute;
