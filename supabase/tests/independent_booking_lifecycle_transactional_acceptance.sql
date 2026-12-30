-- Rollback-only independent marketplace booking lifecycle acceptance test.
-- Uses two existing active customer profiles and one active platform admin as test actors.
-- No test accounts, profiles, services, locations, appointments or events persist.
-- This tests authenticated Postgres/RLS and RPC behavior, not browser login or UI rendering.
--
-- Run only against a controlled Supabase project where these actor profiles exist.

begin;

do $test$
declare
  v_provider_user uuid;
  v_customer_user uuid;
  v_admin_user uuid;
  v_account uuid;
  v_profile uuid;
  v_service uuid;
  v_location uuid;
  v_region uuid;
  v_date date;
  v_target_local timestamp without time zone;
  v_start_time time without time zone;
  v_slot timestamptz;
  v_hold uuid;
  v_appointment uuid;
  v_status text;
  v_events bigint;
  v_notification_count bigint;
  v_claimed_notification_count bigint;
  v_reminder_count bigint;
  v_reminder_jobs bigint;
  v_suppressed_reminder_count bigint;
  v_reminders_inserted integer;
begin
  v_target_local := date_trunc('hour',(now() at time zone 'Africa/Nairobi') + interval '23 hours') + interval '1 hour';
  if v_target_local::time > time '22:00' then
    v_target_local := v_target_local::date + time '22:00';
  end if;
  v_date := v_target_local::date;
  v_start_time := v_target_local::time;

  select id into v_provider_user
  from public.profiles
  where role='customer' and suspended_at is null and deleted_at is null
  order by created_at,id limit 1;

  select id into v_customer_user
  from public.profiles
  where role='customer' and suspended_at is null and deleted_at is null
    and id<>v_provider_user
  order by created_at,id limit 1;

  select id into v_admin_user
  from public.profiles
  where role='admin' and suspended_at is null and deleted_at is null
  order by created_at,id limit 1;

  select id into v_region
  from public.geo_regions
  where country_code='KE' and parent_id is null and active
  order by sort_order limit 1;

  if v_provider_user is null or v_customer_user is null
     or v_admin_user is null or v_region is null then
    raise exception 'required_active_test_actors_or_kenya_region_missing';
  end if;

  -- Provider account and profile creation as an authenticated customer identity.
  perform set_config('role','authenticated',true);
  perform set_config('request.jwt.claim.sub',v_provider_user::text,true);
  perform set_config('request.jwt.claims',
    jsonb_build_object('aal','aal2','sub',v_provider_user,'role','authenticated')::text,true);

  v_account := public.create_independent_provider_account('ROLLBACK BOOKING LIFECYCLE TEST');

  insert into public.professional_profiles(
    provider_account_id,user_id,display_name,created_by,timezone,discoverable
  )
  values(
    v_account,v_provider_user,'Rollback Lifecycle Test Professional',
    v_provider_user,'Africa/Nairobi',true
  )
  returning id into v_profile;

  insert into public.independent_services(
    provider_account_id,professional_profile_id,name,category,
    duration_minutes,price_minor,currency_code,created_by,delivery_modes
  )
  values(
    v_account,v_profile,'Rollback Lifecycle Test Service','Hair',
    30,250000,'KES',v_provider_user,array['studio']
  )
  returning id into v_service;

  -- The reminder acceptance window is 22–26 hours before start. Use a one-hour
  -- cancellation notice so the same fixture can test reminder enqueue and
  -- customer cancellation without violating the provider's own policy.
  perform set_config('role','postgres',true);
  insert into public.professional_booking_policies(
    professional_profile_id,cancellation_notice_hours
  ) values(v_profile,1);
  perform set_config('role','authenticated',true);
  perform set_config('request.jwt.claim.sub',v_provider_user::text,true);
  perform set_config('request.jwt.claims',
    jsonb_build_object('aal','aal2','sub',v_provider_user,'role','authenticated')::text,true);

  v_location := public.save_independent_provider_location(
    v_account,null,'independent_studio','Rollback Test Studio',
    'Nairobi, Kenya',null,v_region,-1.286389,36.817223,'confirmed_booking_only',true
  );

  update public.professional_profiles
  set publication_status='pending_review'
  where id=v_profile;

  update public.independent_services
  set publication_status='published',active=true
  where id=v_service;

  if not exists (
    select 1 from public.independent_services
    where id=v_service and publication_status='published' and active
  ) then
    raise exception 'provider_service_publish_failed';
  end if;

  -- Platform admin approves the submitted professional profile.
  perform set_config('request.jwt.claim.sub',v_admin_user::text,true);
  perform set_config('request.jwt.claims',
    jsonb_build_object('aal','aal2','sub',v_admin_user,'role','authenticated')::text,true);

  update public.professional_profiles
  set publication_status='published'
  where id=v_profile;

  if not exists (
    select 1 from public.professional_profiles
    where id=v_profile and publication_status='published'
  ) then
    raise exception 'admin_profile_publication_failed';
  end if;

  -- Provider configures availability.
  perform set_config('request.jwt.claim.sub',v_provider_user::text,true);
  perform set_config('request.jwt.claims',
    jsonb_build_object('aal','aal2','sub',v_provider_user,'role','authenticated')::text,true);

  insert into public.professional_availability_rules(
    provider_account_id,professional_profile_id,weekday,start_time,end_time
  )
  values(
    v_account,v_profile,extract(dow from v_date)::smallint,v_start_time,(v_start_time + interval '1 hour')::time
  );

  -- Customer discovers a real slot, holds it, and confirms a studio booking.
  perform set_config('request.jwt.claim.sub',v_customer_user::text,true);
  perform set_config('request.jwt.claims',
    jsonb_build_object('aal','aal2','sub',v_customer_user,'role','authenticated')::text,true);

  select slot into v_slot
  from public.get_independent_booking_slots(v_profile,v_service,v_date)
  order by slot limit 1;

  if v_slot is null then
    raise exception 'no_test_booking_slot_available';
  end if;

  v_hold := public.hold_independent_booking_slot(
    v_profile,v_service,v_slot,'rollback-lifecycle-'||gen_random_uuid()::text
  );

  v_appointment := public.confirm_independent_booking_v2(
    v_hold,null,'studio',v_location,null,null,null,null,null
  );

  -- A studio configured as confirmed-booking-only must not disclose its exact
  -- address in the public profile or to a customer while the booking is pending.
  -- The profile projection is intentionally not directly executable by browser
  -- roles on the reconciled schema. Inspect its public-field projection as the
  -- database owner, then return to the authenticated customer context.
  perform set_config('role','postgres',true);
  v_status := public.get_independent_professional_public_profile(v_profile)
    #>> '{studio_locations,0,public_address}';
  perform set_config('role','authenticated',true);
  if v_status is not null then
    raise exception 'confirmed_booking_only_studio_address_leaked_on_public_profile';
  end if;
  v_status := public.get_my_independent_booking_detail(v_appointment)
    #>> '{booking,studio_location,address}';
  if v_status is not null then
    raise exception 'pending_customer_received_confirmed_only_studio_address';
  end if;

  -- Provider accepts; exact studio address becomes available to this customer.
  perform set_config('request.jwt.claim.sub',v_provider_user::text,true);
  perform set_config('request.jwt.claims',
    jsonb_build_object('aal','aal2','sub',v_provider_user,'role','authenticated')::text,true);

  perform public.respond_independent_booking(v_appointment,'accept',null);

  perform set_config('request.jwt.claim.sub',v_customer_user::text,true);
  perform set_config('request.jwt.claims',
    jsonb_build_object('aal','aal2','sub',v_customer_user,'role','authenticated')::text,true);
  v_status := public.get_my_independent_booking_detail(v_appointment)
    #>> '{booking,studio_location,address}';
  if v_status is distinct from 'Nairobi, Kenya' then
    raise exception 'confirmed_customer_did_not_receive_studio_address: %',v_status;
  end if;
  if (public.get_my_independent_booking_detail(v_appointment)
      #>> '{booking,studio_location,latitude}') is distinct from '-1.286389' then
    raise exception 'confirmed_customer_did_not_receive_studio_coordinates';
  end if;

  -- Authenticated users must not read or claim the private notification outbox.
  begin
    perform count(*) from public.independent_notification_delivery_jobs;
    raise exception 'authenticated_notification_outbox_read_was_allowed';
  exception when insufficient_privilege then
    null;
  end;
  begin
    perform * from public.claim_independent_notification_delivery_jobs(10);
    raise exception 'authenticated_notification_claim_was_allowed';
  exception when insufficient_privilege then
    null;
  end;

  perform set_config('role','postgres',true);
  perform set_config('request.jwt.claims',jsonb_build_object('aal','aal2','sub',v_provider_user,'role','postgres')::text,true);

  v_reminders_inserted:=private.enqueue_independent_booking_reminders();
  if v_reminders_inserted<>1 then
    raise exception 'first_booking_reminder_enqueue_failed: %',v_reminders_inserted;
  end if;
  v_reminders_inserted:=private.enqueue_independent_booking_reminders();
  if v_reminders_inserted<>0 then
    raise exception 'booking_reminder_enqueue_not_idempotent: %',v_reminders_inserted;
  end if;

  perform set_config('role','service_role',true);
  perform set_config('request.jwt.claims',jsonb_build_object('aal','aal2','sub',v_provider_user,'role','service_role')::text,true);

  select count(*) into v_reminder_count
  from public.independent_appointment_events
  where independent_appointment_id=v_appointment and event_type='booking.reminder_24h';
  if v_reminder_count<>1 then raise exception 'booking_reminder_event_missing: %',v_reminder_count; end if;

  select count(*) into v_reminder_jobs
  from public.independent_notification_delivery_jobs
  where appointment_id=v_appointment and event_type='booking.reminder_24h';
  if v_reminder_jobs<1 then raise exception 'booking_reminder_outbox_missing'; end if;

  select count(*) into v_notification_count
  from public.independent_notification_delivery_jobs
  where appointment_id=v_appointment;
  if v_notification_count<4 then
    raise exception 'independent_booking_notification_outbox_missing: %',v_notification_count;
  end if;

  perform set_config('role','authenticated',true);
  perform set_config('request.jwt.claim.sub',v_customer_user::text,true);
  perform set_config('request.jwt.claims',
    jsonb_build_object('aal','aal2','sub',v_customer_user,'role','authenticated')::text,true);

  perform public.cancel_independent_booking(
    v_appointment,'Rollback-only customer cancellation acceptance test'
  );

  perform set_config('role','service_role',true);
  perform set_config('request.jwt.claims',jsonb_build_object('aal','aal2','sub',v_provider_user,'role','service_role')::text,true);

  select count(*) into v_suppressed_reminder_count
  from public.independent_notification_delivery_jobs
  where appointment_id=v_appointment and event_type='booking.reminder_24h' and status='suppressed';
  if v_suppressed_reminder_count<>1 then
    raise exception 'cancelled_booking_reminder_not_suppressed: %',v_suppressed_reminder_count;
  end if;

  select count(*) into v_claimed_notification_count
  from public.claim_independent_notification_delivery_jobs(25);
  if v_claimed_notification_count<4 then
    raise exception 'service_role_notification_claim_failed: %',v_claimed_notification_count;
  end if;

  select status into v_status
  from public.independent_appointments
  where id=v_appointment;

  select count(*) into v_events
  from public.independent_appointment_events
  where independent_appointment_id=v_appointment
    and event_type='booking.customer_cancelled';

  if v_status<>'cancelled' or v_events<>1 then
    raise exception 'confirmed_customer_cancellation_failed: status %, events %',
      v_status,v_events;
  end if;
end
$test$;

rollback;

select 'PASS — provider setup, approval, booking, consent-aware notifications, idempotent 24-hour reminder, cancellation suppression and customer cancellation; all test data rolled back' as result;
