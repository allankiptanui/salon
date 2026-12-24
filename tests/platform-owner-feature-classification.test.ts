import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const actions = readFileSync('app/platform-owner/actions.ts', 'utf8');
const controls = readFileSync('app/platform-owner/owner-feature-policy-controls.tsx', 'utf8');
const ownerConsole = readFileSync('app/platform-owner/subscriptions/page.tsx', 'utf8');
const resolver = readFileSync('lib/subscriptions/entitlements.ts', 'utf8');
const policy = readFileSync('lib/subscriptions/feature-policy.ts', 'utf8');

describe('platform-owner feature policy preparation', () => {
  it('requires the platform-owner MFA gate and a reason for every classification change', () => {
    expect(actions).toContain('await requirePlatformOwner()');
    expect(actions).toContain('platform_owner_set_subscription_feature_classification');
    expect(actions).toContain('reason.length < 12');
    expect(actions).toContain('reason.length > 1000');
    expect(actions).toContain("revalidatePath('/platform-owner')");
  });

  it('offers only the four approved policy states and explains that no restriction is activated', () => {
    expect(controls).toContain("'baseline'");
    expect(controls).toContain("'paid'");
    expect(controls).toContain("'metered'");
    expect(controls).toContain("'unclassified'");
    expect(controls).toContain('Feature classification is policy preparation only');
    expect(controls).toContain('Entitlement enforcement remains disabled');
  });

  it('loads persisted classifications in the owner portal and entitlement resolver', () => {
    expect(ownerConsole).toContain('OwnerFeaturePolicyControls');
    expect(ownerConsole).toContain('commercial_classification');
    expect(resolver).toContain(".select('feature_key,commercial_classification')");
    expect(resolver).toContain('classifications.get(row.feature_key)');
    expect(policy).toContain('normalizeSubscriptionFeatureClassification');
  });

  it('keeps enforcement hard-disabled and does not invent a feature catalogue', () => {
    expect(policy).toContain('Object.freeze({})');
    expect(policy).toContain('export function isSubscriptionEnforcementEnabled(): false');
    expect(resolver).toContain("enforcementMode: 'compatibility'");
    expect(resolver).toContain('enforcementEnabled: false');
  });
});
