import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  classifySubscriptionFeature,
  isSubscriptionEnforcementEnabled,
  SUBSCRIPTION_FEATURE_POLICIES
} from '@/lib/subscriptions/feature-policy';

const resolver = readFileSync('lib/subscriptions/entitlements.ts', 'utf8');

describe('subscription entitlement foundation', () => {
  it('keeps feature classification unconfigured until the owner approves the feature matrix', () => {
    expect(Object.keys(SUBSCRIPTION_FEATURE_POLICIES)).toHaveLength(0);
    expect(classifySubscriptionFeature('booking.monthly_limit')).toBe('unclassified');
    expect(isSubscriptionEnforcementEnabled()).toBe(false);
  });

  it('validates request identity and active provider membership before service-role reads', () => {
    expect(resolver).toContain('requestDb.auth.getUser()');
    expect(resolver).toContain("from('provider_account_memberships')");
    expect(resolver).toContain("from('salon_memberships')");
    expect(resolver.indexOf('if (!hasIndependentMembership && !hasSalonMembership)')).toBeLessThan(
      resolver.indexOf('const privilegedDb = admin()')
    );
    expect(resolver).toContain("from('profiles')");
    expect(resolver).toContain('profile.suspended_at || profile.deleted_at');
    expect(resolver).not.toContain('user_metadata');
  });

  it('returns snapshots and usage as context without granting or enforcing features', () => {
    expect(resolver).toContain("from('provider_subscriptions')");
    expect(resolver).toContain("from('provider_subscription_entitlements')");
    expect(resolver).toContain("from('subscription_usage')");
    expect(resolver).toContain("enforcementMode: 'compatibility'");
    expect(resolver).toContain('enforcementEnabled: false');
    expect(resolver).toContain('enforced: false');
    expect(resolver).not.toContain('throw new Error(\'subscription_required\')');
    expect(resolver).not.toContain('notFound()');
  });
});
