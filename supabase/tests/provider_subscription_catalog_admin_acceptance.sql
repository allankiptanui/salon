-- Rollback-only acceptance test for catalogue-editor drafting and
-- platform-owner/MFA publication. Run only in a disposable Supabase database.
begin;
do $test$
declare
  v_owner uuid;
  v_editor uuid;
  v_plan uuid;
  v_version uuid;
  v_feature uuid;
  v_link uuid;
  v_catalog_events integer;
  v_security_events integer;
begin
  select owner_record.user_id into v_owner
  from private.platform_owner_principal owner_record
  where owner_record.singleton is true;

  select profile_record.id into v_editor
  from public.profiles profile_record
  where profile_record.id <> v_owner
    and profile_record.suspended_at is null
    and profile_record.deleted_at is null
  order by profile_record.created_at, profile_record.id
  limit 1;

  if v_owner is null or v_editor is null then
    raise exception 'platform_owner_and_active_non_owner_test_actors_required';
  end if;

  -- Platform owner grants a narrowly scoped catalogue-editor capability.
  perform set_config('role','authenticated',true);
  perform set_config('request.jwt.claim.sub',v_owner::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',v_owner,'role','authenticated','aal','aal2')::text,true);
  perform public.platform_owner_grant_capability(
    v_editor, 'catalogue_editor', 'Rollback-only catalogue editor test grant.'
  );

  -- Editor prepares an inactive plan, feature and unpublished version.
  perform set_config('request.jwt.claim.sub',v_editor::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',v_editor,'role','authenticated','aal','aal2')::text,true);
  v_plan := public.admin_create_subscription_plan(
    'rollback_test_plan', 'Rollback Test Plan', 'independent', 'Rollback-only catalog test'
  );
  v_feature := public.admin_create_subscription_feature(
    'rollback.test_feature', 'Rollback Test Feature', 'boolean', 'Rollback-only feature'
  );
  v_version := public.admin_create_subscription_plan_version(
    v_plan, 'monthly', 'KES', 125000, 0, now(), null
  );
  v_link := public.admin_set_subscription_plan_version_feature(
    v_version, v_feature, 'true'::jsonb
  );

  if (select active from public.subscription_plans where id=v_plan)
     or (select active from public.subscription_features where id=v_feature)
     or (select sales_enabled from public.subscription_plan_versions where id=v_version) then
    raise exception 'catalogue_editor_created_published_catalogue_data';
  end if;

  -- An editor cannot activate a feature, activate a plan or publish a version.
  begin
    perform public.platform_owner_set_subscription_feature_active(
      v_feature, true, 'Editor must not activate features.'
    );
    raise exception 'catalogue_editor_feature_activation_was_allowed';
  exception when sqlstate '42501' then null;
  end;

  begin
    perform public.admin_set_subscription_plan_active(v_plan, true);
    raise exception 'catalogue_editor_plan_activation_was_allowed';
  exception when sqlstate '42501' then null;
  end;

  begin
    perform public.admin_set_subscription_plan_version_sales(v_version, true, null, null);
    raise exception 'catalogue_editor_plan_publication_was_allowed';
  exception when sqlstate '42501' then null;
  end;

  -- The platform owner activates the plan, but cannot publish a version that
  -- contains an inactive feature.
  perform set_config('request.jwt.claim.sub',v_owner::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',v_owner,'role','authenticated','aal','aal2')::text,true);
  perform public.admin_set_subscription_plan_active(v_plan, true);

  begin
    perform public.admin_set_subscription_plan_version_sales(v_version, true, null, null);
    raise exception 'inactive_feature_plan_version_publication_was_allowed';
  exception when sqlstate '23514' then null;
  end;

  perform public.platform_owner_set_subscription_feature_active(
    v_feature, true, 'Feature approved for the published catalogue.'
  );
  perform public.admin_set_subscription_plan_version_sales(v_version, true, null, null);

  -- Revoke the capability and prove the former editor loses drafting authority.
  perform public.platform_owner_revoke_capability(
    v_editor, 'catalogue_editor', 'Rollback-only catalogue editor test revocation.'
  );
  perform set_config('request.jwt.claim.sub',v_editor::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',v_editor,'role','authenticated','aal','aal2')::text,true);
  begin
    perform public.admin_create_subscription_plan(
      'rollback_denied_plan', 'Should Not Exist', 'independent', null
    );
    raise exception 'revoked_catalogue_editor_capability_was_allowed';
  exception when sqlstate '42501' then null;
  end;

  perform set_config('role','postgres',true);
  select count(*) into v_catalog_events
  from public.subscription_catalog_events
  where entity_id in (v_plan,v_version,v_feature,v_link);
  select count(*) into v_security_events
  from private.platform_security_audit_events
  where target_user_id=v_editor
    and event_type in ('capability.granted','capability.revoked');

  if v_catalog_events < 6 or v_security_events <> 2 then
    raise exception 'catalogue_or_capability_audit_events_missing';
  end if;
end
$test$;
rollback;
select 'PASS — catalogue editor drafts only, owner/MFA publishes, revocation takes effect, and both audit streams are recorded; all test data rolled back' as result;
