import type { Metadata } from 'next';
import Link from 'next/link';
import { requirePlatformOwner } from '@/lib/platform-owner';
import { admin } from '@/lib/supabase/admin';
import { OwnerSubscriptionManagementControls } from '../owner-subscription-management-controls';
import { OwnerFeaturePolicyControls } from '../owner-feature-policy-controls';

export const metadata: Metadata = { title: 'Subscription management · Lilland platform owner' };
export const dynamic = 'force-dynamic';

export default async function OwnerSubscriptionManagementPage() {
  await requirePlatformOwner();
  const db = admin();
  const [
    plansResult,
    versionsResult,
    featuresResult,
    featureLinksResult,
    eventsResult
  ] = await Promise.all([
    db.from('subscription_plans')
      .select('id,tier_code,plan_code,plan_name,audience,description,active,sort_order')
      .order('sort_order').order('plan_name'),
    db.from('subscription_plan_versions')
      .select('id,plan_id,version_number,billing_interval,currency_code,amount_minor,trial_days,sales_enabled,sales_starts_at,sales_ends_at')
      .order('created_at', { ascending: false }),
    db.from('subscription_features')
      .select('id,feature_key,feature_name,value_type,description,active,commercial_classification')
      .order('feature_name'),
    db.from('subscription_plan_version_features')
      .select('id,plan_version_id,feature_id,feature_value'),
    db.from('subscription_catalog_events')
      .select('id,entity_type,entity_id,event_type,actor_user_id,event_data,created_at')
      .order('created_at', { ascending: false }).limit(100)
  ]);

  const errors = [
    plansResult.error, versionsResult.error, featuresResult.error, featureLinksResult.error, eventsResult.error
  ].filter(Boolean);

  const features = featuresResult.data ?? [];

  return (
    <main className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <header className="mb-8 flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted">Lilland · Restricted control plane</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight">Subscription management</h1>
          <p className="mt-2 max-w-3xl text-sm text-muted">
            Configure Free, Bronze, Silver and Gold for Salon and Independent providers. Every change is restricted to the MFA-verified Lilland platform owner and recorded in the catalogue audit stream.
          </p>
        </div>
        <div className="flex gap-2">
          <Link className="btn-ghost" href="/platform-owner">Control centre</Link>
          <span className="rounded-full border border-line px-3 py-1.5 text-xs font-medium">MFA required</span>
        </div>
      </header>

      {errors.length > 0 && <p role="alert" className="mb-5 rounded-xl border border-danger/30 bg-danger/5 p-3 text-sm text-danger">Some subscription catalogue data could not be loaded. No changes should be published until the read errors are resolved.</p>}

      <section className="mb-8 rounded-2xl border border-line bg-surface p-5">
        <h2 className="text-lg font-semibold">Owner authority</h2>
        <p className="mt-2 text-sm text-muted">Catalogue editors and provider administrators cannot create or change subscription plans, prices, trials, features, quotas or entitlements. New plans and features start inactive/draft. Publishing remains a separate owner action after validation.</p>
      </section>

      <OwnerSubscriptionManagementControls
        plans={plansResult.data ?? []}
        versions={versionsResult.data ?? []}
        features={features}
        featureLinks={featureLinksResult.data ?? []}
      />

      <section className="mt-10 space-y-3">
        <div>
          <h2 className="text-xl font-semibold">Feature classification and activation</h2>
          <p className="mt-1 text-sm text-muted">Classify each feature and activate it only after its implementation and enforcement behavior have been reviewed.</p>
        </div>
        <OwnerFeaturePolicyControls features={features.map(feature => ({
          ...feature,
          commercial_classification:
            feature.commercial_classification === 'baseline' ||
            feature.commercial_classification === 'paid' ||
            feature.commercial_classification === 'metered'
              ? feature.commercial_classification
              : 'unclassified'
        }))} />
      </section>

      <section className="mt-10 rounded-2xl border border-line bg-surface p-5">
        <h2 className="text-xl font-semibold">Subscription catalogue audit history</h2>
        <p className="mt-1 text-sm text-muted">Owner configuration changes are recorded with actor, event details, reason and timestamp.</p>
        {(eventsResult.data ?? []).length === 0 ? (
          <p className="mt-3 text-sm text-muted">No subscription catalogue events have been recorded.</p>
        ) : (
          <ol className="mt-4 divide-y divide-line">
            {(eventsResult.data ?? []).map(event => (
              <li key={event.id} className="py-3">
                <div className="flex flex-wrap justify-between gap-2">
                  <strong className="text-sm">{event.entity_type} · {event.event_type}</strong>
                  <time className="text-xs text-muted">{new Intl.DateTimeFormat('en-KE', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Nairobi' }).format(new Date(event.created_at))}</time>
                </div>
                <p className="mt-1 break-all text-xs text-muted">Entity: {event.entity_id} · Actor: {event.actor_user_id ?? 'system'}</p>
                {event.event_data?.reason && <p className="mt-1 text-sm text-muted">Reason: {String(event.event_data.reason)}</p>}
                <details className="mt-2">
                  <summary className="cursor-pointer text-xs text-muted">View before/after and event details</summary>
                  <pre className="mt-2 max-h-64 overflow-auto rounded-lg bg-canvas p-3 text-xs whitespace-pre-wrap">{JSON.stringify(event.event_data, null, 2)}</pre>
                </details>
              </li>
            ))}
          </ol>
        )}
      </section>

    </main>
  );
}
