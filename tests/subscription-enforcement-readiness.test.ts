import { describe, expect, it } from 'vitest';
import {
  assessSubscriptionEnforcementReadiness
} from '@/lib/subscriptions/enforcement-readiness';

const completeInput = {
  activeFeatureCount: 12,
  unclassifiedFeatureCount: 0,
  activePlanCount: 3,
  publishedPriceVersionCount: 3,
  providerSubscriptionCount: 20,
  entitlementSnapshotCount: 40,
  authenticatedOwnerAcceptance: true,
  nonOwnerDenialAcceptance: true,
  businessBoundaryCoverage: true,
  regressionAcceptance: true
};

describe('subscription enforcement readiness', () => {
  it('reports missing commercial, lifecycle and security prerequisites', () => {
    const result = assessSubscriptionEnforcementReadiness({
      ...completeInput,
      activeFeatureCount: 0,
      unclassifiedFeatureCount: 4,
      activePlanCount: 0,
      publishedPriceVersionCount: 0,
      providerSubscriptionCount: 0,
      entitlementSnapshotCount: 0,
      authenticatedOwnerAcceptance: false,
      nonOwnerDenialAcceptance: false,
      businessBoundaryCoverage: false,
      regressionAcceptance: false
    });

    expect(result.status).toBe('blocked');
    expect(result.ready).toBe(false);
    expect(result.blockers.length).toBeGreaterThan(8);
  });

  it('never returns ready, even if all supplied prerequisites are true', () => {
    const result = assessSubscriptionEnforcementReadiness(completeInput);
    expect(result.ready).toBe(false);
    expect(result.status).toBe('blocked');
    expect(result.blockers).toContain(
      'A separately approved rollout and rollback design is still required'
    );
  });

  it('does not contain an enforcement activation path', () => {
    const result = assessSubscriptionEnforcementReadiness(completeInput);
    expect(Object.keys(result).sort()).toEqual(['blockers', 'ready', 'status']);
  });
});
