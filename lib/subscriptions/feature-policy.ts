/**
 * Lilland subscription feature classification registry.
 *
 * Persisted owner-approved classifications are authoritative. The static
 * registry remains an optional fallback for code-defined features. Unknown
 * keys stay unclassified and never authorize a restriction.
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
 * Keep this empty until code-defined policies are reviewed. The platform
 * owner's persisted classification is loaded by the server-side resolver.
 */
export const SUBSCRIPTION_FEATURE_POLICIES: Readonly<
  Record<string, SubscriptionFeaturePolicy>
> = Object.freeze({});

export function normalizeSubscriptionFeatureClassification(
  value: string | null | undefined
): SubscriptionFeatureClassification {
  if (
    value === 'baseline' ||
    value === 'paid' ||
    value === 'metered' ||
    value === 'unclassified'
  ) {
    return value;
  }
  return 'unclassified';
}

export function classifySubscriptionFeature(
  featureKey: string,
  persistedClassification?: string | null
): SubscriptionFeatureClassification {
  if (persistedClassification !== undefined && persistedClassification !== null) {
    return normalizeSubscriptionFeatureClassification(persistedClassification);
  }
  return SUBSCRIPTION_FEATURE_POLICIES[featureKey]?.classification ?? 'unclassified';
}

export function isSubscriptionEnforcementEnabled(): false {
  return false;
}
