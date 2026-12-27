export type EnforcementReadinessInput = {
  activeFeatureCount: number;
  unclassifiedFeatureCount: number;
  activePlanCount: number;
  publishedPriceVersionCount: number;
  providerSubscriptionCount: number;
  entitlementSnapshotCount: number;
  authenticatedOwnerAcceptance: boolean;
  nonOwnerDenialAcceptance: boolean;
  businessBoundaryCoverage: boolean;
  regressionAcceptance: boolean;
};

export type EnforcementReadiness = {
  ready: false;
  status: 'blocked';
  blockers: string[];
};

/**
 * A deliberately non-authorizing readiness assessment. It cannot enable
 * enforcement; the return type is permanently blocked until a separately
 * reviewed rollout implementation exists.
 */
export function assessSubscriptionEnforcementReadiness(
  input: EnforcementReadinessInput
): EnforcementReadiness {
  const blockers: string[] = [];

  if (input.activeFeatureCount === 0) blockers.push('No active feature definitions');
  if (input.unclassifiedFeatureCount > 0) blockers.push('Some active features remain unclassified');
  if (input.activePlanCount === 0) blockers.push('No approved active subscription plans');
  if (input.publishedPriceVersionCount === 0) blockers.push('No published price versions');
  if (input.providerSubscriptionCount === 0) blockers.push('No provider subscription lifecycle acceptance');
  if (input.entitlementSnapshotCount === 0) blockers.push('No provider entitlement snapshots');
  if (!input.authenticatedOwnerAcceptance) blockers.push('Authenticated owner MFA acceptance is outstanding');
  if (!input.nonOwnerDenialAcceptance) blockers.push('Non-owner direct-RPC denial acceptance is outstanding');
  if (!input.businessBoundaryCoverage) blockers.push('Server and database business-write boundary coverage is incomplete');
  if (!input.regressionAcceptance) blockers.push('Booking, workforce, finance, notifications and marketplace regression acceptance is outstanding');

  // A successful checklist must not silently become an authorization signal.
  blockers.push('A separately approved rollout and rollback design is still required');

  return { ready: false, status: 'blocked', blockers };
}
