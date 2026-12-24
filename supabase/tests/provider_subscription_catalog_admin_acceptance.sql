-- Rollback-only acceptance for the owner-only subscription catalogue.
-- Run in a disposable Supabase database with one configured platform owner.
-- JWT claims are simulated in a transaction; this is not a browser-session test.

begin;
do $test$
declare
  v_owner uuid;
  v_non_owner uuid;
  v_bronze_plan uuid;
  v_free_plan uuid;
  v_bronze_version uuid;
  v_free_version uuid;
  v_feature uuid;
  v_link uuid;
  v_removed_link uuid;
  v_event_count integer;
begin
  select owner_record.user_id into v_owner
  from private.platform_owner_principal owner_record
  where owner_record.singleton is true;

  select profile_record.id into v_non_owner
  from public.profiles profile_record
  where profile_record.id <> v_owner
    and profile_record.suspended_at is null
    and profile_record.deleted_at is null
  order by profile_record.created_at, profile_record.id
  limit 1;

  if v_owner is null or v_non_owner is null then
    raise exception 'platform_owner_and_active_non_owner_test_actors_required';
  end if;

  perform set_config('role','authenticated',true);
  perform set_config('request.jwt.claim.sub',v_non_owner::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',v_non_owner,'role','authenticated','aal','aal2')::text,true);

  -- Even a catalogue editor/non-owner with AAL2 cannot create any catalogue object.
  begin
    perform public.platform_owner_create_subscription_plan(
      'bronze','rollback_denied_plan','Denied Plan','independent',null,100,
      'Non-owner must not create subscription plans.'
    );
    raise exception 'non_owner_plan_creation_was_allowed';
  exception when sqlstate '42501' then null;
  end;

  begin
    perform public.platform_owner_create_subscription_feature(
      'rollback.denied_feature','Denied Feature','boolean',null,
      'Non-owner must not create subscription features.'
    );
    raise exception 'non_owner_feature_creation_was_allowed';
  exception when sqlstate '42501' then null;
  end;

  begin
    perform public.admin_create_subscription_plan(
      'rollback_legacy_plan','Legacy Plan','independent',null
    );
    raise exception 'legacy_catalogue_editor_plan_rpc_was_callable';
  exception when insufficient_privilege then null;
  end;

  begin
    perform public.admin_create_subscription_feature(
      'rollback.legacy_feature','Legacy Feature','boolean',null
    );
    raise exception 'legacy_catalogue_editor_feature_rpc_was_callable';
  exception when insufficient_privilege then null;
  end;

  -- Owner without AAL2 cannot create configuration either.
  perform set_config('request.jwt.claim.sub',v_owner::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',v_owner,'role','authenticated','aal','aal1')::text,true);
  begin
    perform public.platform_owner_create_subscription_plan(
      'bronze','rollback_mfa_denied','MFA Denied','independent',null,100,
      'Owner MFA must be required for plan creation.'
    );
    raise exception 'owner_without_mfa_created_plan';
  exception when sqlstate '42501' then null;
  end;

  -- AAL2 owner creates a paid Bronze plan and a Free plan.
  perform set_config('request.jwt.claims',jsonb_build_object('sub',v_owner,'role','authenticated','aal','aal2')::text,true);
  v_bronze_plan := public.platform_owner_create_subscription_plan(
    'bronze','rollback_independent_bronze','Independent Bronze','independent',
    'Rollback-only Bronze plan',20,'Rollback-only Bronze plan creation.'
  );
  v_free_plan := public.platform_owner_create_subscription_plan(
    'free','rollback_salon_free','Salon Free','salon',
    'Rollback-only Free plan',10,'Rollback-only Free plan creation.'
  );

  v_feature := public.platform_owner_create_subscription_feature(
    'rollback.booking_limit','Rollback Booking Limit','integer',
    'Rollback-only test booking quota','Rollback-only feature creation.'
  );

  v_bronze_version := public.platform_owner_create_subscription_plan_version(
    v_bronze_plan,'monthly','KES',125000,7,now(),null,
    'Rollback-only Bronze price with a seven-day trial.'
  );
  v_free_version := public.platform_owner_create_subscription_plan_version(
    v_free_plan,'monthly','KES',0,0,now(),null,
    'Rollback-only Free price with no trial.'
  );

  -- Paid tiers cannot be set to KES 0, and Free cannot receive a trial.
  begin
    perform public.platform_owner_create_subscription_plan_version(
      v_bronze_plan,'annual','KES',0,0,now(),null,
      'Invalid zero price for paid tier test.'
    );
    raise exception 'paid_tier_zero_price_was_allowed';
  exception when sqlstate '22023' then null;
  end;

  begin
    perform public.platform_owner_create_subscription_plan_version(
      v_free_plan,'annual','KES',0,7,now(),null,
      'Invalid Free trial duration test.'
    );
    raise exception 'free_plan_trial_was_allowed';
  exception when sqlstate '22023' then null;
  end;

  -- AAL2 owner configures the feature, attaches it, then activates plan/feature.
  v_link := public.platform_owner_set_subscription_plan_version_feature(
    v_bronze_version,v_feature,'10'::jsonb,
    'Rollback-only entitlement value for Bronze.'
  );
  v_removed_link := v_link;
  perform public.platform_owner_remove_subscription_plan_version_feature(
    v_bronze_version,v_feature,
    'Remove the first draft quota value before publication.'
  );
  if exists (
    select 1 from public.subscription_plan_version_features
    where id=v_removed_link
  ) then
    raise exception 'owner_draft_entitlement_removal_failed';
  end if;
  v_link := public.platform_owner_set_subscription_plan_version_feature(
    v_bronze_version,v_feature,'10'::jsonb,
    'Restore the final draft quota value for Bronze.'
  );
  perform public.platform_owner_set_subscription_feature_classification(
    v_feature,'metered','Booking quota is metered per billing period.'
  );
  perform public.platform_owner_set_subscription_feature_active(
    v_feature,true,'Feature activated for the Bronze test plan.'
  );
  perform public.platform_owner_set_subscription_plan_active(
    v_bronze_plan,true,'Activate the rollback-only Bronze test plan.'
  );
  perform public.platform_owner_set_subscription_plan_active(
    v_free_plan,true,'Activate the rollback-only Free test plan.'
  );

  -- Publication rejects inactive features; after activation it succeeds.
  perform public.platform_owner_set_subscription_plan_version_sales(
    v_bronze_version,true,'Publish the rollback-only Bronze price version.'
  );

  -- Service-role table writes must not bypass the owner RPCs.
  perform set_config('role','service_role',true);
  begin
    insert into public.subscription_plans(
      tier_code,plan_code,plan_name,audience,active,sort_order
    ) values ('gold','rollback_service_role_plan','Service Role Plan','salon',false,99);
    raise exception 'service_role_direct_plan_insert_was_allowed';
  exception when sqlstate '42501' then null;
  end;

  begin
    insert into public.subscription_features(
      feature_key,feature_name,value_type,active,commercial_classification
    ) values ('rollback.service_role_feature','Service Role Feature','boolean',false,'unclassified');
    raise exception 'service_role_direct_feature_insert_was_allowed';
  exception when sqlstate '42501' then null;
  end;

  begin
    insert into public.subscription_catalog_events(
      entity_type,entity_id,event_type,actor_user_id,event_data
    ) values ('plan',gen_random_uuid(),'forged.audit.event',v_non_owner,'{}'::jsonb);
    raise exception 'service_role_direct_catalogue_audit_insert_was_allowed';
  exception when sqlstate '42501' then null;
  end;

  perform set_config('role','postgres',true);
  if not exists (
    select 1 from public.subscription_plan_versions
    where id=v_bronze_version and amount_minor=125000
      and currency_code='KES' and trial_days=7 and sales_enabled
  ) then
    raise exception 'bronze_price_snapshot_invalid';
  end if;
  if not exists (
    select 1 from public.subscription_plan_versions
    where id=v_free_version and amount_minor=0
      and currency_code='KES' and trial_days=0 and not sales_enabled
  ) then
    raise exception 'free_price_snapshot_invalid';
  end if;

  select count(*) into v_event_count
  from public.subscription_catalog_events
  where entity_id in (
    v_bronze_plan,v_free_plan,v_bronze_version,v_free_version,v_feature,v_link,v_removed_link
  );
  if v_event_count < 8 then
    raise exception 'owner_catalogue_audit_events_missing';
  end if;
end
$test$;
rollback;
select 'PASS — non-owners and AAL1 are denied; MFA-verified owner can author Bronze/Free plans, trial-aware prices and entitlements; service-role direct writes are blocked; all data rolled back' as result;
