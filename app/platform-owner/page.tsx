import type { Metadata } from 'next';
import { requirePlatformOwner } from '@/lib/platform-owner';
import { admin } from '@/lib/supabase/admin';
import { OwnerCatalogControls } from './owner-catalog-controls';
import { OwnerPriceVersionControls } from './owner-price-version-controls';
import { OwnerFeaturePolicyControls } from './owner-feature-policy-controls';
import { assessSubscriptionEnforcementReadiness } from '@/lib/subscriptions/enforcement-readiness';
import { OwnerRolloutDraftPanel } from './owner-rollout-draft-panel';

export const metadata: Metadata = { title: 'Platform owner control centre' };
export const dynamic = 'force-dynamic';

function number(value: number | null | undefined) {
  return new Intl.NumberFormat('en-KE').format(value ?? 0);
}

function date(value: string | null) {
  if (!value) return '—';
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime())
    ? '—'
    : new Intl.DateTimeFormat('en-KE', {
        dateStyle: 'medium',
        timeZone: 'Africa/Nairobi'
      }).format(parsed);
}

function Metric({ label, value, detail }: { label: string; value: number; detail: string }) {
  return (
    <article className="rounded-2xl border border-line bg-surface p-5">
      <p className="text-sm text-muted">{label}</p>
      <p className="mt-2 text-3xl font-semibold tabular-nums">{number(value)}</p>
      <p className="mt-1 text-xs text-muted">{detail}</p>
    </article>
  );
}

