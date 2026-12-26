-- Structural acceptance for one-time provider trials and automatic Free fallback.
-- Run after 20261224120000_provider_subscription_trial_and_free_fallback_v1.sql.

do $$
declare
  v_oid oid;
  v_definition text;
  v_trigger_count integer;
  v_job_count integer;
  v_anchor timestamptz;
  v_february_boundary timestamptz;
  v_march_boundary timestamptz;
  v_february_2028_boundary timestamptz;
begin
  v_oid := to_regprocedure(
    'public.provider_start_subscription_trial(uuid,uuid,boolean,text)'
  );
  if v_oid is null then
    raise exception 'provider_trial_start_rpc_missing';
  end if;

  select pg_get_functiondef(v_oid) into v_definition;
  if not (select prosecdef from pg_proc where oid=v_oid)
     or v_definition not ilike '%search_path%'
     or v_definition not ilike '%auth.uid%'
     or v_definition not ilike '%p_terms_accepted is distinct from true%'
     or v_definition not ilike '%terms_accepted_at%'
     or v_definition not ilike '%provider-trial-free-fallback-v1%'
     or v_definition not ilike '%provider_account_can_manage_billing%'
     or v_definition not ilike '%v_trial_days < 1%'
     or v_definition not ilike '%v_trial_days > 90%'
     or v_definition not ilike '%make_interval(days => v_trial_days)%'
     or v_definition not ilike '%published_free_fallback_required_before_trial%'
     or v_definition not ilike '%provider_subscription_trial_claims%'
     or v_definition not ilike '%free_fallback_plan_version_id%'
     or v_definition not ilike '%provider_subscription_entitlements%'
     or v_definition not ilike '%subscription_events%' then
    raise exception 'provider_trial_start_rpc_guard_invalid';
  end if;

  if not has_function_privilege('authenticated',v_oid,'EXECUTE')
     or has_function_privilege('anon',v_oid,'EXECUTE')
     or has_function_privilege('service_role',v_oid,'EXECUTE') then
    raise exception 'provider_trial_start_rpc_acl_invalid';
  end if;

  v_oid := to_regprocedure(
    'public.provider_can_start_subscription_trial(uuid)'
  );
  if v_oid is null
     or not has_function_privilege('authenticated',v_oid,'EXECUTE')
     or has_function_privilege('anon',v_oid,'EXECUTE')
     or has_function_privilege('service_role',v_oid,'EXECUTE') then
    raise exception 'provider_trial_eligibility_rpc_acl_invalid';
  end if;
  select pg_get_functiondef(v_oid) into v_definition;
  if not (select prosecdef from pg_proc where oid=v_oid)
     or v_definition not ilike '%provider_account_can_manage_billing%'
     or v_definition not ilike '%provider_subscription_trial_claims%'
     or v_definition not ilike '%sales_ends_at is null%' then
    raise exception 'provider_trial_eligibility_rpc_guard_invalid';
  end if;

  v_oid := to_regprocedure(
    'public.expire_unpaid_provider_trial_to_free(uuid,text)'
  );
  if v_oid is null then
    raise exception 'provider_trial_free_conversion_rpc_missing';
  end if;

  select pg_get_functiondef(v_oid) into v_definition;
  if not (select prosecdef from pg_proc where oid=v_oid)
     or v_definition not ilike '%session_user%'
     or v_definition not ilike '%service_role%'
     or v_definition not ilike '%trial_to_free%'
     or v_definition not ilike '%amount_minor = 0%'
     or v_definition not ilike '%trial_days = 0%'
     or v_definition not ilike '%Africa/Nairobi%'
     or v_definition not ilike '%payment_attempted%'
     or v_definition not ilike '%provider_subscription_lifecycle_operations%' then
    raise exception 'provider_trial_free_conversion_rpc_guard_invalid';
  end if;

  if has_function_privilege('authenticated',v_oid,'EXECUTE')
     or has_function_privilege('anon',v_oid,'EXECUTE')
     or not has_function_privilege('service_role',v_oid,'EXECUTE') then
    raise exception 'provider_trial_free_conversion_rpc_acl_invalid';
  end if;

  v_oid := to_regprocedure(
    'public.expire_due_provider_subscription_trials(integer)'
  );
  if v_oid is null then
    raise exception 'provider_trial_expiry_batch_rpc_missing';
  end if;

  select pg_get_functiondef(v_oid) into v_definition;
  if not (select prosecdef from pg_proc where oid=v_oid)
     or v_definition not ilike '%skip locked%'
     or v_definition not ilike '%expire_unpaid_provider_trial_to_free%'
     or v_definition not ilike '%service_role%' then
    raise exception 'provider_trial_expiry_batch_rpc_guard_invalid';
  end if;

  if has_function_privilege('authenticated',v_oid,'EXECUTE')
     or has_function_privilege('anon',v_oid,'EXECUTE')
     or not has_function_privilege('service_role',v_oid,'EXECUTE') then
    raise exception 'provider_trial_expiry_batch_rpc_acl_invalid';
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid='public.provider_subscription_trial_claims'::regclass
      and contype='p'
      and pg_get_constraintdef(oid) ilike '%provider_account_id%'
  ) then
    raise exception 'one_trial_claim_per_provider_constraint_missing';
  end if;

  if not exists (
    select 1 from information_schema.columns
    where table_schema='public' and table_name='provider_subscription_trial_claims'
      and column_name='trial_days'
  ) then
    raise exception 'provider_trial_duration_snapshot_column_missing';
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid='public.provider_subscription_lifecycle_operations'::regclass
      and contype='u'
      and pg_get_constraintdef(oid) = 'UNIQUE (source_subscription_id, operation_type)'
  ) then
    raise exception 'trial_conversion_one_time_idempotency_constraint_missing';
  end if;

  select count(*) into v_trigger_count
  from pg_trigger
  where not tgisinternal
    and tgname in (
      'provider_subscription_trial_claim_write_guard',
      'provider_subscription_lifecycle_operation_write_guard',
      'provider_subscriptions_trusted_write_guard',
      'provider_subscription_entitlements_trusted_write_guard',
      'subscription_events_trusted_insert_guard',
      'provider_trial_free_fallback_plan_guard',
      'provider_trial_free_fallback_price_guard',
      'provider_trial_free_fallback_mapping_guard',
      'provider_trial_free_fallback_feature_guard'
    );

  if v_trigger_count <> 9 then
    raise exception 'provider_subscription_lifecycle_write_guards_missing';
  end if;

  v_oid := to_regprocedure(
    'public.advance_due_provider_free_subscription_periods(integer)'
  );
  if v_oid is null then
    raise exception 'provider_free_period_rollover_rpc_missing';
  end if;

  select pg_get_functiondef(v_oid) into v_definition;
  if not (select prosecdef from pg_proc where oid=v_oid)
     or v_definition not ilike '%skip locked%'
     or v_definition not ilike '%provider_subscription_monthly_period_boundary%'
     or v_definition not ilike '%free_period.rolled_over%'
     or v_definition not ilike '%subscription_events%' then
    raise exception 'provider_free_period_rollover_guard_invalid';
  end if;

  if has_function_privilege('authenticated',v_oid,'EXECUTE')
     or has_function_privilege('anon',v_oid,'EXECUTE')
     or not has_function_privilege('service_role',v_oid,'EXECUTE') then
    raise exception 'provider_free_period_rollover_rpc_acl_invalid';
  end if;

  select count(*) into v_job_count
  from cron.job
  where jobname in (
    'lilland-provider-trial-expiry-free-downgrade-v1',
    'lilland-provider-free-period-rollover-v1'
  )
    and schedule='* * * * *'
    and active;

  if v_job_count <> 2 then
    raise exception 'provider_trial_and_free_period_cron_schedules_missing';
  end if;

  if not exists (
    select 1 from pg_trigger
    where not tgisinternal and tgname='provider_trial_free_fallback_plan_guard'
  ) or not exists (
    select 1 from pg_trigger
    where not tgisinternal and tgname='provider_trial_free_fallback_price_guard'
  ) or not exists (
    select 1 from pg_trigger
    where not tgisinternal and tgname='provider_trial_free_fallback_mapping_guard'
  ) or not exists (
    select 1 from pg_trigger
    where not tgisinternal and tgname='provider_trial_free_fallback_feature_guard'
  ) then
    raise exception 'free_fallback_snapshot_protection_triggers_missing';
  end if;

  -- Confirm that the original anchor is preserved after a short-month clamp.
  v_anchor := timestamp '2027-01-31 13:15:00' at time zone 'Africa/Nairobi';
  v_february_boundary :=
    private.provider_subscription_monthly_period_boundary(v_anchor, 1);
  v_march_boundary :=
    private.provider_subscription_monthly_period_boundary(v_anchor, 2);

  if v_february_boundary <>
       (timestamp '2027-02-28 13:15:00' at time zone 'Africa/Nairobi')
     or v_march_boundary <>
       (timestamp '2027-03-31 13:15:00' at time zone 'Africa/Nairobi') then
    raise exception 'free_monthly_cycle_anchor_drifted_after_short_month';
  end if;

  v_anchor := timestamp '2028-01-31 13:15:00' at time zone 'Africa/Nairobi';
  v_february_2028_boundary :=
    private.provider_subscription_monthly_period_boundary(v_anchor, 1);

  if v_february_2028_boundary <>
       (timestamp '2028-02-29 13:15:00' at time zone 'Africa/Nairobi') then
    raise exception 'free_monthly_cycle_did_not_handle_leap_year';
  end if;

  raise notice 'PASS — provider billing authority, one-time trial claim, pinned and protected Free fallback version, owner-configured 1–90 day trial, no-charge conversion, anchored monthly rollover, leap-year handling, trusted write guards, idempotency and cron schedules are present.';
end;
$$;
