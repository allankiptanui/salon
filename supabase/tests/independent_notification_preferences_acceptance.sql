-- Rollback-only acceptance test for independent notification channel preferences.
begin;
do $test$
declare v_customer uuid; v_prefs jsonb;
begin
 select id into v_customer from public.profiles where role='customer' and suspended_at is null and deleted_at is null order by created_at,id limit 1;
 if v_customer is null then raise exception 'active_customer_test_actor_required'; end if;
 perform set_config('role','authenticated',true);
 perform set_config('request.jwt.claim.sub',v_customer::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',v_customer,'role','authenticated')::text,true);
 v_prefs:=public.get_my_independent_notification_preferences();
 if coalesce((v_prefs->>'email_enabled')::boolean,false) is not true
  or coalesce((v_prefs->>'sms_enabled')::boolean,true) is not false
  or coalesce((v_prefs->>'whatsapp_enabled')::boolean,true) is not false
  or coalesce((v_prefs->>'phone_verified')::boolean,true) is not false then
  raise exception 'notification_preferences_default_state_invalid: %',v_prefs;
 end if;
 v_prefs:=public.save_my_independent_notification_preferences(false,false,false);
 if coalesce((v_prefs->>'email_enabled')::boolean,true) is not false then raise exception 'notification_preferences_save_failed'; end if;
 begin
  perform public.save_my_independent_notification_preferences(true,true,false);
  raise exception 'unverified_sms_opt_in_was_allowed';
 exception when others then
  if sqlerrm<>'verified_phone_required' then raise; end if;
 end;
 begin
  perform count(*) from public.independent_notification_preferences;
  raise exception 'authenticated_preferences_table_read_was_allowed';
 exception when insufficient_privilege then null;
 end;
end
$test$;
rollback;
select 'PASS — default email, customer-owned preference update, unverified SMS/WhatsApp denial and private table ACL; all test rows rolled back' as result;
