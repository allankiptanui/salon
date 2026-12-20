'use client';

import { useState } from 'react';
import { setSubscriptionPlanActiveAction, setSubscriptionPlanVersionSalesAction } from './actions';

type Version = { id: string; sales_enabled: boolean; version_number: number; billing_interval: string };

export function OwnerCatalogControls({
  planId,
  active,
  versions
}: {
  planId: string;
  active: boolean;
  versions: Version[];
}) {
  const [confirming, setConfirming] = useState<string | null>(null);

  return (
    <div className="mt-4 space-y-3 rounded-xl border border-line bg-canvas p-3">
      <p className="text-xs font-medium text-muted">Owner-only commercial controls · MFA session required</p>
      <form
        action={setSubscriptionPlanActiveAction}
        onSubmit={event => {
          if (!window.confirm(active ? 'Deactivate this plan? Existing subscriptions will not be changed.' : 'Activate this plan? It will still need a published price version to be offered for sale.')) event.preventDefault();
        }}
      >
        <input type="hidden" name="planId" value={planId} />
        <input type="hidden" name="active" value={String(!active)} />
        <button type="submit" className="btn-ghost btn-sm">
          {active ? 'Deactivate plan' : 'Activate plan'}
        </button>
      </form>
      {versions.map(version => (
        <form
          key={version.id}
          action={setSubscriptionPlanVersionSalesAction}
          onSubmit={event => {
            if (!window.confirm(version.sales_enabled ? 'Withdraw this price version from sale? Existing subscriptions will remain unchanged.' : 'Publish this price version for sale? Confirm that its price and terms have been approved.')) event.preventDefault();
          }}
          className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3"
        >
          <span className="text-xs text-muted">v{version.version_number} · {version.billing_interval} · {version.sales_enabled ? 'Published' : 'Unpublished'}</span>
          <input type="hidden" name="versionId" value={version.id} />
          <input type="hidden" name="salesEnabled" value={String(!version.sales_enabled)} />
          <button type="submit" className="btn-ghost btn-sm">
            {version.sales_enabled ? 'Withdraw from sale' : 'Publish price'}
          </button>
        </form>
      ))}
      {confirming && <span className="sr-only">{confirming}</span>}
    </div>
  );
}
