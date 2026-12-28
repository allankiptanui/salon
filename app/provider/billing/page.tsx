import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import Link from 'next/link';
import { randomUUID } from 'node:crypto';
import { startProviderSubscriptionTrialAction } from './actions';
import { createClient } from '@/lib/supabase/server';

export const metadata: Metadata = { title: 'Provider billing' };
export const dynamic = 'force-dynamic';

const CURRENT_STATUSES = ['pending', 'trialing', 'active', 'past_due', 'grace_period', 'incomplete'];

function money(minor: number, currency: string) {
  try {
    return new Intl.NumberFormat('en-KE', { style: 'currency', currency, maximumFractionDigits: 2 }).format(minor / 100);
  } catch {
    return `${currency} ${(minor / 100).toFixed(2)}`;
  }
}

function date(value: string | null) {
  if (!value) return '—';
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime())
    ? '—'
    : new Intl.DateTimeFormat('en-KE', { dateStyle: 'medium', timeZone: 'Africa/Nairobi' }).format(parsed);
}

function label(value: string) {
  return value.replaceAll('_', ' ').replace(/\b\w/g, character => character.toUpperCase());
}

export default async function ProviderBillingPage() {
  const db = await createClient();
  const { data: { user } } = await db.auth.getUser();
  if (!user) redirect('/login?next=/provider/billing');

  const [{ data: independentMemberships, error: independentError }, { data: salonMemberships, error: salonError }] = await Promise.all([
    db.from('provider_account_memberships').select('provider_account_id')
      .eq('user_id', user.id).eq('active', true).in('role', ['owner', 'admin']),
    db.from('salon_memberships').select('salon_id,salons!inner(name,active)')
      .eq('user_id', user.id).eq('active', true).in('role', ['owner', 'admin'])
  ]);

  if (independentError || salonError) {
    return <main className="mx-auto max-w-5xl px-4 py-10"><h1 className="text-3xl font-semibold">Provider billing</h1><p role="alert" className="card mt-5 text-sm text-danger">Billing access could not be loaded. Refresh and try again.</p></main>;
  }

  const independentIds = (independentMemberships ?? []).map(row => row.provider_account_id);
  const salonRows = (salonMemberships ?? []).filter((row: any) => row.salons?.active !== false);
  const salonIds = salonRows.map((row: any) => row.salon_id);
  const [{ data: independentAccounts, error: independentAccountError }, { data: salonAccounts, error: salonAccountError }] = await Promise.all([
    independentIds.length
      ? db.from('provider_accounts').select('id,provider_type,account_name,status').in('id', independentIds).eq('provider_type', 'independent').eq('status', 'active')
      : Promise.resolve({ data: [] as any[], error: null }),
    salonIds.length
      ? db.from('provider_accounts').select('id,provider_type,account_name,salon_id,status').in('salon_id', salonIds).eq('provider_type', 'salon').eq('status', 'active')
      : Promise.resolve({ data: [] as any[], error: null })
  ]);

  if (independentAccountError || salonAccountError) {
    return <main className="mx-auto max-w-5xl px-4 py-10"><h1 className="text-3xl font-semibold">Provider billing</h1><p role="alert" className="card mt-5 text-sm text-danger">Provider accounts could not be loaded. Refresh and try again.</p></main>;
  }

  const salonNameById = new Map(salonRows.map((row: any) => [row.salon_id, row.salons?.name ?? 'Salon account']));
  const accounts = [
    ...(independentAccounts ?? []).map(account => ({ ...account, displayName: account.account_name || 'Independent professional' })),
    ...(salonAccounts ?? []).map(account => ({ ...account, displayName: account.account_name || salonNameById.get(account.salon_id) || 'Salon account' }))
  ];

  if (!accounts.length) {
    return <main className="mx-auto max-w-5xl px-4 py-10"><h1 className="text-3xl font-semibold">Provider billing</h1><p className="card mt-5 text-sm text-muted">Billing is available to active owners and administrators of salon and independent-provider accounts.</p><Link href="/provider/setup" className="btn-ghost mt-4 inline-flex">Provider setup</Link></main>;
  }

  const accountIds = accounts.map(account => account.id);
  const trialEligibilityResults = await Promise.all(accounts.map(async account => {
    const { data, error } = await db.rpc('provider_can_start_subscription_trial', {
      p_provider_account_id: account.id
    });
    return { accountId: account.id, eligible: data === true, error };
  }));
  const trialEligibilityByAccount = new Map(
    trialEligibilityResults.map(result => [result.accountId, result.eligible])
  );
  const trialEligibilityError = trialEligibilityResults.some(result => !!result.error);
  const [{ data: subscriptions, error: subscriptionError }, { data: plans, error: planError }, { data: invoices, error: invoiceError }, { data: payments, error: paymentError }] = await Promise.all([
    db.from('provider_subscriptions').select('id,provider_account_id,plan_version_id,status,billing_interval,currency_code,amount_minor,current_period_start,current_period_end,trial_ends_at,grace_ends_at,cancel_at_period_end,cancelled_at,created_at')
      .in('provider_account_id', accountIds).order('created_at', { ascending: false }).limit(50),
    db.from('subscription_plans').select('id,plan_code,plan_name,audience,description').eq('active', true).order('sort_order'),
    db.from('subscription_invoices').select('id,provider_account_id,subscription_id,invoice_number,status,currency_code,subtotal_minor,tax_minor,total_minor,period_start,period_end,issued_at,due_at,paid_at,created_at')
      .in('provider_account_id', accountIds).order('created_at', { ascending: false }).limit(50),
    db.from('subscription_payments').select('id,provider_account_id,invoice_id,payment_provider,provider_reference,amount_minor,currency_code,status,initiated_at,completed_at')
      .in('provider_account_id', accountIds).order('created_at', { ascending: false }).limit(50)
  ]);

  const catalogPlans = plans ?? [];
  const catalogPlanIds = catalogPlans.map(plan => plan.id);
  const now = new Date().toISOString();
  const { data: catalogVersions, error: catalogError } = catalogPlanIds.length
    ? await db.from('subscription_plan_versions').select('id,plan_id,version_number,billing_interval,currency_code,amount_minor,trial_days,sales_starts_at,sales_ends_at')
        .in('plan_id', catalogPlanIds).eq('sales_enabled', true).lte('sales_starts_at', now)
        .or(`sales_ends_at.is.null,sales_ends_at.gt.${now}`)
    : { data: [] as any[], error: null };

  const catalogVersionIds = (catalogVersions ?? []).map(row => row.id);
  const [{ data: catalogFeatureLinks, error: catalogFeatureError }, { data: catalogFeatures, error: catalogFeaturesError }] = await Promise.all([
    catalogVersionIds.length
      ? db.from('subscription_plan_version_features').select('plan_version_id,feature_id,feature_value').in('plan_version_id', catalogVersionIds)
      : Promise.resolve({ data: [] as any[], error: null }),
    db.from('subscription_features').select('id,feature_key,feature_name,active').eq('active', true)
  ]);

  const catalogFeatureById = new Map((catalogFeatures ?? []).map(row => [row.id, row]));
  const currentSubscriptions = (subscriptions ?? []).filter(row => CURRENT_STATUSES.includes(row.status));
  const currentVersionIds = [...new Set(currentSubscriptions.map(row => row.plan_version_id))];
  const { data: currentVersions } = currentVersionIds.length
    ? await db.from('subscription_plan_versions').select('id,plan_id,version_number,billing_interval,currency_code,amount_minor,trial_days').in('id', currentVersionIds)
    : { data: [] as any[] };
  const currentPlanIds = [...new Set((currentVersions ?? []).map(row => row.plan_id))];
  const { data: currentPlans } = currentPlanIds.length
    ? await db.from('subscription_plans').select('id,plan_name,plan_code,tier_code').in('id', currentPlanIds)
    : { data: [] as any[] };
  const currentVersionById = new Map((currentVersions ?? []).map(row => [row.id, row]));
  const currentPlanById = new Map((currentPlans ?? []).map(row => [row.id, row]));
  const currentSubscriptionIds = currentSubscriptions.map(row => row.id);
  const { data: entitlements, error: entitlementError } = currentSubscriptionIds.length
    ? await db.from('provider_subscription_entitlements').select('subscription_id,provider_account_id,feature_key,feature_value,effective_from,effective_until')
        .in('subscription_id', currentSubscriptionIds).in('provider_account_id', accountIds).order('feature_key')
    : { data: [] as any[], error: null };

  const loadErrors = subscriptionError || planError || invoiceError || paymentError || catalogError || catalogFeatureError || catalogFeaturesError || entitlementError || trialEligibilityError;

  return <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
    <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
      <div><p className="eyebrow">Provider workspace</p><h1 className="mt-2 text-3xl font-semibold">Subscription and billing</h1><p className="mt-2 max-w-2xl text-sm text-muted">Billing visibility for salons and independent professionals. Eligible provider owners and administrators can start a one-time trial. Paid checkout, recurring renewals, payment collection and payment-based plan changes remain disabled until payment operations are approved.</p></div>
      {accounts.some(account => account.provider_type === 'independent') && <Link href="/provider/setup" className="btn-ghost">Provider setup</Link>}
    </div>
    {loadErrors && <p role="alert" className="mb-5 rounded-xl border border-danger/30 bg-danger/5 p-3 text-sm text-danger">Some billing records could not be loaded. Refresh and check the provider billing permissions.</p>}
    <div className="space-y-10">
      {accounts.map(account => {
        const accountSubscriptions = (subscriptions ?? []).filter(row => row.provider_account_id === account.id);
        const active = accountSubscriptions.find(row => CURRENT_STATUSES.includes(row.status)) ?? accountSubscriptions[0] ?? null;
        const version = active ? currentVersionById.get(active.plan_version_id) : null;
        const plan = version ? currentPlanById.get(version.plan_id) : null;
        const canStartPaidTrial = trialEligibilityByAccount.get(account.id) === true;
        const accountEntitlements = active ? (entitlements ?? []).filter(row => row.subscription_id === active.id && row.provider_account_id === account.id) : [];
        const accountInvoices = (invoices ?? []).filter(row => row.provider_account_id === account.id).slice(0, 20);
        const invoiceIds = accountInvoices.map(row => row.id);
        const accountPayments = (payments ?? []).filter(row => row.provider_account_id === account.id && invoiceIds.includes(row.invoice_id)).slice(0, 20);
        const availablePlans = catalogPlans.filter(item => item.audience === 'both' || item.audience === account.provider_type);
        const availableVersions = (catalogVersions ?? []).filter(item => availablePlans.some(planItem => planItem.id === item.plan_id));
        return <section key={account.id} className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3"><div><p className="eyebrow">{account.provider_type === 'salon' ? 'Salon provider' : 'Independent provider'}</p><h2 className="mt-1 text-2xl font-semibold">{account.displayName}</h2></div><span className="rounded-full border px-3 py-1 text-xs capitalize">{account.status}</span></div>
          <section className="card">
            <div className="flex flex-wrap items-center justify-between gap-3"><div><p className="eyebrow">Current subscription</p><h3 className="mt-1 text-xl font-semibold">{plan?.plan_name ?? (active ? 'Provider plan' : 'No active subscription')}</h3></div><span className="rounded-full bg-champagne px-3 py-1 text-xs capitalize">{active?.status?.replaceAll('_', ' ') ?? 'Not subscribed'}</span></div>
            {active ? <div className="mt-4 grid gap-3 text-sm sm:grid-cols-3"><div><p className="text-muted">Price</p><p className="font-semibold">{money(active.amount_minor, active.currency_code)} / {active.billing_interval}</p></div><div><p className="text-muted">Current period</p><p className="font-semibold">{date(active.current_period_start)} – {date(active.current_period_end)}</p></div><div><p className="text-muted">Cancellation</p><p className="font-semibold">{active.cancel_at_period_end ? 'Ends at period end' : 'Not scheduled'}</p></div></div> : <p className="mt-3 text-sm text-muted">No subscription has been activated for this provider account. You can continue using eligible marketplace and salon workflows while Lilland finalizes plan terms and billing activation.</p>}
            {active?.trial_ends_at && <p className="mt-3 text-sm text-muted">Trial ends {date(active.trial_ends_at)}.</p>}
            {active?.grace_ends_at && <p className="mt-2 text-sm text-muted">Grace period ends {date(active.grace_ends_at)}.</p>}
            {active?.cancel_at_period_end && <p className="mt-3 rounded-lg border border-amber-500/40 bg-amber-500/5 p-3 text-sm">Cancellation is scheduled for the end of the current billing period.</p>}
            {active && <div className="mt-5 border-t pt-4"><h4 className="font-semibold">Subscription entitlements</h4>{accountEntitlements.length ? <dl className="mt-3 grid gap-3 sm:grid-cols-2">{accountEntitlements.map(item => <div key={item.feature_key} className="rounded-lg border p-3"><dt className="text-sm font-medium">{label(item.feature_key)}</dt><dd className="mt-1 break-all text-sm text-muted">{JSON.stringify(item.feature_value)}</dd><dd className="mt-1 text-xs text-muted">Effective {date(item.effective_from)}{item.effective_until ? ` · until ${date(item.effective_until)}` : ''}</dd></div>)}</dl> : <p className="mt-2 text-sm text-muted">No entitlement snapshot has been recorded for this subscription.</p>}</div>}
            <p className="mt-4 text-xs text-muted">Paid checkout, recurring renewals and payment collection are not enabled. Starting a trial uses the duration configured by the Lilland platform owner and creates no charge.</p>
          </section>
          <section><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-xl font-semibold">Available plans</h3><span className="text-xs text-muted">Published catalogue · trial starts subject to eligibility</span></div>{availablePlans.length ? <div className="mt-3 grid gap-3 sm:grid-cols-2">{availablePlans.map(planItem => { const versions = availableVersions.filter(item => item.plan_id === planItem.id); return <article key={planItem.id} className="card"><h4 className="font-semibold">{planItem.plan_name}</h4><p className="mt-1 text-xs text-muted">{planItem.plan_code} · {planItem.audience}</p>{planItem.description && <p className="mt-2 text-sm text-muted">{planItem.description}</p>}{versions.length ? <div className="mt-3 space-y-3">{versions.map(item => { const featureRows = (catalogFeatureLinks ?? []).filter(link => link.plan_version_id === item.id); return <div key={item.id} className="border-t pt-3"><div className="flex items-center justify-between gap-3 text-sm"><span className="capitalize">{item.billing_interval} · {item.trial_days} trial days</span><strong>{money(item.amount_minor, item.currency_code)}</strong></div>{featureRows.length > 0 && <ul className="mt-2 space-y-1 text-xs text-muted">{featureRows.map(link => <li key={link.feature_id} className="flex justify-between gap-3"><span>{catalogFeatureById.get(link.feature_id)?.feature_name ?? catalogFeatureById.get(link.feature_id)?.feature_key ?? 'Feature'}</span><span>{JSON.stringify(link.feature_value)}</span></li>)}</ul>}{item.trial_days > 0 && item.amount_minor > 0 && canStartPaidTrial && <div className="mt-3 rounded-xl border border-line p-3"><p className="text-xs text-muted">Start a {item.trial_days}-day trial. In this release, no payment is attempted or collected, and the provider account automatically moves to its matching Free plan when the trial ends. This is not recurring-payment authorization.</p><form action={startProviderSubscriptionTrialAction} className="mt-3 space-y-3"><input type="hidden" name="providerAccountId" value={account.id} /><input type="hidden" name="planVersionId" value={item.id} /><input type="hidden" name="idempotencyKey" value={randomUUID()} /><label className="flex items-start gap-2 text-xs"><input type="checkbox" name="acceptTrialTerms" required className="mt-0.5" /><span>I understand the trial lasts {item.trial_days} days, no payment will be attempted or collected in this release, and the provider account automatically moves to the applicable Free plan when the trial ends. This is not recurring-payment authorization.</span></label><button type="submit" className="btn w-full">Start {item.trial_days}-day free trial</button></form></div>}</div>; })}</div> : <p className="mt-3 text-xs text-muted">No sales-enabled price versions are published for this plan.</p>}</article>; })}</div> : <p className="card mt-3 text-sm text-muted">No active plans are configured for this provider type. No prices or plan limits have been invented.</p>}</section>
          <section><h3 className="text-xl font-semibold">Invoices</h3>{accountInvoices.length ? <div className="card mt-3 overflow-x-auto !p-0"><table className="table-clean"><thead><tr><th>Invoice</th><th>Status</th><th>Total</th><th>Due</th></tr></thead><tbody>{accountInvoices.map(invoice => <tr key={invoice.id}><td>{invoice.invoice_number}</td><td className="capitalize">{invoice.status.replaceAll('_', ' ')}</td><td>{money(invoice.total_minor, invoice.currency_code)}</td><td>{date(invoice.due_at)}</td></tr>)}</tbody></table></div> : <p className="card mt-3 text-sm text-muted">No invoices have been issued.</p>}</section>
          <section><h3 className="text-xl font-semibold">Subscription payments</h3>{accountPayments.length ? <div className="card mt-3 overflow-x-auto !p-0"><table className="table-clean"><thead><tr><th>Provider</th><th>Reference</th><th>Status</th><th>Amount</th><th>Completed</th></tr></thead><tbody>{accountPayments.map(payment => <tr key={payment.id}><td>{label(payment.payment_provider)}</td><td>{payment.provider_reference ?? '—'}</td><td className="capitalize">{payment.status.replaceAll('_', ' ')}</td><td>{money(payment.amount_minor, payment.currency_code)}</td><td>{date(payment.completed_at)}</td></tr>)}</tbody></table></div> : <p className="card mt-3 text-sm text-muted">No subscription payments recorded.</p>}</section>
        </section>;
      })}
    </div>
  </main>;
}
