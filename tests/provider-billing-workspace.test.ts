import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const billing = readFileSync('app/provider/billing/page.tsx', 'utf8');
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

  it('shows only active plans eligible for the provider account audience', () => {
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

  it('does not initiate charges or mutate subscription records from the read-only workspace', () => {
    expect(billing).not.toContain(".insert(");
    expect(billing).not.toContain(".update(");
    expect(billing).not.toContain(".upsert(");
    expect(billing).not.toContain(".rpc(");
    expect(billing).toContain('This page cannot initiate a charge.');
    expect(billing).toContain('Checkout, renewals and subscription changes are not enabled.');
  });

  it('provides billing navigation to salon administrators and independent professionals', () => {
    expect(layout).toContain("label: 'Billing'");
    expect(layout).toContain("from('salon_memberships')");
    expect(layout).toContain("from('provider_account_memberships')");
    expect(settings).toContain('href="/provider/billing"');
  });
});
