-- Rollback-only acceptance for customer channel consent and booking-event outbox delivery.
-- Uses the production outbox and preference migrations; no SMS/WhatsApp gateway is invoked.

begin;
do $test$
declare
  v_customer uuid := '00000000-0000-0000-0000-000000000401';
  v_provider uuid := '00000000-0000-0000-0000-000000000402';
  v_account uuid := '10000000-0000-0000-0000-000000000401';
  v_profile uuid := '20000000-0000-0000-0000-000000000401';
  v_booking uuid := '30000000-0000-0000-0000-000000000401';
  v_preferences jsonb;
  v_jobs integer;
begin
  insert into public.profiles(id,full_name,email)
  values(v_customer,'Synthetic Customer','customer@example.invalid'),
        (v_provider,'Synthetic Provider','provider@example.invalid');
  insert into auth.users(id,phone,phone_confirmed_at)
  values(v_customer,'+254700000401',null),(v_provider,null,null);
  insert into public.provider_accounts(id) values(v_account);
  insert into public.professional_profiles(id,provider_account_id,display_name)
  values(v_profile,v_account,'Synthetic Provider');
  insert into public.provider_account_memberships(provider_account_id,user_id,role,active)
  values(v_account,v_provider,'owner',true);
  insert into public.independent_appointments(
    id,provider_account_id,professional_profile_id,customer_id,starts_at,service_name_snapshot
  ) values(v_booking,v_account,v_profile,v_customer,now()+interval '1 day','Synthetic service');

  perform set_config('request.jwt.claim.sub',v_customer::text,true);
  perform set_config('request.jwt.claim.role','authenticated',true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',v_customer,'role','authenticated')::text,true);
  perform set_config('role','authenticated',true);

  v_preferences:=public.get_my_independent_notification_preferences();
  if coalesce((v_preferences->>'email_enabled')::boolean,false) is not true
     or coalesce((v_preferences->>'sms_enabled')::boolean,true) is not false
     or coalesce((v_preferences->>'whatsapp_enabled')::boolean,true) is not false
     or coalesce((v_preferences->>'phone_verified')::boolean,true) is not false then
    raise exception 'notification_preferences_default_state_invalid: %',v_preferences;
  end if;

  v_preferences:=public.save_my_independent_notification_preferences(false,false,false);
  if coalesce((v_preferences->>'email_enabled')::boolean,true) is not false then
    raise exception 'customer_notification_preference_save_failed';
  end if;

  begin
    perform public.save_my_independent_notification_preferences(true,true,false);
    raise exception 'unverified_sms_opt_in_was_allowed';
  exception when others then
    if sqlerrm='unverified_sms_opt_in_was_allowed' then raise; end if;
    if sqlerrm <> 'verified_phone_required' then raise; end if;
  end;

  perform set_config('role','postgres',true);
  insert into public.independent_appointment_events(
    independent_appointment_id,provider_account_id,professional_profile_id,
    actor_id,event_type,to_status
  ) values(v_booking,v_account,v_profile,v_customer,'booking.created','pending');

  select count(*) into v_jobs
  from public.independent_notification_delivery_jobs
  where appointment_id=v_booking;
  if v_jobs <> 1 then
    raise exception 'disabled_customer_channels_should_leave_only_provider_email_job: %',v_jobs;
  end if;
  if not exists(
    select 1 from public.independent_notification_delivery_jobs
    where appointment_id=v_booking and recipient_user_id=v_provider
      and recipient_type='provider' and channel='email'
  ) then raise exception 'provider_default_email_outbox_job_missing'; end if;
  if exists(
    select 1 from public.independent_notification_delivery_jobs
    where appointment_id=v_booking and channel in ('sms','whatsapp')
  ) then raise exception 'unconsented_non_email_notification_was_queued'; end if;

  if has_table_privilege('authenticated','public.independent_notification_preferences','select')
     or has_table_privilege('authenticated','public.independent_notification_delivery_jobs','select') then
    raise exception 'authenticated_role_can_read_private_notification_tables';
  end if;
end
$test$;
rollback;
select 'PASS — email/SMS/WhatsApp defaults, customer preference save, unverified phone consent denial, provider outbox and private table ACL; all fixtures rolled back' as result;
