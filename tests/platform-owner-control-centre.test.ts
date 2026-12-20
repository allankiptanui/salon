import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const page = readFileSync('app/platform-owner/page.tsx', 'utf8');
const gate = readFileSync('lib/platform-owner.ts', 'utf8');

describe('platform owner control centre', () => {
  it('uses the exclusive platform-owner gate before reading platform-wide data', () => {
    expect(page).toContain('await requirePlatformOwner()');
    expect(page.indexOf('await requirePlatformOwner()')).toBeLessThan(page.indexOf('const db = admin()'));
    expect(gate).toContain("data.claims.aal !== 'aal2'");
    expect(gate).toContain("admin().rpc('is_platform_owner'");
  });

  it('provides system-wide read-only provider and subscription visibility', () => {
    expect(page).toContain("from('provider_accounts')");
    expect(page).toContain("from('provider_subscriptions')");
    expect(page).toContain("from('subscription_plans')");
    expect(page).toContain("from('subscription_plan_versions')");
    expect(page).toContain("from('subscription_features')");
    expect(page).toContain("from('subscription_invoices')");
    expect(page).toContain("from('subscription_payments')");
    expect(page).toContain("from('subscription_catalog_events')");
  });

  it('does not expose mutations, enforcement switches, checkout or payment actions', () => {
    expect(page).not.toContain('.insert(');
    expect(page).not.toContain('.update(');
    expect(page).not.toContain('.upsert(');
    expect(page).toContain("db.rpc('platform_owner_get_subscription_rollout_draft')");
    expect(page).not.toContain("platform_owner_save_subscription_rollout_draft");
    expect(page).not.toContain("platform_owner_set_subscription_feature_classification");
    expect(page).not.toContain("admin_set_subscription_plan_active");
    expect(page).not.toContain("admin_set_subscription_plan_version_sales");
    expect(page).toContain('This release has no enforcement switch');
    expect(page).toContain('Owner-only catalogue controls are available behind MFA and database authorization.');
    expect(page).toContain('Provider subscription charges, refunds, enforcement, commission changes and M-Pesa remain unavailable.');
  });

  it('clearly communicates that compatibility safeguards remain in place', () => {
    expect(page).toContain('Compatibility safeguards retained');
    expect(page).toContain('no paid-only feature gates have been activated');
    expect(page).toContain('No prices or plan terms have been invented');
  });
});
