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

  const plans = plansResult.data ?? [];
  const versions = versionsResult.data ?? [];
  const features = featuresResult.data ?? [];
  const featureLinks = featureLinksResult.data ?? [];
  const events = eventsResult.data ?? [];
  const activePlanCount = plans.filter(plan => plan.active).length;
  const salesEnabledVersionCount = versions.filter(version => version.sales_enabled).length;
  const unclassifiedFeatureCount = features.filter(feature => !feature.commercial_classification || feature.commercial_classification === 'unclassified').length;

  return (
    <main className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <header className="mb-7 overflow-hidden rounded-3xl border border-[#294441] bg-[#172B2A] p-5 text-white shadow-sm sm:p-7">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#D8C49B]">Lilland · Restricted commercial control plane</p>
          <span className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1.5 text-[11px] font-medium text-white/90"><span className="h-1.5 w-1.5 rounded-full bg-[#D8C49B]" /> AAL2 owner session</span>
        </div>
        <div className="mt-4 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Subscription management</h1>
            <p className="mt-3 max-w-3xl text-sm leading-6 text-white/70">Manage provider plan definitions, immutable price versions and feature entitlements. Every privileged change remains owner-authorized and recorded in the catalogue audit stream.</p>
          </div>
          <Link className="inline-flex min-h-10 items-center rounded-xl border border-white/20 px-4 text-sm font-medium text-white transition hover:bg-white/10" href="/platform-owner">Back to control centre</Link>
        </div>
      </header>

      {errors.length > 0 && <p role="alert" className="mb-5 rounded-xl border border-danger/30 bg-danger/5 p-3 text-sm text-danger">Some subscription catalogue data could not be loaded. No changes should be published until the read errors are resolved.</p>}

      <section className="mb-6 rounded-2xl border border-line bg-card p-4 sm:p-5">
        <h2 className="text-lg font-semibold">Owner authority</h2>
        <p className="mt-2 text-sm text-muted">Catalogue editors and provider administrators cannot create or change subscription plans, prices, trials, features, quotas or entitlements. New plans and features start inactive/draft. Publishing remains a separate owner action after validation.</p>
      </section>

      <section aria-label="Subscription catalogue snapshot" className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
        <article className="rounded-2xl border border-line border-t-2 border-t-[#D8C49B] bg-card p-4"><p className="text-xs text-muted">Plans loaded</p><p className="mt-2 text-2xl font-semibold tabular-nums">{plans.length}</p></article>
        <article className="rounded-2xl border border-line border-t-2 border-t-[#D8C49B] bg-card p-4"><p className="text-xs text-muted">Active plans</p><p className="mt-2 text-2xl font-semibold tabular-nums">{activePlanCount}</p></article>
        <article className="rounded-2xl border border-line border-t-2 border-t-[#D8C49B] bg-card p-4"><p className="text-xs text-muted">Price versions loaded</p><p className="mt-2 text-2xl font-semibold tabular-nums">{versions.length}</p></article>
        <article className="rounded-2xl border border-line border-t-2 border-t-[#D8C49B] bg-card p-4"><p className="text-xs text-muted">Sales-enabled versions</p><p className="mt-2 text-2xl font-semibold tabular-nums">{salesEnabledVersionCount}</p></article>
        <article className="rounded-2xl border border-line border-t-2 border-t-[#D8C49B] bg-card p-4"><p className="text-xs text-muted">Unclassified features</p><p className="mt-2 text-2xl font-semibold tabular-nums">{unclassifiedFeatureCount}</p></article>
      </section>
      <nav aria-label="Subscription management sections" className="sticky top-16 z-20 -mx-4 mb-6 flex gap-2 overflow-x-auto border-y border-line bg-bg/95 px-4 py-2 shadow-sm backdrop-blur sm:-mx-6 sm:px-6">
        <a className="inline-flex min-h-11 shrink-0 items-center rounded-full bg-card px-4 text-sm font-medium ring-1 ring-line" href="#subscription-plans">Plans and prices</a>
        <a className="inline-flex min-h-10 shrink-0 items-center rounded-full px-4 text-sm text-muted hover:bg-champagne" href="#subscription-feature-definitions">Feature definitions</a>
        <a className="inline-flex min-h-10 shrink-0 items-center rounded-full px-4 text-sm text-muted hover:bg-champagne" href="#subscription-entitlement-drafts">Draft entitlements</a>
        <a className="inline-flex min-h-10 shrink-0 items-center rounded-full px-4 text-sm text-muted hover:bg-champagne" href="#feature-policy">Feature policy</a>
        <a className="inline-flex min-h-10 shrink-0 items-center rounded-full px-4 text-sm text-muted hover:bg-champagne" href="#catalogue-audit">Audit history</a>
      </nav>
      <OwnerSubscriptionManagementControls plans={plans} versions={versions} features={features} featureLinks={featureLinks} />

      <section id="feature-policy" className="mt-10 space-y-3 scroll-mt-36">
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

      <section id="catalogue-audit" className="mt-10 rounded-2xl border border-line bg-card p-5 scroll-mt-36">
        <h2 className="text-xl font-semibold">Subscription catalogue audit history</h2>
        <p className="mt-1 text-sm text-muted">Owner configuration changes are recorded with actor, event details, reason and timestamp.</p>
        {events.length === 0 ? (
          <p className="mt-3 text-sm text-muted">No subscription catalogue events have been recorded.</p>
        ) : (
          <ol className="mt-4 divide-y divide-line">
            {events.map(event => (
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
