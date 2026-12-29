import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const page = readFileSync('app/platform-owner/subscriptions/page.tsx', 'utf8');
const controls = readFileSync('app/platform-owner/owner-subscription-management-controls.tsx', 'utf8');
const priceControls = readFileSync('app/platform-owner/owner-price-version-controls.tsx', 'utf8');
const policy = readFileSync('app/platform-owner/owner-feature-policy-controls.tsx', 'utf8');
const actions = readFileSync('app/platform-owner/actions.ts', 'utf8');

describe('Platform Owner subscription workspace presentation', () => {
  it('keeps subscription reads behind the platform-owner gate', () => {
    expect(page).toContain('await requirePlatformOwner()');
    expect(page.indexOf('await requirePlatformOwner()')).toBeLessThan(page.indexOf("from('subscription_plans')"));
  });

  it('provides section navigation and labels counts as loaded catalogue data', () => {
    expect(page).toContain('href="#subscription-plans"');
    expect(page).toContain('href="#subscription-feature-definitions"');
    expect(page).toContain('href="#subscription-entitlement-drafts"');
    expect(page).toContain('href="#feature-policy"');
    expect(page).toContain('href="#catalogue-audit"');
    expect(page).toContain('Plans loaded');
    expect(page).toContain('Sales-enabled versions');
  });

  it('keeps plan identity, immutable versions and draft entitlements distinct', () => {
    expect(controls).toContain('Audience/tier identity is fixed after creation');
    expect(priceControls).toContain('Create unpublished price version');
    expect(controls).toContain('Assign feature values to a draft version');
    expect(controls).toContain('Sales enabled');
  });

  it('keeps feature classification separate from activation and enforcement', () => {
    expect(policy).toContain('Feature classification is policy preparation only');
    expect(policy).toContain('Entitlement enforcement remains disabled');
    expect(actions).toContain("db.rpc('platform_owner_set_subscription_feature_classification'");
    expect(actions).toContain("db.rpc('platform_owner_set_subscription_feature_active'");
  });
});
