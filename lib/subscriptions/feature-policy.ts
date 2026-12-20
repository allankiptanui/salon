/**
 * Lilland subscription feature classification registry.
 *
 * Keep this registry empty until the platform owner approves the baseline,
 * paid, and metered feature matrix. Unknown keys remain unclassified and are
 * never treated as a paid entitlement or as permission to block a workflow.
 */

export type SubscriptionFeatureClassification =
  | 'baseline'
  | 'paid'
  | 'metered'
  | 'unclassified';

export type SubscriptionFeaturePolicy = {
  classification: Exclude<SubscriptionFeatureClassification, 'unclassified'>;
  description: string;
};

/**
 * Add keys only after the owner has approved their commercial classification
 * and the feature's server-side enforcement points have been mapped.
 */
export const SUBSCRIPTION_FEATURE_POLICIES: Readonly<
  Record<string, SubscriptionFeaturePolicy>
> = Object.freeze({});

export function classifySubscriptionFeature(
  featureKey: string
): SubscriptionFeatureClassification {
  return SUBSCRIPTION_FEATURE_POLICIES[featureKey]?.classification ?? 'unclassified';
}

export function isSubscriptionEnforcementEnabled(): false {
  return false;
}