export default async function PlatformOwnerPage() {
  await requirePlatformOwner();

  // Owner-only reads are protected by the MFA gate. Mutations live in separately
  // authorized server actions and database RPCs.
  const db = admin();
  const now = new Date().toISOString();
  const [
    salons,
    independentProviders,
    activeProviders,
    activePlans,
    publishedVersions,
    featureCount,
    subscriptions,
    activeSubscriptions,
    invoices,
    payments,
    plansResult,
    versionsResult,
    eventsResult,
    featureDefinitionsResult,
    unclassifiedFeatures,
    entitlementSnapshots,
    rolloutDraftResult,
    activeProviderOptions
  ] = await Promise.all([
    db.from('provider_accounts').select('id', { count: 'exact', head: true }).eq('provider_type', 'salon'),
    db.from('provider_accounts').select('id', { count: 'exact', head: true }).eq('provider_type', 'independent'),
    db.from('provider_accounts').select('id', { count: 'exact', head: true }).eq('status', 'active'),
    db.from('subscription_plans').select('id', { count: 'exact', head: true }).eq('active', true),
    db.from('subscription_plan_versions').select('id', { count: 'exact', head: true })
      .eq('sales_enabled', true).lte('sales_starts_at', now)
      .or(`sales_ends_at.is.null,sales_ends_at.gt.${now}`),
    db.from('subscription_features').select('id', { count: 'exact', head: true }).eq('active', true),
    db.from('provider_subscriptions').select('id', { count: 'exact', head: true }),
    db.from('provider_subscriptions').select('id', { count: 'exact', head: true })
      .in('status', ['trialing', 'active', 'past_due', 'grace_period']),
    db.from('subscription_invoices').select('id', { count: 'exact', head: true }),
    db.from('subscription_payments').select('id', { count: 'exact', head: true }),
    db.from('subscription_plans')
      .select('id,plan_code,plan_name,audience,active,sort_order')
      .order('sort_order').order('plan_name').limit(100),
    db.from('subscription_plan_versions')
      .select('id,plan_id,version_number,billing_interval,currency_code,amount_minor,trial_days,sales_enabled,sales_starts_at,sales_ends_at')
      .order('created_at', { ascending: false }).limit(200),
    db.from('subscription_catalog_events')
      .select('id,entity_type,event_type,created_at')
      .order('created_at', { ascending: false }).limit(8),
    db.from('subscription_features')
      .select('id,feature_key,feature_name,commercial_classification,active')
      .order('feature_name').limit(200),
    db.from('subscription_features').select('id', { count: 'exact', head: true })
      .eq('active', true).eq('commercial_classification', 'unclassified'),
    db.from('provider_subscription_entitlements').select('id', { count: 'exact', head: true }),
    db.rpc('platform_owner_get_subscription_rollout_draft'),
    db.from('provider_accounts').select('id,provider_type,account_name,status').eq('status', 'active').order('account_name').limit(100)
  ]);

  const queryErrors = [
    salons.error, independentProviders.error, activeProviders.error, activePlans.error,
    publishedVersions.error, featureCount.error, subscriptions.error, activeSubscriptions.error,
    invoices.error, payments.error, plansResult.error, versionsResult.error,
    eventsResult.error, featureDefinitionsResult.error, unclassifiedFeatures.error,
    entitlementSnapshots.error, rolloutDraftResult.error,
    activeProviderOptions.error
  ].filter(Boolean);

  const versionsByPlan = new Map<string, typeof versionsResult.data>();
  for (const version of versionsResult.data ?? []) {
    const rows = versionsByPlan.get(version.plan_id) ?? [];
    rows.push(version);
    versionsByPlan.set(version.plan_id, rows);
  }

  const plans = plansResult.data ?? [];
  const versions = versionsResult.data ?? [];
  const events = eventsResult.data ?? [];
  const featureDefinitions = featureDefinitionsResult.data ?? [];
  const rolloutSnapshot = rolloutDraftResult.data as {
    draft: { proposed_stage: 'compatibility' | 'pilot' | 'monitoring'; pilot_percentage: number; monitoring_window_minutes: number; updated_at: string; updated_by: string | null; reason: string } | null;
    cohort_count: number;
    recent_events: Array<{ event_type: string; created_at: string; reason: string; new_draft: Record<string, unknown> }>;
    active_enforcement_mode: 'compatibility';
    activation_available: false;
    cohort_provider_account_ids: string[];
  } | null;
  const readiness = assessSubscriptionEnforcementReadiness({
    activeFeatureCount: featureCount.count ?? 0,
    unclassifiedFeatureCount: unclassifiedFeatures.count ?? 0,
    activePlanCount: activePlans.count ?? 0,
    publishedPriceVersionCount: publishedVersions.count ?? 0,
    providerSubscriptionCount: subscriptions.count ?? 0,
    entitlementSnapshotCount: entitlementSnapshots.count ?? 0,
    authenticatedOwnerAcceptance: false,
    nonOwnerDenialAcceptance: false,
    businessBoundaryCoverage: false,
    regressionAcceptance: false
  });

  return (
    <main className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <header className="mb-8 flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted">Lilland · Restricted control plane</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight">Platform owner control centre</h1>
          <p className="mt-2 max-w-3xl text-sm text-muted">
            System-wide oversight of provider accounts, subscription catalogue and billing records.
            Commercial publication controls are restricted to this MFA-verified platform-owner session.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2"><a className="btn" href="/platform-owner/subscriptions">Manage subscriptions</a><a className="btn-ghost" href="/platform-owner/accounts">Global account access</a><a className="btn-ghost" href="/platform-owner/capabilities">Platform capabilities</a><a className="btn-ghost" href="/platform-owner/security-audit">Security audit</a><span className="rounded-full border border-line px-3 py-1.5 text-xs font-medium">MFA session verified</span></div>
      </header>

      <section aria-labelledby="overview-heading">
        <h2 id="overview-heading" className="mb-3 text-lg font-semibold">Platform overview</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Metric label="Salon provider accounts" value={salons.count ?? 0} detail="All recorded salon accounts" />
          <Metric label="Independent providers" value={independentProviders.count ?? 0} detail="All recorded independent accounts" />
          <Metric label="Active provider accounts" value={activeProviders.count ?? 0} detail="Across both provider types" />
          <Metric label="Active subscription plans" value={activePlans.count ?? 0} detail="Catalogue plans marked active" />
          <Metric label="Sales-enabled price versions" value={publishedVersions.count ?? 0} detail="Within their configured sales windows" />
          <Metric label="Active feature definitions" value={featureCount.count ?? 0} detail="Available in the feature catalogue" />
          <Metric label="Provider subscriptions" value={subscriptions.count ?? 0} detail="All recorded lifecycle states" />
          <Metric label="Current subscriptions" value={activeSubscriptions.count ?? 0} detail="Trial, active, past-due or grace period" />
          <Metric label="Subscription invoices" value={invoices.count ?? 0} detail="Recorded invoice history" />
          <Metric label="Subscription payments" value={payments.count ?? 0} detail="Recorded payment history; no payment initiated here" />
        </div>
      </section>

      {queryErrors.length > 0 && (
        <p role="alert" className="mt-5 rounded-xl border border-danger/30 bg-danger/5 p-3 text-sm text-danger">
          Some platform metrics could not be loaded. Values shown for affected queries may be incomplete.
        </p>
      )}

      <section className="mt-10" aria-labelledby="catalogue-heading">
        <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 id="catalogue-heading" className="text-lg font-semibold">Commercial catalogue overview</h2>
            <p className="mt-1 text-sm text-muted">Review catalogue status. Use the dedicated owner subscription console to create and configure plans, features, entitlements, prices and trials.</p>
          </div>
          <span className="text-xs text-muted">{number(plans.length)} plans · {number(versions.length)} versions loaded</span>
        </div>
        {plans.length === 0 ? (
          <div className="rounded-2xl border border-line bg-surface p-5 text-sm text-muted">
            No subscription plans have been configured. No prices or plan terms have been invented.
          </div>
        ) : (
          <div className="overflow-hidden rounded-2xl border border-line bg-surface">
            <div className="divide-y divide-line">
              {plans.map(plan => {
                const planVersions = versionsByPlan.get(plan.id) ?? [];
                const published = planVersions.filter(version =>
                  version.sales_enabled &&
                  new Date(version.sales_starts_at).getTime() <= Date.now() &&
                  (!version.sales_ends_at || new Date(version.sales_ends_at).getTime() > Date.now())
                );
                return (
                  <article key={plan.id} className="p-4 sm:p-5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <h3 className="font-semibold">{plan.plan_name}</h3>
                        <p className="mt-1 text-xs text-muted">{plan.plan_code} · Audience: {plan.audience}</p>
                      </div>
                      <span className="rounded-full border border-line px-2.5 py-1 text-xs">{plan.active ? 'Active catalogue entry' : 'Inactive'}</span>
                    </div>
                    <p className="mt-2 text-sm text-muted">
                      {planVersions.length} price version{planVersions.length === 1 ? '' : 's'} · {published.length} currently sales-enabled
                    </p>
                    {planVersions.length > 0 && (
                      <ul className="mt-3 grid gap-2 sm:grid-cols-2">
                        {planVersions.slice(0, 4).map(version => (
                          <li key={version.id} className="rounded-xl bg-canvas p-3 text-xs">
                            <p className="font-medium">Version {version.version_number} · {version.billing_interval}</p>
                            <p className="mt-1 text-muted">{version.currency_code} {(version.amount_minor / 100).toLocaleString('en-KE')} · Trial: {version.trial_days} days</p>
                            <p className="mt-1 text-muted">
                              {version.sales_enabled ? 'Sales enabled' : 'Not sales-enabled'} · Starts {date(version.sales_starts_at)} · Ends {date(version.sales_ends_at)}
                            </p>
                          </li>
                        ))}
                      </ul>
                    )}
                    <OwnerCatalogControls
                      planId={plan.id}
                      active={plan.active}
                      versions={planVersions.map(version => ({
                        id: version.id,
                        sales_enabled: version.sales_enabled,
                        version_number: version.version_number,
                        billing_interval: version.billing_interval,
                        sales_starts_at: version.sales_starts_at,
                        sales_ends_at: version.sales_ends_at
                      }))}
                    />
                    <OwnerPriceVersionControls planId={plan.id} planName={plan.plan_name} />
                  </article>
                );
              })}
            </div>
          </div>
        )}
      </section>

      <section className="mt-10" aria-labelledby="feature-policy-heading">
        <div className="mb-3">
          <h2 id="feature-policy-heading" className="text-lg font-semibold">Feature policy classifications</h2>
          <p className="mt-1 text-sm text-muted">
            Prepare the commercial classification for each feature. Every change requires an audit reason
            and an MFA-verified platform-owner session.
          </p>
        </div>
        <OwnerFeaturePolicyControls
          features={featureDefinitions.map(feature => ({
            ...feature,
            commercial_classification:
              feature.commercial_classification === 'baseline' ||
              feature.commercial_classification === 'paid' ||
              feature.commercial_classification === 'metered'
                ? feature.commercial_classification
                : 'unclassified'
          }))}
        />
      </section>

      <OwnerRolloutDraftPanel
        snapshot={rolloutSnapshot}
        providers={(activeProviderOptions.data ?? []).map(provider => ({
          id: provider.id,
          provider_type: provider.provider_type,
          account_name: provider.account_name
        }))}
        selectedProviderIds={rolloutSnapshot?.cohort_provider_account_ids ?? []}
      />

      <section className="mt-10" aria-labelledby="readiness-heading">
        <div className="rounded-2xl border border-line bg-surface p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 id="readiness-heading" className="text-lg font-semibold">Enforcement readiness</h2>
              <p className="mt-1 text-sm text-muted">Assessment only — this panel cannot enable enforcement.</p>
            </div>
            <span className="rounded-full border border-danger/30 bg-danger/5 px-3 py-1.5 text-xs font-semibold text-danger">
              BLOCKED · {readiness.blockers.length} prerequisites
            </span>
          </div>
          <ul className="mt-4 grid gap-2 sm:grid-cols-2">
            {readiness.blockers.map(blocker => (
              <li key={blocker} className="flex gap-2 text-sm text-muted">
                <span aria-hidden="true">•</span>
                <span>{blocker}</span>
              </li>
            ))}
          </ul>
          <p className="mt-4 border-t border-line pt-3 text-xs text-muted">
            Passing these checks in future will not activate restrictions. A separate owner-approved rollout,
            staged cohort plan, monitoring period and rollback procedure must be implemented and accepted.
          </p>
        </div>
      </section>

      <section className="mt-10 grid gap-4 lg:grid-cols-2">
        <article className="rounded-2xl border border-line bg-surface p-5">
          <h2 className="text-lg font-semibold">Enforcement posture</h2>
          <p className="mt-2 text-sm font-medium">Compatibility safeguards retained</p>
          <p className="mt-2 text-sm text-muted">
            This release has no enforcement switch. Existing provider workflows are not restricted by subscription state,
            and no paid-only feature gates have been activated.
          </p>
          <p className="mt-3 text-xs text-muted">Global enforcement, feature rollout, provider overrides and commission policy remain unavailable pending their dedicated audited implementation.</p>
        </article>
        <article className="rounded-2xl border border-line bg-surface p-5">
          <h2 className="text-lg font-semibold">Recent catalogue activity</h2>
          {events.length === 0 ? (
            <p className="mt-2 text-sm text-muted">No catalogue events recorded.</p>
          ) : (
            <ul className="mt-3 divide-y divide-line">
              {events.map(event => (
                <li key={event.id} className="flex flex-wrap justify-between gap-2 py-2 text-sm">
                  <span>{event.entity_type} · {event.event_type}</span>
                  <time className="text-xs text-muted">{date(event.created_at)}</time>
                </li>
              ))}
            </ul>
          )}
        </article>
      </section>

      <footer className="mt-10 border-t border-line pt-4 text-xs text-muted">
        Owner-only catalogue controls are available behind MFA and database authorization. Provider subscription charges, refunds, enforcement, commission changes and M-Pesa remain unavailable.
      </footer>
    </main>
  );
}
