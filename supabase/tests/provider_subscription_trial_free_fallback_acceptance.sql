-- Rollback-only behavioral acceptance for provider trials and Free conversion.
-- Run only in a disposable Supabase database with a configured platform owner,
-- one active Salon or Independent provider account and its active billing owner/admin.
-- No live Auth users or provider records should be created for this test.

begin;

do $test$
declare
  v_platform_owner uuid;
  v_provider_actor uuid;
  v_provider_account uuid;
  v_provider_type text;
  v_suffix text := left(replace(gen_random_uuid()::text, '-', ''), 10);
  v_paid_plan_id uuid;
  v_free_plan_id uuid;
  v_paid_version_id uuid;
  v_free_version_id uuid;
  v_feature_id uuid;
  v_subscription_id uuid;
  v_duplicate_id uuid;
  v_free_subscription_id uuid;
  v_duplicate_free_id uuid;
  v_trial_started_at timestamptz;
  v_trial_ends_at timestamptz;
  v_trial_days integer;
  v_trial_event jsonb;
  v_claim_free_version_id uuid;
  v_terms_version text;
  v_terms_accepted_at timestamptz;
  v_terms_channel text;
  v_old_status text;
  v_new_status text;
  v_new_amount bigint;
  v_new_currency text;
  v_new_interval text;
  v_new_period_start timestamptz;
  v_new_period_end timestamptz;
  v_invoice_count integer;
  v_payment_count integer;
  v_entitlement_count integer;
  v_operation_count integer;
