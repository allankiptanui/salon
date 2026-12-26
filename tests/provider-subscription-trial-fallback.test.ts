import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const migration = readFileSync(
  'supabase/migrations/20261224120000_provider_subscription_trial_and_free_fallback_v1.sql',
  'utf8'
);
const ownerPriceMigration = readFileSync(
  'supabase/migrations/20261224110000_subscription_owner_catalogue_authority_v1.sql',
  'utf8'
);
const providerPage = readFileSync('app/provider/billing/page.tsx', 'utf8');
const providerAction = readFileSync('app/provider/billing/actions.ts', 'utf8');
const databaseTypes = readFileSync('lib/supabase/database.types.ts', 'utf8');
const freeSpec = readFileSync('docs/architecture/SUBSCRIPTION_FREE_PLAN_ENTITLEMENTS_PROPOSAL.md', 'utf8');

describe('provider subscription trial and Free fallback foundation', () => {
  it('uses a seven-day default while allowing owner-configured paid trials and zero-day Free', () => {
    expect(ownerPriceMigration).toContain('if not found or v_tier_code is null then');
    expect(ownerPriceMigration).toContain("p_currency_code <> 'KES'");
    expect(ownerPriceMigration).toContain("p_billing_interval <> 'monthly'");
    expect(ownerPriceMigration).toContain('p_sales_ends_at is not null');
    expect(ownerPriceMigration).toContain("p_tier_code = 'free' and p_audience = 'both'");
    expect(ownerPriceMigration).toContain('p_trial_days <> 0');
    expect(migration).toContain('check (trial_ends_at = trial_started_at + make_interval(days => trial_days))');
    expect(migration).toContain('trial_days integer not null check (trial_days between 1 and 90)');
    expect(migration).toContain('v_trial_end := v_now + make_interval(days => v_trial_days)');
    expect(migration).toContain('terms_accepted_at timestamptz not null');
    expect(migration).toContain('trial_days integer not null check (trial_days between 1 and 90)');
    expect(migration).toContain('p_terms_accepted is distinct from true');
    expect(migration).toContain("'provider-trial-free-fallback-v1'");
    expect(migration).toContain('v_trial_end := v_now + make_interval(days => v_trial_days)');
  });

  it('requires active provider billing authority and a published Free fallback before trial activation', () => {
    const start = migration.slice(
      migration.indexOf('create or replace function public.provider_start_subscription_trial'),
      migration.indexOf('$function$;', migration.indexOf('create or replace function public.provider_start_subscription_trial')) + 11
    );
    expect(start).toContain('auth.uid()');
    expect(start).toContain("public.provider_account_can_manage_billing(p_provider_account_id)");
    expect(start).toContain("v_provider_status <> 'active'");
    expect(start).toContain('published_free_fallback_required_before_trial');
    expect(start).toContain('provider_subscription_trial_claims');
    expect(start).toContain('for update');
    expect(start).toContain('free_fallback_plan_version_id');
    expect(start).toContain('free_price.sales_ends_at is null');
    expect(start).toContain('for share of mapping_record, feature_record');
    expect(start).toContain('subscription_events');
  });

  it('creates an immutable, unique claim per provider account and makes retries idempotent', () => {
    expect(migration).toContain('provider_account_id uuid primary key');
    expect(migration).toContain('provider_trial_already_consumed');
    expect(migration).toContain("v_existing_claim.idempotency_key = btrim(p_idempotency_key)");
    expect(migration).toContain('unique (source_subscription_id, operation_type)');
    expect(migration).toContain('provider_subscription_lifecycle_history_is_immutable');
  });

  it('converts an expired unpaid trial to the matching active Free plan without issuing a charge', () => {
    const expiry = migration.slice(
      migration.indexOf('create or replace function public.expire_unpaid_provider_trial_to_free'),
      migration.indexOf('$function$;', migration.indexOf('create or replace function public.expire_unpaid_provider_trial_to_free')) + 11
    );
    expect(expiry).toContain("v_trial_status <> 'trialing'");
    expect(expiry).toContain("free_plan.tier_code = 'free'");
    expect(expiry).toContain('free_plan.audience = v_provider_type');
    expect(expiry).toContain('free_price.amount_minor = 0');
    expect(expiry).toContain('free_price.trial_days = 0');
    expect(expiry).toContain('trial_claim.free_fallback_plan_version_id');
    expect(expiry).toContain("'payment_attempted', false");
    expect(expiry).toContain("'payment_collected', false");
    expect(expiry).toContain("'subscription.downgraded_to_free'");
    expect(migration).toContain('private.provider_subscription_monthly_period_boundary');
    expect(migration).toContain('public.advance_due_provider_free_subscription_periods');
    expect(migration).toContain("'free_period.rolled_over'");
    const monthlyBoundary = migration.slice(
      migration.indexOf('create or replace function private.provider_subscription_monthly_period_boundary'),
      migration.indexOf('$function$;', migration.indexOf('create or replace function private.provider_subscription_monthly_period_boundary')) + 11
    );
    expect(monthlyBoundary).toContain("at time zone 'Africa/Nairobi'");
    expect(monthlyBoundary).toContain('least(');
    expect(expiry).not.toContain('subscription_invoices');
    expect(expiry).not.toContain('subscription_payments');
  });

  it('schedules an idempotent batch expiry worker with row locking', () => {
    expect(migration).toContain('for update skip locked');
    expect(migration).toContain('expire_unpaid_provider_trial_to_free');
    expect(migration).toContain("'lilland-provider-trial-expiry-free-downgrade-v1'");
    expect(migration).toContain("'* * * * *'");
    expect(migration).toContain('lilland-provider-free-period-rollover-v1');
    expect(migration).toContain('public.advance_due_provider_free_subscription_periods(100)');
    expect(migration).toContain('free_period.rolled_over');
    expect(migration).toContain('private.provider_subscription_monthly_period_boundary');
    expect(migration).toContain('revoke all on function public.expire_due_provider_subscription_trials(integer)');
  });

  it('exposes an eligibility hint and request-bound provider start action without a charge path', () => {
    expect(providerPage).toContain("db.rpc('provider_can_start_subscription_trial'");
    expect(providerPage).toContain("trialEligibilityByAccount.get(account.id) === true");
    expect(providerPage).toContain('Start {item.trial_days}-day free trial');
    expect(providerPage).toContain('item.trial_days > 0 && item.amount_minor > 0');
    expect(providerPage).toContain('In this release, no payment is attempted or collected');
    expect(providerPage).toContain('trial lasts {item.trial_days} days');
    expect(providerAction).toContain("db.rpc('provider_start_subscription_trial'");
    expect(providerAction).toContain('p_terms_accepted: true');
    expect(providerAction).toContain("acceptTrialTerms !== 'on'");
    expect(providerPage).toContain('This is not recurring-payment authorization.');
    expect(providerAction).toContain('createClient');
    expect(providerAction).not.toContain("from '@/lib/supabase/admin'");
    expect(providerAction).not.toContain('mpesa');
    expect(providerAction).not.toContain('payment_method');
  });

  it('keeps new lifecycle RPCs represented in the generated database types', () => {
    expect(databaseTypes).toContain('provider_start_subscription_trial');
    expect(databaseTypes).toContain('provider_can_start_subscription_trial');
    expect(databaseTypes).toContain('expire_unpaid_provider_trial_to_free');
    expect(databaseTypes).toContain('expire_due_provider_subscription_trials');
    expect(databaseTypes).toContain('advance_due_provider_free_subscription_periods');
    expect(databaseTypes).toContain('provider_subscription_trial_claims');
    expect(databaseTypes).toContain('provider_subscription_lifecycle_operations');
    expect(databaseTypes).toContain('free_fallback_plan_version_id: string');
    expect(databaseTypes).toContain('terms_accepted_at: string');
    expect(databaseTypes).toContain('trial_days: number');
  });

  it('matches the approved Free limits without seeding catalogue data', () => {
    expect(freeSpec).toContain('Confirmed bookings per monthly cycle');
    expect(freeSpec).toContain('**10**');
    expect(freeSpec).toContain('**5**');
    expect(migration).not.toContain('insert into public.subscription_plans');
    expect(migration).not.toContain('insert into public.subscription_features');
  });
});
