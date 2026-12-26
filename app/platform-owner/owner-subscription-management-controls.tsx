import {
  createSubscriptionPlanAction,
  updateSubscriptionPlanAction,
  createSubscriptionFeatureAction,
  updateSubscriptionFeatureAction,
  setSubscriptionPlanFeatureAction,
  removeSubscriptionPlanFeatureAction
} from './actions';
import { OwnerCatalogControls } from './owner-catalog-controls';
import { OwnerPriceVersionControls } from './owner-price-version-controls';

type Plan = {
  id: string; tier_code: string | null; plan_code: string; plan_name: string;
  audience: string; description: string | null; active: boolean; sort_order: number;
};
type Version = {
  id: string; plan_id: string; version_number: number; billing_interval: string;
  currency_code: string; amount_minor: number; trial_days: number;
  sales_enabled: boolean; sales_starts_at: string; sales_ends_at: string | null;
};
type Feature = {
  id: string; feature_key: string; feature_name: string; value_type: string;
  description: string | null; active: boolean; commercial_classification: string;
};
type FeatureLink = {
  id: string; plan_version_id: string; feature_id: string; feature_value: unknown;
};

export function OwnerSubscriptionManagementControls({
  plans, versions, features, featureLinks
}: {
  plans: Plan[]; versions: Version[]; features: Feature[]; featureLinks: FeatureLink[];
}) {
  const drafts = versions.filter(version => !version.sales_enabled);
  return (
    <div className="space-y-8">
      <section className="rounded-2xl border border-line bg-surface p-5">
        <h2 className="text-xl font-semibold">Create a subscription plan</h2>
        <p className="mt-1 text-sm text-muted">Only the MFA-verified Lilland platform owner can create a plan. Create separate Salon and Independent plans when their benefits or limits differ.</p>
        <form action={createSubscriptionPlanAction} className="mt-4 grid gap-3 sm:grid-cols-2">
          <label className="text-sm">Tier
            <select name="tierCode" className="input mt-1 w-full" defaultValue="bronze" required>
              <option value="free">Free</option><option value="bronze">Bronze</option><option value="silver">Silver</option><option value="gold">Gold</option>
            </select>
          </label>
          <label className="text-sm">Provider audience
            <select name="audience" className="input mt-1 w-full" defaultValue="salon" required>
              <option value="salon">Salon</option><option value="independent">Independent / Marketplace</option><option value="both">Both (same configuration)</option>
            </select>
            <p className="mt-1 text-xs text-muted">Free must be created as two separate plans: Salon Free and Independent Free. Both is available for paid tiers only.</p>
          </label>
          <label className="text-sm">Plan code
            <input name="planCode" className="input mt-1 w-full" placeholder="salon_bronze" pattern="[a-z][a-z0-9_]{1,49}" maxLength={50} required />
          </label>
          <label className="text-sm">Display name
            <input name="planName" className="input mt-1 w-full" placeholder="Salon Bronze" maxLength={120} required />
          </label>
          <label className="text-sm">Display order
            <input name="sortOrder" type="number" min="0" max="100000" defaultValue="100" className="input mt-1 w-full" required />
          </label>
          <label className="text-sm sm:col-span-2">Description
            <textarea name="description" className="input mt-1 w-full" rows={2} maxLength={1000} />
          </label>
          <label className="text-sm sm:col-span-2">Reason for creation
            <textarea name="reason" className="input mt-1 w-full" rows={2} minLength={12} maxLength={1000} required placeholder="Record why this plan is being introduced." />
          </label>
          <div className="sm:col-span-2"><button className="btn" type="submit">Create inactive plan draft</button></div>
        </form>
      </section>

      <section className="space-y-4">
        <div><h2 className="text-xl font-semibold">Plans and price versions</h2><p className="mt-1 text-sm text-muted">Plan metadata can be edited. Audience/tier identity is fixed after creation; changes to commercial terms create a new version and never rewrite existing subscriptions.</p></div>
        {plans.length === 0 ? <p className="rounded-xl border border-line p-4 text-sm text-muted">No plans exist yet. No plans are created automatically.</p> : plans.map(plan => {
          const planVersions = versions.filter(version => version.plan_id === plan.id);
          return (
            <article key={plan.id} className="rounded-2xl border border-line bg-surface p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div><p className="text-xs uppercase tracking-wide text-muted">{(plan.tier_code ?? 'legacy').toUpperCase()} · {plan.audience}</p><h3 className="mt-1 text-lg font-semibold">{plan.plan_name}</h3><p className="text-xs text-muted">{plan.plan_code} · {plan.active ? 'Active' : 'Draft / inactive'}</p></div>
                <span className="rounded-full border border-line px-3 py-1 text-xs">{planVersions.length} price versions</span>
              </div>
              <form action={updateSubscriptionPlanAction} className="mt-4 grid gap-3 border-t border-line pt-4 sm:grid-cols-2">
                <input type="hidden" name="planId" value={plan.id} />
                <label className="text-sm">Display name<input name="planName" defaultValue={plan.plan_name} className="input mt-1 w-full" maxLength={120} required /></label>
                <label className="text-sm">Display order<input name="sortOrder" type="number" min="0" max="100000" defaultValue={plan.sort_order} className="input mt-1 w-full" required /></label>
                <label className="text-sm sm:col-span-2">Description<textarea name="description" defaultValue={plan.description ?? ''} className="input mt-1 w-full" rows={2} maxLength={1000} /></label>
                <label className="text-sm sm:col-span-2">Reason for change<input name="reason" className="input mt-1 w-full" minLength={12} maxLength={1000} required /></label>
                <div className="sm:col-span-2"><button className="btn-ghost btn-sm" type="submit">Save plan details</button></div>
              </form>
              <OwnerCatalogControls planId={plan.id} active={plan.active} versions={planVersions.map(version => ({id:version.id,sales_enabled:version.sales_enabled,version_number:version.version_number,billing_interval:version.billing_interval,sales_starts_at:version.sales_starts_at,sales_ends_at:version.sales_ends_at}))} />
              <OwnerPriceVersionControls planId={plan.id} planName={plan.plan_name} defaultTrialDays={plan.tier_code === 'free' ? 0 : 7} />
              {planVersions.length > 0 && <ul className="mt-4 space-y-2">{planVersions.map(version => {
                const links = featureLinks.filter(link => link.plan_version_id === version.id);
                return <li key={version.id} className="rounded-xl border border-line p-3 text-sm">
                  <div className="flex flex-wrap justify-between gap-2"><strong>v{version.version_number} · {version.billing_interval}</strong><span>{version.currency_code} {(version.amount_minor/100).toLocaleString('en-KE')} · {version.trial_days} trial days · {version.sales_enabled ? 'Published' : 'Draft'}</span></div>
                  {links.length > 0 && <ul className="mt-2 space-y-2 text-xs text-muted">{links.map(link => <li key={link.id} className="flex flex-wrap items-start justify-between gap-2 border-t border-line pt-2"><span>{features.find(feature=>feature.id===link.feature_id)?.feature_name ?? 'Feature'} = {JSON.stringify(link.feature_value)}</span>{!version.sales_enabled && <form action={removeSubscriptionPlanFeatureAction} className="flex flex-wrap items-end gap-2"><input type="hidden" name="versionId" value={version.id} /><input type="hidden" name="featureId" value={link.feature_id} /><label className="text-[11px] text-muted">Removal reason<input name="reason" required minLength={12} maxLength={1000} className="input mt-1 w-64" placeholder="Why remove this entitlement?" /></label><button type="submit" className="btn-ghost btn-sm text-danger">Remove</button></form>}</li>)}</ul>}
                </li>;
              })}</ul>}
            </article>
          );
        })}
      </section>

      <section className="rounded-2xl border border-line bg-surface p-5">
        <h2 className="text-xl font-semibold">Create a feature definition</h2>
        <p className="mt-1 text-sm text-muted">New features start inactive and unclassified. Classify and activate them separately before publishing a price version that includes them.</p>
        <form action={createSubscriptionFeatureAction} className="mt-4 grid gap-3 sm:grid-cols-2">
          <label className="text-sm">Feature key<input name="featureKey" className="input mt-1 w-full" placeholder="booking.confirmed.max_per_period" pattern="[a-z][a-z0-9_.]{1,99}" maxLength={100} required /></label>
          <label className="text-sm">Feature name<input name="featureName" className="input mt-1 w-full" maxLength={120} required /></label>
          <label className="text-sm">Value type<select name="valueType" className="input mt-1 w-full"><option value="boolean">Boolean</option><option value="integer">Integer</option><option value="number">Number</option><option value="text">Text</option></select></label>
          <label className="text-sm sm:col-span-2">Description<textarea name="description" className="input mt-1 w-full" rows={2} maxLength={1000} /></label>
          <label className="text-sm sm:col-span-2">Reason for creation<input name="reason" className="input mt-1 w-full" minLength={12} maxLength={1000} required /></label>
          <div className="sm:col-span-2"><button className="btn" type="submit">Create inactive feature</button></div>
        </form>
      </section>

      <section className="rounded-2xl border border-line bg-surface p-5">
        <h2 className="text-xl font-semibold">Edit feature labels and descriptions</h2>
        {features.length === 0 ? <p className="mt-2 text-sm text-muted">No feature definitions exist yet.</p> : <div className="mt-4 space-y-3">{features.map(feature => <form key={feature.id} action={updateSubscriptionFeatureAction} className="grid gap-3 border-t border-line pt-3 sm:grid-cols-2">
          <input type="hidden" name="featureId" value={feature.id} />
          <div><p className="font-medium">{feature.feature_key}</p><p className="text-xs text-muted">{feature.value_type} · {feature.commercial_classification} · {feature.active ? 'Active' : 'Inactive'}</p></div>
          <label className="text-sm">Feature name<input name="featureName" defaultValue={feature.feature_name} maxLength={120} className="input mt-1 w-full" required /></label>
          <label className="text-sm sm:col-span-2">Description<textarea name="description" defaultValue={feature.description ?? ''} className="input mt-1 w-full" rows={2} maxLength={1000} /></label>
          <label className="text-sm sm:col-span-2">Reason for change<input name="reason" className="input mt-1 w-full" minLength={12} maxLength={1000} required /></label>
          <div className="sm:col-span-2"><button className="btn-ghost btn-sm" type="submit">Save feature details</button></div>
        </form>)}</div>}
      </section>

      <section className="rounded-2xl border border-line bg-surface p-5">
        <h2 className="text-xl font-semibold">Assign feature values to a draft version</h2>
        <p className="mt-1 text-sm text-muted">Values are stored against an unpublished price version. The database validates the value type and prevents edits after the version is in use by a subscription.</p>
        {drafts.length === 0 || features.length === 0 ? <p className="mt-3 text-sm text-muted">Create a plan, unpublished price version and feature definition first.</p> : <form action={setSubscriptionPlanFeatureAction} className="mt-4 grid gap-3 sm:grid-cols-2">
          <label className="text-sm">Unpublished price version<select name="versionId" className="input mt-1 w-full">{drafts.map(version=><option key={version.id} value={version.id}>{plans.find(plan=>plan.id===version.plan_id)?.plan_name ?? 'Plan'} · {version.billing_interval} · v{version.version_number}</option>)}</select></label>
          <label className="text-sm">Feature<select name="featureId" className="input mt-1 w-full">{features.map(feature=><option key={feature.id} value={feature.id}>{feature.feature_name} · {feature.value_type} · {feature.active ? 'active':'inactive'}</option>)}</select></label>
          <label className="text-sm sm:col-span-2">Feature value (JSON scalar)<input name="featureValueJson" className="input mt-1 w-full" placeholder='10, true, 1.5, or "text"' required /></label>
          <label className="text-sm sm:col-span-2">Reason for entitlement change<input name="reason" className="input mt-1 w-full" minLength={12} maxLength={1000} required /></label>
          <div className="sm:col-span-2"><button className="btn" type="submit">Save entitlement to draft</button></div>
        </form>}
      </section>
    </div>
  );
}