begin
  select owner_record.user_id
    into v_platform_owner
  from private.platform_owner_principal owner_record
  where owner_record.singleton is true;

  if v_platform_owner is null then
    raise exception 'disposable_test_requires_platform_owner';
  end if;

  select account_record.id, account_record.provider_type, actor_record.user_id
    into v_provider_account, v_provider_type, v_provider_actor
  from public.provider_accounts account_record
  join lateral (
    select salon_member.user_id
    from public.salon_memberships salon_member
    join public.profiles profile_record on profile_record.id = salon_member.user_id
    where account_record.provider_type = 'salon'
      and salon_member.salon_id = account_record.salon_id
      and salon_member.active
      and salon_member.role in ('owner', 'admin')
      and profile_record.suspended_at is null
      and profile_record.deleted_at is null
    union all
    select provider_member.user_id
    from public.provider_account_memberships provider_member
    join public.profiles profile_record on profile_record.id = provider_member.user_id
    where account_record.provider_type = 'independent'
      and provider_member.provider_account_id = account_record.id
      and provider_member.active
      and provider_member.role in ('owner', 'admin')
      and profile_record.suspended_at is null
      and profile_record.deleted_at is null
  ) actor_record on true
  where account_record.status = 'active'
    and not exists (
      select 1
      from public.provider_subscription_trial_claims existing_claim
      where existing_claim.provider_account_id = account_record.id
    )
    and not exists (
      select 1
      from public.provider_subscriptions existing_subscription
      left join public.subscription_plan_versions existing_price
        on existing_price.id = existing_subscription.plan_version_id
      left join public.subscription_plans existing_plan
        on existing_plan.id = existing_price.plan_id
      where existing_subscription.provider_account_id = account_record.id
        and existing_subscription.status in (
          'pending', 'trialing', 'active', 'past_due', 'grace_period', 'incomplete'
        )
        and not (
          existing_subscription.status = 'active'
          and existing_plan.tier_code = 'free'
        )
    )
  order by account_record.created_at, account_record.id
  limit 1;

  if v_provider_account is null or v_provider_actor is null then
    raise exception 'disposable_test_requires_active_provider_billing_actor_fixture';
  end if;

  -- Platform owner creates a paid plan and the required matching Free fallback.
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claim.sub', v_platform_owner::text, true);
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub',v_platform_owner,'role','authenticated','aal','aal2')::text, true);

  v_paid_plan_id := public.platform_owner_create_subscription_plan(
    'silver',
    'trial_accept_paid_' || v_suffix,
    'Trial Acceptance Paid',
    v_provider_type,
    'Rollback-only owner-configurable paid trial acceptance plan.',
    1,
    'Create rollback-only paid plan to verify trial activation and Free conversion.'
  );

  v_free_plan_id := public.platform_owner_create_subscription_plan(
    'free',
    'trial_accept_free_' || v_suffix,
    'Trial Acceptance Free',
    v_provider_type,
    'Rollback-only zero-price Free fallback.',
    0,
    'Create rollback-only Free plan required for safe trial expiry conversion.'
  );

  begin
    perform public.platform_owner_create_subscription_plan(
      'free','trial_accept_shared_free_' || v_suffix,'Shared Free','both',
      'A shared Free audience must be rejected.',0,
      'Free plans must have separate Salon and Independent audiences.'
    );
    raise exception 'shared_both_audience_free_plan_was_allowed';
  exception when sqlstate '22023' then
    null;
  end;

  v_paid_version_id := public.platform_owner_create_subscription_plan_version(
    v_paid_plan_id, 'monthly', 'KES', 150000, 14, now(), null,
    'Create rollback-only paid trial price with owner-configured fourteen-day term.'
  );

  v_free_version_id := public.platform_owner_create_subscription_plan_version(
    v_free_plan_id, 'monthly', 'KES', 0, 0, now(), null,
    'Create rollback-only zero-price Free plan with no trial.'
  );

  begin
    perform public.platform_owner_create_subscription_plan_version(
      v_free_plan_id, 'annual', 'KES', 0, 0, now(), null,
      'Invalid annual Free price must be rejected.'
    );
    raise exception 'annual_free_price_was_allowed';
  exception when sqlstate '22023' then
    null;
  end;

  begin
    perform public.platform_owner_create_subscription_plan_version(
      v_free_plan_id, 'monthly', 'KES', 0, 0, now(), now() + interval '30 days',
      'Invalid time-limited Free fallback must be rejected.'
    );
    raise exception 'time_limited_free_price_was_allowed';
  exception when sqlstate '22023' then
    null;
  end;

  -- The database rejects a paid trial duration above the owner-configured maximum.
  begin
    perform public.platform_owner_create_subscription_plan_version(
      v_paid_plan_id, 'annual', 'KES', 1200000, 91, now(), null,
      'Invalid ninety-one-day paid trial must be rejected.'
    );
    raise exception 'paid_trial_duration_above_ninety_days_was_allowed';
  exception when sqlstate '22023' then
    null;
  end;

  v_feature_id := public.platform_owner_create_subscription_feature(
    'trial.acceptance.' || v_suffix,
    'Trial Acceptance Baseline',
    'boolean',
    'Rollback-only feature for trial and Free entitlement snapshots.',
    'Create rollback-only active baseline feature for lifecycle acceptance.'
  );

  perform public.platform_owner_set_subscription_plan_version_feature(
    v_paid_version_id, v_feature_id, 'true'::jsonb,
    'Attach rollback-only baseline feature to paid trial plan.'
  );
  perform public.platform_owner_set_subscription_plan_version_feature(
    v_free_version_id, v_feature_id, 'true'::jsonb,
    'Attach rollback-only baseline feature to Free fallback plan.'
  );
  perform public.platform_owner_set_subscription_feature_classification(
    v_feature_id, 'baseline',
    'Classify rollback-only test feature as baseline.'
  );
  perform public.platform_owner_set_subscription_feature_active(
    v_feature_id, true,
    'Activate rollback-only baseline feature for lifecycle acceptance.'
  );
  perform public.platform_owner_set_subscription_plan_active(
    v_paid_plan_id, true,
    'Activate rollback-only paid plan for provider trial acceptance.'
  );
  perform public.platform_owner_set_subscription_plan_active(
    v_free_plan_id, true,
    'Activate rollback-only Free plan for trial fallback acceptance.'
  );
  perform public.platform_owner_set_subscription_plan_version_sales(
    v_paid_version_id, true,
    'Publish rollback-only owner-configured fourteen-day paid price for trial acceptance.'
  );
  perform public.platform_owner_set_subscription_plan_version_sales(
    v_free_version_id, true,
    'Publish rollback-only zero-price Free fallback.'
  );

  -- Provider billing actor starts the owner-configured fourteen-day trial.
  perform set_config('request.jwt.claim.sub', v_provider_actor::text, true);
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub',v_provider_actor,'role','authenticated','aal','aal1')::text, true);

  -- The RPC itself rejects a trial request that omits explicit terms acceptance.
  begin
    perform public.provider_start_subscription_trial(
      v_provider_account,
      v_paid_version_id,
      false,
      'trial-no-consent-' || v_suffix
    );
    raise exception 'trial_started_without_terms_acceptance';
  exception when sqlstate '22023' then
    null;
  end;

  v_subscription_id := public.provider_start_subscription_trial(
    v_provider_account,
    v_paid_version_id,
    true,
    'trial-accept-' || v_suffix
  );

  -- Repeating the same request returns the same subscription.
  v_duplicate_id := public.provider_start_subscription_trial(
    v_provider_account,
    v_paid_version_id,
    true,
    'trial-accept-' || v_suffix
  );

  if v_duplicate_id <> v_subscription_id then
    raise exception 'trial_start_idempotency_returned_different_subscription';
  end if;

  -- A different request key cannot claim a second trial for the same provider.
  begin
    perform public.provider_start_subscription_trial(
      v_provider_account,
      v_paid_version_id,
      true,
      'second-trial-' || v_suffix
    );
    raise exception 'second_trial_claim_was_allowed';
  exception when sqlstate '23505' then
    null;
  end;

  perform set_config('role', 'postgres', true);
  select trial_started_at, trial_ends_at, free_fallback_plan_version_id,
         terms_version, terms_accepted_at, terms_acceptance_channel, trial_days
    into v_trial_started_at, v_trial_ends_at, v_claim_free_version_id,
         v_terms_version, v_terms_accepted_at, v_terms_channel, v_trial_days
  from public.provider_subscription_trial_claims
  where provider_account_id = v_provider_account
    and subscription_id = v_subscription_id;

  if v_claim_free_version_id <> v_free_version_id then
    raise exception 'trial_did_not_pin_selected_free_fallback_version';
  end if;

  if v_trial_ends_at is null or v_trial_days <> 14
     or abs(extract(epoch from (v_trial_ends_at-v_trial_started_at)) - 1209600) > 1 then
    raise exception 'trial_claim_does_not_match_owner_configured_fourteen_days';
  end if;

  select event_data into v_trial_event
  from public.subscription_events
  where subscription_id = v_subscription_id
    and event_type = 'trial.started'
  order by created_at desc
  limit 1;

  if v_trial_event is null
     or v_trial_event ->> 'trial_duration_days' is distinct from '14'
     or v_trial_event ->> 'trial_duration_hours' is distinct from '336'
     or v_trial_event ->> 'payment_attempted' is distinct from 'false'
     or v_trial_event ->> 'payment_collected' is distinct from 'false'
     or v_trial_event ->> 'recurring_payment_authorized' is distinct from 'false' then
    raise exception 'trial_started_event_duration_or_payment_flags_invalid';
  end if;

  if v_terms_version is distinct from 'provider-trial-free-fallback-v1'
     or v_terms_accepted_at is distinct from v_trial_started_at
     or v_terms_channel is distinct from 'provider_billing_workspace' then
    raise exception 'trial_terms_acceptance_not_recorded';
  end if;

  if not exists (
    select 1 from public.provider_subscriptions
    where id = v_subscription_id
      and status = 'trialing'
      and trial_ends_at = v_trial_ends_at
      and amount_minor = 150000
      and currency_code = 'KES'
      and current_period_start = v_trial_started_at
      and current_period_end = v_trial_ends_at
  ) then
    raise exception 'provider_trial_subscription_snapshot_invalid';
  end if;

  select count(*) into v_entitlement_count
  from public.provider_subscription_entitlements
  where subscription_id = v_subscription_id
    and provider_account_id = v_provider_account;

  if v_entitlement_count <> 1 then
    raise exception 'paid_trial_entitlement_snapshot_missing';
  end if;

  -- The owner cannot disable, withdraw or mutate the pinned Free fallback
  -- while a provider is still in its trial.
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claim.sub', v_platform_owner::text, true);
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub',v_platform_owner,'role','authenticated','aal','aal2')::text, true);

  begin
    perform public.platform_owner_set_subscription_plan_active(
      v_free_plan_id, false, 'Attempt to deactivate pinned Free fallback.'
    );
    raise exception 'pinned_free_plan_deactivation_was_allowed';
  exception when sqlstate '55000' then null;
  end;

  begin
    perform public.platform_owner_set_subscription_plan_version_sales(
      v_free_version_id, false, 'Attempt to withdraw pinned Free fallback price.'
    );
    raise exception 'pinned_free_price_withdrawal_was_allowed';
  exception when sqlstate '55000' then null;
  end;

  perform set_config('role', 'postgres', true);

  begin
    update public.subscription_plan_version_features
    set feature_value = 'false'::jsonb
    where plan_version_id = v_free_version_id
      and feature_id = v_feature_id;
    raise exception 'pinned_free_entitlement_mutation_was_allowed';
  exception when sqlstate '55000' then null;
  end;

  begin
    insert into public.subscription_plan_version_features (
      plan_version_id, feature_id, feature_value
    )
    values (v_free_version_id, v_feature_id, 'true'::jsonb);
    raise exception 'pinned_free_entitlement_insertion_was_allowed';
  exception when sqlstate '55000' then null;
  end;

  begin
    update public.subscription_plan_version_features
    set plan_version_id = v_paid_version_id
    where plan_version_id = v_free_version_id
      and feature_id = v_feature_id;
    raise exception 'pinned_free_entitlement_move_was_allowed';
  exception when sqlstate '55000' then null;
  end;

  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claim.sub', v_platform_owner::text, true);
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub',v_platform_owner,'role','authenticated','aal','aal2')::text, true);

  begin
    perform public.platform_owner_set_subscription_feature_active(
      v_feature_id, false, 'Attempt to disable feature required by pinned Free fallback.'
    );
    raise exception 'pinned_free_entitlement_feature_deactivation_was_allowed';
  exception when check_violation then null;
  end;

  begin
    perform public.platform_owner_set_subscription_feature_classification(
      v_feature_id, 'paid', 'Attempt to reclassify pinned Free baseline feature.'
    );
    raise exception 'pinned_free_entitlement_feature_reclassification_was_allowed';
  exception when sqlstate '55000' then null;
  end;

  perform set_config('role', 'postgres', true);

  -- Move the trial end into the past in this rollback-only test transaction.
  update public.provider_subscriptions
  set trial_ends_at = now() - interval '1 minute'
  where id = v_subscription_id;

  -- The expiry worker is service-role/cron only and performs a no-charge Free conversion.
  perform set_config('role', 'service_role', true);
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims',
    jsonb_build_object('role','service_role')::text, true);

  v_free_subscription_id := public.expire_unpaid_provider_trial_to_free(
    v_subscription_id,
    'trial-to-free-' || v_suffix
  );

  v_duplicate_free_id := public.expire_unpaid_provider_trial_to_free(
    v_subscription_id,
    'different-idempotency-key-' || v_suffix
  );

  if v_duplicate_free_id <> v_free_subscription_id then
    raise exception 'trial_free_conversion_retry_created_duplicate_subscription';
  end if;

  perform set_config('role', 'postgres', true);

  select status into v_old_status
  from public.provider_subscriptions
  where id = v_subscription_id;

  select status, amount_minor, currency_code, billing_interval,
         current_period_start, current_period_end
    into v_new_status, v_new_amount, v_new_currency, v_new_interval,
         v_new_period_start, v_new_period_end
  from public.provider_subscriptions
  where id = v_free_subscription_id
    and provider_account_id = v_provider_account;

  if v_old_status <> 'expired' then
    raise exception 'expired_trial_subscription_not_closed';
  end if;

  if v_new_status <> 'active'
     or v_new_amount <> 0
     or v_new_currency <> 'KES'
     or v_new_interval <> 'monthly'
     or v_new_period_start is null
     or v_new_period_end <= v_new_period_start then
    raise exception 'free_subscription_snapshot_invalid';
  end if;

  if not exists (
    select 1
    from public.provider_subscriptions free_subscription
    join public.subscription_plan_versions free_price
      on free_price.id = free_subscription.plan_version_id
    join public.subscription_plans free_plan
      on free_plan.id = free_price.plan_id
    where free_subscription.id = v_free_subscription_id
      and free_plan.tier_code = 'free'
      and free_plan.audience = v_provider_type
      and free_price.amount_minor = 0
      and free_price.trial_days = 0
  ) then
    raise exception 'free_subscription_does_not_match_provider_type_free_plan';
  end if;

  select count(*) into v_entitlement_count
  from public.provider_subscription_entitlements
  where subscription_id = v_free_subscription_id
    and provider_account_id = v_provider_account
    and feature_key = (select feature_key from public.subscription_features where id=v_feature_id)
    and effective_until is null;

  if v_entitlement_count <> 1 then
    raise exception 'free_entitlement_snapshot_missing';
  end if;

  if exists (
    select 1 from public.provider_subscription_entitlements
    where subscription_id = v_subscription_id
      and provider_account_id = v_provider_account
      and (effective_until is null or effective_until > clock_timestamp())
  ) then
    raise exception 'paid_trial_entitlements_not_ended';
  end if;

  select count(*) into v_operation_count
  from public.provider_subscription_lifecycle_operations
  where source_subscription_id = v_subscription_id
    and target_subscription_id = v_free_subscription_id
    and operation_type = 'trial_to_free';

  if v_operation_count <> 1 then
    raise exception 'trial_to_free_lifecycle_operation_not_unique';
  end if;

  -- Once the provider is on Free, the owner cannot withdraw that active
  -- subscription's plan, price version, mapped feature or commercial class.
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claim.sub', v_platform_owner::text, true);
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub',v_platform_owner,'role','authenticated','aal','aal2')::text, true);

  begin
    perform public.platform_owner_set_subscription_plan_active(
      v_free_plan_id, false, 'Attempt to deactivate an active Free subscriber plan.'
    );
    raise exception 'active_free_plan_deactivation_was_allowed';
  exception when sqlstate '55000' then null;
  end;

  begin
    perform public.platform_owner_set_subscription_plan_version_sales(
      v_free_version_id, false, 'Attempt to withdraw an active Free subscriber price.'
    );
    raise exception 'active_free_price_withdrawal_was_allowed';
  exception when sqlstate '55000' then null;
  end;

  begin
    perform public.platform_owner_set_subscription_feature_active(
      v_feature_id, false, 'Attempt to disable an active Free subscriber feature.'
    );
    raise exception 'active_free_feature_deactivation_was_allowed';
  exception when sqlstate '55000' then null;
  end;

  begin
    perform public.platform_owner_set_subscription_feature_classification(
      v_feature_id, 'paid', 'Attempt to reclassify active Free subscriber feature.'
    );
    raise exception 'active_free_feature_reclassification_was_allowed';
  exception when sqlstate '55000' then null;
  end;

  perform set_config('role', 'postgres', true);

  begin
    update public.subscription_plan_version_features
    set feature_value = 'false'::jsonb
    where plan_version_id = v_free_version_id
      and feature_id = v_feature_id;
    raise exception 'active_free_entitlement_update_was_allowed';
  exception when sqlstate '55000' then null;
  end;

  begin
    insert into public.subscription_plan_version_features (
      plan_version_id, feature_id, feature_value
    )
    values (v_free_version_id, v_feature_id, 'true'::jsonb);
    raise exception 'active_free_entitlement_insert_was_allowed';
  exception when sqlstate '55000' then null;
  end;

  begin
    update public.subscription_plan_version_features
    set plan_version_id = v_paid_version_id
    where plan_version_id = v_free_version_id
      and feature_id = v_feature_id;
    raise exception 'active_free_entitlement_move_was_allowed';
  exception when sqlstate '55000' then null;
  end;

  select count(*) into v_invoice_count
  from public.subscription_invoices
  where subscription_id in (v_subscription_id,v_free_subscription_id);

  select count(*) into v_payment_count
  from public.subscription_payments payment_record
  join public.subscription_invoices invoice_record
    on invoice_record.id = payment_record.invoice_id
  where invoice_record.subscription_id in (v_subscription_id,v_free_subscription_id);

  if v_invoice_count <> 0 or v_payment_count <> 0 then
    raise exception 'trial_or_free_conversion_created_invoice_or_payment';
  end if;

  -- Direct service-role writes to subscription state are rejected.
  perform set_config('role', 'service_role', true);
  begin
    insert into public.provider_subscriptions (
      provider_account_id, plan_version_id, status,
      billing_interval, currency_code, amount_minor
    )
    values (
      v_provider_account, v_paid_version_id, 'pending',
      'monthly', 'KES', 150000
    );
    raise exception 'service_role_direct_subscription_insert_was_allowed';
  exception when insufficient_privilege then
    null;
  end;
end
$test$;

rollback;

select 'PASS — one owner-configured trial per provider (tested at fourteen days), idempotent activation, no-charge expiry and matching Free conversion, entitlement snapshots and trusted write guards; all test data rolled back' as result;
