import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const legacyRoute = readFileSync('app/app/admin/subscriptions/page.tsx', 'utf8');
const ownerConsole = readFileSync('app/platform-owner/subscriptions/page.tsx', 'utf8');
const controls = readFileSync('app/platform-owner/owner-subscription-management-controls.tsx', 'utf8');
const actions = readFileSync('app/platform-owner/actions.ts', 'utf8');

describe('subscription catalogue authority', () => {
  it('routes the former catalogue-editor page to the MFA-gated owner console', () => {
    expect(legacyRoute).toContain("redirect('/platform-owner/subscriptions')");
    expect(legacyRoute).not.toContain("requirePlatformCapability('catalogue_editor')");
    expect(legacyRoute).not.toContain("from '@/components/subscription-catalog-admin'");
  });

  it('keeps all plan, feature and entitlement authoring in the owner console', () => {
    expect(ownerConsole).toContain('await requirePlatformOwner()');
    expect(controls).toContain('createSubscriptionPlanAction');
    expect(controls).toContain('updateSubscriptionPlanAction');
    expect(controls).toContain('createSubscriptionFeatureAction');
    expect(controls).toContain('updateSubscriptionFeatureAction');
    expect(controls).toContain('setSubscriptionPlanFeatureAction');
    expect(controls).toContain('removeSubscriptionPlanFeatureAction');
    expect(controls).toContain('<option value="bronze">Bronze</option>');
    expect(controls).toContain('<option value="silver">Silver</option>');
    expect(controls).toContain('<option value="gold">Gold</option>');
    expect(controls).toContain('Independent / Marketplace');
    expect(controls).toContain('Free must be created as two separate plans');
    expect(actions).toContain("(tierCode === 'free' && audience === 'both')");
  });

  it('does not call legacy catalogue-editor RPCs from owner UI code', () => {
    expect(controls).not.toContain('admin_create_subscription_plan');
    expect(controls).not.toContain('admin_create_subscription_feature');
    expect(controls).not.toContain('admin_set_subscription_plan_version_feature');
    expect(actions).toContain("db.rpc('platform_owner_create_subscription_plan'");
    expect(actions).toContain("db.rpc('platform_owner_update_subscription_plan'");
    expect(actions).toContain("db.rpc('platform_owner_create_subscription_feature'");
    expect(actions).toContain("db.rpc('platform_owner_update_subscription_feature'");
    expect(actions).toContain("db.rpc('platform_owner_set_subscription_plan_version_feature'");
  });

  it('keeps Free at zero trial days while allowing owner-configured paid trial durations', () => {
    const migration = readFileSync('supabase/migrations/20261224110000_subscription_owner_catalogue_authority_v1.sql', 'utf8');
    const priceControls = readFileSync('app/platform-owner/owner-price-version-controls.tsx', 'utf8');
    expect(priceControls).toContain('name="trialDays"');
    expect(actions).toContain('Number.isInteger(trialDays)');
    expect(actions).toContain('trialDays > 90');
    expect(actions).toContain('p_trial_days: trialDays');
    expect(migration).toContain('p_amount_minor <> 0 or p_trial_days <> 0');
    expect(migration).toContain("p_currency_code <> 'KES'");
    expect(migration).toContain("p_billing_interval <> 'monthly'");
    expect(migration).toContain('p_sales_ends_at is not null');
    expect(migration).toContain('subscription_price_incompatible_with_plan_tier');
  });
});
