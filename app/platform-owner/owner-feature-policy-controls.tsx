'use client';

import { setSubscriptionFeatureClassificationAction } from './actions';

type Feature = {
  id: string;
  feature_key: string;
  feature_name: string;
  commercial_classification: 'baseline' | 'paid' | 'metered' | 'unclassified';
  active: boolean;
};

const CLASSIFICATIONS = [
  { value: 'unclassified', label: 'Unclassified' },
  { value: 'baseline', label: 'Baseline' },
  { value: 'paid', label: 'Paid' },
  { value: 'metered', label: 'Metered' }
] as const;

export function OwnerFeaturePolicyControls({ features }: { features: Feature[] }) {
  if (features.length === 0) {
    return (
      <p className="rounded-xl border border-line bg-surface p-4 text-sm text-muted">
        No feature definitions exist yet. Platform administrators may prepare definitions;
        only the platform owner can classify them.
      </p>
    );
  }

  return (
    <div className="space-y-3">
      {features.map(feature => (
        <form
          key={feature.id}
          action={setSubscriptionFeatureClassificationAction}
          className="grid gap-3 rounded-xl border border-line bg-surface p-4 sm:grid-cols-[minmax(0,1fr)_12rem_minmax(14rem,1.5fr)_auto] sm:items-end"
        >
          <input type="hidden" name="featureId" value={feature.id} />
          <div>
            <p className="font-medium">{feature.feature_name}</p>
            <p className="mt-1 text-xs text-muted">{feature.feature_key} · {feature.active ? 'Active definition' : 'Inactive definition'}</p>
            <p className="mt-1 text-xs text-muted">Current: {feature.commercial_classification}</p>
          </div>
          <label className="block text-xs text-muted">
            Classification
            <select
              name="classification"
              defaultValue={feature.commercial_classification}
              className="mt-1 w-full rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-foreground"
            >
              {CLASSIFICATIONS.map(option => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </select>
          </label>
          <label className="block text-xs text-muted">
            Reason for audit record
            <input
              name="reason"
              required
              minLength={12}
              maxLength={1000}
              placeholder="Explain why this classification is being set"
              className="mt-1 w-full rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-foreground"
            />
          </label>
          <button type="submit" className="btn-ghost btn-sm">Save classification</button>
        </form>
      ))}
      <p className="text-xs text-muted">
        Classification is policy preparation only. It does not set a price, quota, entitlement,
        or restriction. Enforcement remains disabled.
      </p>
    </div>
  );
}
