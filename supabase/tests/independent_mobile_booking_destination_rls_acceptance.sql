-- Rollback-only mobile booking destination RLS regression.
-- Enables RLS only inside this transaction; the final ROLLBACK restores the live setting.
-- Exercises customer/provider authorization, unrelated-user denial, anonymous RPC denial,
-- direct-table privilege denial, and successful mobile booking confirmation.
-- This is a database/RPC regression, not browser/E2E coverage.

begin;

do $test$
declare
  v_provider_user uuid;
  v_customer_user uuid;
  v_outsider_user uuid;
  v_admin_user uuid;
  v_account uuid;
  v_unrelated_provider_account uuid;
  v_profile uuid;
  v_service uuid;
  v_region uuid;
  v_location uuid;
  v_date date;
  v_target_local timestamp without time zone;
  v_start_time time without time zone;
  v_slot timestamptz;
  v_hold uuid;
  v_appointment uuid;
  v_destination record;
  v_destination_count integer;
  v_detail jsonb;
  v_provider_bookings jsonb;
  v_expected_phone text;
  v_expected_email text;
  v_select_denied boolean := false;
  v_insert_denied boolean := false;
  v_anon_denied boolean := false;
begin
  -- Choose three distinct active customers: provider owner, booking customer, outsider.
  select id into v_provider_user
  from public.profiles
  where role='customer' and suspended_at is null and deleted_at is null
  order by created_at,id limit 1;

  select id into v_customer_user
  from public.profiles
  where role='customer' and suspended_at is null and deleted_at is null
    and id<>v_provider_user
  order by created_at,id limit 1;

  select id into v_outsider_user
  from public.profiles
  where role='customer' and suspended_at is null and deleted_at is null
    and id not in (v_provider_user,v_customer_user)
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
     or v_outsider_user is null or v_admin_user is null or v_region is null then
    raise exception 'required_active_test_actors_or_kenya_region_missing';
  end if;

  -- This DDL is transaction-scoped and is undone by the ROLLBACK below.
  alter table private.independent_booking_destinations enable row level security;

  if not (
    select c.relrowsecurity and not c.relforcerowsecurity
    from pg_class c
    join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='private' and c.relname='independent_booking_destinations'
  ) then
    raise exception 'destination_rls_not_enabled_without_force';
  end if;

  -- Provider account/profile/service setup.
  perform set_config('role','authenticated',true);
  perform set_config('request.jwt.claim.sub',v_provider_user::text,true);
  perform set_config('request.jwt.claims',
    jsonb_build_object('aal','aal2','sub',v_provider_user,'role','authenticated')::text,true);

  v_account := public.create_independent_provider_account('ROLLBACK MOBILE DESTINATION RLS TEST');

  insert into public.professional_profiles(
    provider_account_id,user_id,display_name,created_by,timezone,discoverable
  )
  values(
    v_account,v_provider_user,'Rollback Mobile RLS Professional',
    v_provider_user,'Africa/Nairobi',true
  )
  returning id into v_profile;

  insert into public.independent_services(
    provider_account_id,professional_profile_id,name,category,
    duration_minutes,price_minor,currency_code,created_by,delivery_modes
  )
  values(
    v_account,v_profile,'Rollback Mobile RLS Service','Hair',
    30,250000,'KES',v_provider_user,array['mobile']
  )
  returning id into v_service;

  -- Keep cancellation within the provider's one-hour notice policy.
  perform set_config('role','postgres',true);
  insert into public.professional_booking_policies(
    professional_profile_id,cancellation_notice_hours
  ) values(v_profile,1);
  perform set_config('role','authenticated',true);
  perform set_config('request.jwt.claim.sub',v_provider_user::text,true);
  perform set_config('request.jwt.claims',
    jsonb_build_object('aal','aal2','sub',v_provider_user,'role','authenticated')::text,true);

  -- Submit profile for moderation before the admin approval transition.
  update public.professional_profiles
  set publication_status='pending_review'
  where id=v_profile;

  -- Admin publishes the professional profile.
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

  -- Create an active, geocoded provider origin and radius coverage.
  -- The live geo seed currently has Kenya country-level data only, so radius coverage
  -- is the valid way to test a Nairobi destination without inventing a county record.
  perform set_config('role','authenticated',true);
  perform set_config('request.jwt.claim.sub',v_provider_user::text,true);
  perform set_config('request.jwt.claims',
    jsonb_build_object('aal','aal2','sub',v_provider_user,'role','authenticated')::text,true);

  v_location := public.save_independent_provider_location(
    v_account,null,'independent_studio','Rollback Mobile Test Studio',
    'Nairobi, Kenya',null,v_region,-1.286389,36.817223,'public',true
  );

  -- Create service-area coverage as the database owner. Provider members currently
  -- have read-only access to this table; the production write workflow is privileged.
  perform set_config('role','postgres',true);
  insert into public.provider_service_areas(
    provider_account_id,area_type,origin_location_id,radius_meters,
    travel_fee_minor,currency_code,active
  )
  values(v_account,'radius',v_location,10000,50000,'KES',true);

  -- Service publication validates that a matching active service area exists.
  perform set_config('role','authenticated',true);
  perform set_config('request.jwt.claim.sub',v_provider_user::text,true);
  perform set_config('request.jwt.claims',
    jsonb_build_object('aal','aal2','sub',v_provider_user,'role','authenticated')::text,true);

  update public.independent_services
  set publication_status='published',active=true
  where id=v_service;

  -- Configure provider availability.
  perform set_config('role','authenticated',true);
  perform set_config('request.jwt.claim.sub',v_provider_user::text,true);
  perform set_config('request.jwt.claims',
    jsonb_build_object('aal','aal2','sub',v_provider_user,'role','authenticated')::text,true);

  v_target_local := date_trunc(
    'hour',(now() at time zone 'Africa/Nairobi') + interval '23 hours'
  ) + interval '1 hour';
  if v_target_local::time > time '22:00' then
    v_target_local := v_target_local::date + time '22:00';
  end if;
  v_date := v_target_local::date;
  v_start_time := v_target_local::time;

  insert into public.professional_availability_rules(
    provider_account_id,professional_profile_id,weekday,start_time,end_time
  )
  values(
    v_account,v_profile,extract(dow from v_date)::smallint,
    v_start_time,(v_start_time + interval '1 hour')::time
  );

  -- Customer holds a mobile slot and confirms with a private destination.
  perform set_config('request.jwt.claim.sub',v_customer_user::text,true);
  perform set_config('request.jwt.claims',
    jsonb_build_object('aal','aal2','sub',v_customer_user,'role','authenticated')::text,true);

  select slot into v_slot
  from public.get_independent_booking_slots(v_profile,v_service,v_date)
  order by slot limit 1;

  if v_slot is null then raise exception 'no_mobile_test_booking_slot_available'; end if;

  v_hold := public.hold_independent_booking_slot(
    v_profile,v_service,v_slot,'rollback-mobile-rls-'||gen_random_uuid()::text
  );

  v_appointment := public.confirm_independent_booking_v2(
    v_hold,'Please call before arrival. Test-only private notes.','mobile',null,v_region,
    'Rollback-only private mobile destination, Nairobi Kenya',
    -1.286389,36.817223,'Call on arrival'
  );

  if v_appointment is null then raise exception 'mobile_booking_confirmation_returned_null'; end if;

  -- Customer must read exactly their own destination through the authorized RPC.
  select * into v_destination
  from public.get_independent_booking_destination(v_appointment);

  if v_destination.address_text<>'Rollback-only private mobile destination, Nairobi Kenya'
     or v_destination.region_name is null
     or v_destination.latitude<>-1.286389
     or v_destination.longitude<>36.817223
     or v_destination.access_instructions<>'Call on arrival' then
    raise exception 'customer_destination_rpc_returned_incorrect_data';
  end if;

  -- While pending, provider sees only a first-name label. Contact details,
  -- notes, and exact mobile destination remain private until acceptance.
  perform set_config('request.jwt.claim.sub',v_provider_user::text,true);
  perform set_config('request.jwt.claims',
    jsonb_build_object('aal','aal2','sub',v_provider_user,'role','authenticated')::text,true);

  v_detail := public.get_independent_provider_booking_detail(v_account,v_appointment);
  if v_detail #>> '{booking,notes}' is not null
     or v_detail #>> '{booking,customer,phone}' is not null
     or v_detail #>> '{booking,customer,email}' is not null then
    raise exception 'pending_provider_detail_exposed_private_customer_data';
  end if;

  v_provider_bookings := public.get_independent_provider_bookings(v_account);
  if jsonb_array_length(v_provider_bookings)<>1
     or (v_provider_bookings->0) ? 'notes' then
    raise exception 'provider_booking_list_exposed_customer_notes_or_wrong_count';
  end if;

  begin
    perform * from public.get_independent_booking_destination(v_appointment);
    raise exception 'pending_provider_destination_read_was_allowed';
  exception
    when insufficient_privilege then null;
    when others then
      if sqlerrm='pending_provider_destination_read_was_allowed' then raise; end if;
      if sqlerrm<>'destination_not_available' then raise; end if;
  end;

  -- Acceptance is the disclosure boundary.
  perform public.respond_independent_booking(v_appointment,'accept',null);
  -- Read expected fixture values as database owner; customer profiles are not
  -- directly readable by an unrelated provider member.
  perform set_config('role','postgres',true);
  select phone,email into v_expected_phone,v_expected_email
  from public.profiles where id=v_customer_user;
  perform set_config('role','authenticated',true);
  perform set_config('request.jwt.claim.sub',v_provider_user::text,true);
  perform set_config('request.jwt.claims',
    jsonb_build_object('aal','aal2','sub',v_provider_user,'role','authenticated')::text,true);

  v_detail := public.get_independent_provider_booking_detail(v_account,v_appointment);
  if v_detail #>> '{booking,status}'<>'confirmed'
     or v_detail #>> '{booking,notes}'<>'Please call before arrival. Test-only private notes.'
     or v_detail #>> '{booking,customer,phone}' is distinct from v_expected_phone
     or v_detail #>> '{booking,customer,email}' is distinct from v_expected_email then
    raise exception 'accepted_provider_detail_did_not_disclose_authorized_customer_data';
  end if;

  select count(*) into v_destination_count
  from public.get_independent_booking_destination(v_appointment);
  if v_destination_count<>1 then
    raise exception 'accepted_provider_destination_read_failed';
  end if;

  -- Create a separate provider account owned by the outsider. This proves that
  -- provider membership alone is insufficient unless it is the appointment's account.
  perform set_config('request.jwt.claim.sub',v_outsider_user::text,true);
  perform set_config('request.jwt.claims',
    jsonb_build_object('aal','aal2','sub',v_outsider_user,'role','authenticated')::text,true);

  v_unrelated_provider_account := public.create_independent_provider_account(
    'ROLLBACK UNRELATED PROVIDER ACCOUNT'
  );

  if not public.provider_account_has_access(v_unrelated_provider_account) then
    raise exception 'unrelated_provider_fixture_membership_not_active';
  end if;

  -- An unrelated customer and an active member of a different provider account
  -- must both be denied by the destination RPC authorization check.
  begin
    perform * from public.get_independent_booking_destination(v_appointment);
    raise exception 'unrelated_provider_destination_read_was_allowed';
  exception
    when insufficient_privilege then null;
    when others then
      if sqlerrm='unrelated_provider_destination_read_was_allowed' then raise; end if;
      if sqlerrm<>'not_authorized' then raise; end if;
  end;

  -- No direct table privileges are granted to authenticated users.
  if has_table_privilege('authenticated','private.independent_booking_destinations','SELECT')
     or has_table_privilege('authenticated','private.independent_booking_destinations','INSERT') then
    raise exception 'authenticated_role_has_direct_destination_table_privileges';
  end if;

  perform set_config('request.jwt.claim.sub',v_customer_user::text,true);
  perform set_config('request.jwt.claims',
    jsonb_build_object('aal','aal2','sub',v_customer_user,'role','authenticated')::text,true);

  begin
    execute 'select count(*) from private.independent_booking_destinations';
    raise exception 'authenticated_direct_destination_select_was_allowed';
  exception when insufficient_privilege then
    v_select_denied:=true;
  end;

  begin
    execute format(
      'insert into private.independent_booking_destinations(
        independent_appointment_id,customer_id,provider_account_id,region_id,
        address_text,latitude,longitude
      ) values (%L,%L,%L,%L,%L,%s,%s)',
      v_appointment,v_customer_user,v_account,v_region,
      'Unauthorized direct insert attempt',-1.286389,36.817223
    );
    raise exception 'authenticated_direct_destination_insert_was_allowed';
  exception when insufficient_privilege then
    v_insert_denied:=true;
  end;

  if not v_select_denied or not v_insert_denied then
    raise exception 'direct_destination_table_access_denial_not_verified';
  end if;

  -- After cancellation, provider contact, notes and destination are hidden again.
  perform set_config('request.jwt.claim.sub',v_customer_user::text,true);
  perform set_config('request.jwt.claims',
    jsonb_build_object('aal','aal2','sub',v_customer_user,'role','authenticated')::text,true);
  perform public.cancel_independent_booking(v_appointment,'Privacy regression terminal-state test');

  perform set_config('request.jwt.claim.sub',v_provider_user::text,true);
  perform set_config('request.jwt.claims',
    jsonb_build_object('aal','aal2','sub',v_provider_user,'role','authenticated')::text,true);
  v_detail := public.get_independent_provider_booking_detail(v_account,v_appointment);
  if v_detail #>> '{booking,status}'<>'cancelled'
     or v_detail #>> '{booking,notes}' is not null
     or v_detail #>> '{booking,customer,phone}' is not null
     or v_detail #>> '{booking,customer,email}' is not null then
    raise exception 'terminal_provider_detail_exposed_private_customer_data';
  end if;

  begin
    perform * from public.get_independent_booking_destination(v_appointment);
    raise exception 'terminal_provider_destination_read_was_allowed';
  exception
    when insufficient_privilege then null;
    when others then
      if sqlerrm='terminal_provider_destination_read_was_allowed' then raise; end if;
      if sqlerrm<>'destination_not_available' then raise; end if;
  end;

  -- Anonymous callers cannot execute the public destination RPC.
  perform set_config('role','anon',true);
  perform set_config('request.jwt.claim.sub','',true);
  perform set_config('request.jwt.claims',jsonb_build_object('role','anon')::text,true);

  begin
    perform * from public.get_independent_booking_destination(v_appointment);
    raise exception 'anonymous_destination_rpc_execution_was_allowed';
  exception when insufficient_privilege then
    v_anon_denied:=true;
  end;

  if not v_anon_denied then raise exception 'anonymous_rpc_denial_not_verified'; end if;
end
$test$;

rollback;

select 'PASS — mobile booking confirmation and customer/provider destination RPC access work with RLS enabled; unrelated customer, anon, and direct table access are denied; all test data and the temporary RLS change were rolled back' as result;
