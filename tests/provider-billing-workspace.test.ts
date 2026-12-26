import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const billing = readFileSync('app/provider/billing/page.tsx', 'utf8');
const trialActions = readFileSync('app/provider/billing/actions.ts', 'utf8');
const lifecycleMigration = readFileSync(
  'supabase/migrations/20261224120000_provider_subscription_trial_and_free_fallback_v1.sql',
  'utf8'
);
const layout = readFileSync('app/provider/layout.tsx', 'utf8');
const settings = readFileSync('app/app/[role]/settings/page.tsx', 'utf8');

describe('provider billing workspace', () => {
  it('supports billing authority for both salon and independent provider accounts', () => {
    expect(billing).toContain("from('provider_account_memberships')");
    expect(billing).toContain("from('salon_memberships')");
    expect(billing).toContain(".in('role', ['owner', 'admin'])");
    expect(billing).toContain(".eq('provider_type', 'independent')");
    expect(billing).toContain(".eq('provider_type', 'salon')");
    expect(billing).toContain("account.provider_type === 'salon' ? 'Salon provider' : 'Independent provider'");
  });

  it('shows only published plans and versions eligible for the provider audience', () => {
    expect(billing).toContain("from('subscription_plans')");
    expect(billing).toContain(".eq('active', true)");
    expect(billing).toContain(".eq('sales_enabled', true)");
    expect(billing).toContain("item.audience === 'both' || item.audience === account.provider_type");
    expect(billing).toContain("sales_ends_at.is.null,sales_ends_at.gt.");
  });

  it('shows subscription status, entitlements, invoices and recorded payments', () => {
    expect(billing).toContain("from('provider_subscriptions')");
    expect(billing).toContain("from('provider_subscription_entitlements')");
    expect(billing).toContain("from('subscription_invoices')");
    expect(billing).toContain("from('subscription_payments')");
    expect(billing).toContain("from('subscription_plan_version_features')");
    expect(billing).toContain("from('subscription_features')");
    expect(billing).toContain('Subscription entitlements');
    expect(billing).toContain('Invoices');
    expect(billing).toContain('Subscription payments');
  });

  it('offers the one-time trial only when the request-bound eligibility RPC allows it', () => {
    expect(billing).toContain("db.rpc('provider_can_start_subscription_trial'");
    expect(billing).toContain('trialEligibilityByAccount.get(account.id) === true');
    expect(billing).toContain('Start {item.trial_days}-day free trial');
    expect(billing).toContain('Eligible provider owners and administrators can start a one-time trial');
    expect(billing).toContain('trial starts subject to eligibility');
    expect(billing).toContain('item.trial_days > 0 && item.amount_minor > 0');
    expect(billing).toContain('In this release, no payment is attempted or collected');
    expect(billing).toContain('name="acceptTrialTerms"');
    expect(trialActions).toContain("acceptTrialTerms !== 'on'");
    expect(billing).toContain('automatically moves to its matching Free plan');
    expect(trialActions).toContain('p_terms_accepted: true');
    expect(trialActions).toContain("db.rpc('provider_start_subscription_trial'");
    expect(trialActions).toContain('revalidatePath(\'/provider/billing\')');
  });

  it('does not expose charge initiation, payment method collection or gateway calls', () => {
    expect(billing).not.toContain("db.rpc('create_subscription_payment'");
    expect(billing).not.toContain("db.rpc('initiate_mpesa_subscription'");
    expect(trialActions).not.toContain('mpesa');
    expect(trialActions).not.toContain('payment_method');
    expect(lifecycleMigration).toContain("'payment_attempted', false");
    expect(lifecycleMigration).toContain("'payment_collected', false");
    expect(lifecycleMigration).toContain("'payment_attempted', false");
  });

  it('keeps subscription initiation inside the database authorization and idempotency boundary', () => {
    expect(lifecycleMigration).toContain('public.provider_account_can_manage_billing(p_provider_account_id)');
    expect(lifecycleMigration).toContain('provider_trial_already_consumed');
    expect(lifecycleMigration).toContain('published_free_fallback_required_before_trial');
    expect(lifecycleMigration).toContain('provider_subscription_trial_claims');
  });

  it('provides billing navigation to salon administrators and independent professionals', () => {
    expect(layout).toContain("label: 'Billing'");
    expect(layout).toContain("from('salon_memberships')");
    expect(layout).toContain("from('provider_account_memberships')");
    expect(settings).toContain('href="/provider/billing"');
  });
});
