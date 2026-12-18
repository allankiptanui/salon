-- Rollback-only acceptance test for the platform-admin subscription catalog controls.
-- Requires one active platform admin and one active customer identity; no records persist.
begin;
do $test$
declare v_admin uuid; v_customer uuid; v_plan uuid; v_version uuid; v_feature uuid; v_link uuid; v_events integer;
begin
 select id into v_admin from public.profiles where role='admin' and suspended_at is null and deleted_at is null order by created_at,id limit 1;
 select id into v_customer from public.profiles where role='customer' and suspended_at is null and deleted_at is null order by created_at,id limit 1;
 if v_admin is null or v_customer is null then raise exception 'active_admin_and_customer_test_actors_required'; end if;
 perform set_config('role','authenticated',true);
 perform set_config('request.jwt.claim.sub',v_admin::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',v_admin,'role','authenticated')::text,true);
 v_plan:=public.admin_create_subscription_plan('rollback_test_plan','Rollback Test Plan','independent','Rollback-only catalog test');
 v_version:=public.admin_create_subscription_plan_version(v_plan,'monthly','KES',125000,0,now(),null);
 v_feature:=public.admin_create_subscription_feature('rollback.test_feature','Rollback Test Feature','boolean','Rollback-only feature');
 v_link:=public.admin_set_subscription_plan_version_feature(v_version,v_feature,'true'::jsonb);
 perform public.admin_set_subscription_plan_version_sales(v_version,true,now(),null);
 perform set_config('role','postgres',true);
 select count(*) into v_events from public.subscription_catalog_events where entity_id in (v_plan,v_version,v_feature,v_link);
 if v_events<4 then raise exception 'subscription_catalog_audit_missing'; end if;
 perform set_config('role','authenticated',true);
 perform set_config('request.jwt.claim.sub',v_customer::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',v_customer,'role','authenticated')::text,true);
 begin
   perform public.admin_create_subscription_plan('rollback_nonadmin_plan','Should Not Exist','independent',null);
   raise exception 'non_admin_catalog_write_was_allowed';
 exception when others then
   if sqlerrm<>'platform_admin_required' then raise; end if;
 end;
end
$test$;
rollback;
select 'PASS — admin-only plan/version/feature configuration, non-admin denial and catalog audit; all test data rolled back' as result;
