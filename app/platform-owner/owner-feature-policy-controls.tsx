'use client';

import {
  setSubscriptionFeatureActiveAction,
  setSubscriptionFeatureClassificationAction
} from './actions';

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
        No feature definitions exist yet. Catalogue editors may prepare inactive definitions;
        only the platform owner can classify or activate them.
      </p>
    );
  }

  return (
    <div className="space-y-3">
      {features.map(feature => (
        <article key={feature.id} className="space-y-3 rounded-2xl border border-line border-l-4 border-l-[#D8C49B] bg-card p-4 shadow-sm sm:p-5">
          <div>
            <p className="font-medium">{feature.feature_name}</p>
            <p className="mt-1 text-xs text-muted">
              {feature.feature_key} · {feature.active ? 'Active definition' : 'Inactive definition'}
            </p>
            <p className="mt-1 text-xs text-muted">Current classification: {feature.commercial_classification}</p>
          </div>
          <form
            action={setSubscriptionFeatureClassificationAction}
            className="grid gap-3 sm:grid-cols-[12rem_minmax(14rem,1fr)_auto] sm:items-end"
          >
            <input type="hidden" name="featureId" value={feature.id} />
            <label className="block text-xs text-muted">
              Commercial classification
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
              Classification reason
              <input
                name="reason"
                required
                minLength={12}
                maxLength={1000}
                placeholder="Explain the classification decision"
                className="mt-1 w-full rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-foreground"
              />
            </label>
            <button type="submit" className="btn-ghost btn-sm min-h-11">Save classification</button>
          </form>
          <form
            action={setSubscriptionFeatureActiveAction}
            onSubmit={event => {
              if (!window.confirm(feature.active
                ? 'Deactivate this feature? It cannot be changed while used by a sales-enabled plan version.'
                : 'Activate this feature for use in a published plan version?')) event.preventDefault();
            }}
            className="grid gap-3 border-t border-line pt-3 sm:grid-cols-[minmax(14rem,1fr)_auto] sm:items-end"
          >
            <input type="hidden" name="featureId" value={feature.id} />
            <input type="hidden" name="active" value={String(!feature.active)} />
            <label className="block text-xs text-muted">
              Activation reason
              <input
                name="reason"
                required
                minLength={12}
                maxLength={1000}
                placeholder="Explain why this feature is being activated or deactivated"
                className="mt-1 w-full rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-foreground"
              />
            </label>
            <button type="submit" className={feature.active ? 'btn-ghost btn-sm min-h-11 text-danger' : 'btn-ghost btn-sm min-h-11'}>
              {feature.active ? 'Deactivate feature' : 'Activate feature'}
            </button>
          </form>
        </article>
      ))}
      <p className="text-xs text-muted">
        Feature classification is policy preparation only. Activation controls catalogue availability;
        it does not set a price, quota or entitlement. Entitlement enforcement remains disabled until separately configured and tested.
      </p>
    </div>
  );
}
