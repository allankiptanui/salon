import type { Metadata } from 'next';
import { createClient } from '@/lib/supabase/server';
import { admin } from '@/lib/supabase/admin';
import { PageHeader } from '@/components/ui/page-header';

export const metadata: Metadata = { title: 'Provider billing' };
export const dynamic = 'force-dynamic';

const CURRENT_STATUSES = ['pending', 'trialing', 'active', 'past_due', 'grace_period', 'incomplete'];

function money(amountMinor: number, currency: string) {
  try {
    return new Intl.NumberFormat('en-KE', {
      style: 'currency',
      currency,
      maximumFractionDigits: 2
    }).format(amountMinor / 100);
  } catch {
    return `${currency} ${(amountMinor / 100).toFixed(2)}`;
  }
}

function date(value: string | null | undefined) {
  if (!value) return 'Not set';
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime())
    ? 'Not set'
    : new Intl.DateTimeFormat('en-KE', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Nairobi' }).format(parsed);
}

function titleCase(value: string) {
  return value.replaceAll('_', ' ').replace(/\b\w/g, letter => letter.toUpperCase());
}

export default async function ProviderBillingPage() {
  const auth = await createClient();
  const { data: { user }, error: authError } = await auth.auth.getUser();
  if (authError || !user) {
    return <main className="mx-auto max-w-5xl px-4 py-8"><PageHeader title="Provider billing" description="Sign in to view billing for your provider account." /><a className="mt-4 inline-flex rounded-lg border px-4 py-2 text-sm" href="/login">Sign in</a></main>;
  }

  const db = admin();
  const { data: profile } = await db.from('profiles')
    .select('suspended_at,deleted_at').eq('id', user.id).maybeSingle();
  if (!profile || profile.suspended_at || profile.deleted_at) {
    return <main className="mx-auto max-w-5xl px-4 py-8"><PageHeader title="Provider billing" description="An active account is required to view provider billing." /></main>;
  }

  const [{ data: independentMemberships }, { data: salonMemberships }] = await Promise.all([
    db.from('provider_account_memberships').select('provider_account_id')
      .eq('user_id', user.id).eq('active', true).in('role', ['owner', 'admin']),
    db.from('salon_memberships').select('salon_id')
      .eq('user_id', user.id).eq('active', true).in('role', ['owner', 'admin'])
  ]);

  const independentIds = (independentMemberships ?? []).map(row => row.provider_account_id);
  const salonIds = (salonMemberships ?? []).map(row => row.salon_id);
  const [{ data: independentAccounts }, { data: salonAccounts }] = await Promise.all([
    independentIds.length
      ? db.from('provider_accounts').select('id,provider_type,account_name,status').in('id', independentIds).eq('provider_type', 'independent').eq('status', 'active')
      : Promise.resolve({ data: [] as any[] }),
    salonIds.length
      ? db.from('provider_accounts').select('id,provider_type,account_name,salon_id,status,salons(name)').in('salon_id', salonIds).eq('provider_type', 'salon').eq('status', 'active')
      : Promise.resolve({ data: [] as any[] })
  ]);

  const accounts = [...(independentAccounts ?? []), ...(salonAccounts ?? [])];
  if (!accounts.length) {
    return <main className="mx-auto max-w-5xl px-4 py-8"><PageHeader title="Provider billing" description="Billing is available to active owners and administrators of salon or independent-provider accounts." /><section className="card mt-6"><h2 className="font-semibold">No provider account found</h2><p className="mt-2 text-sm text-muted">Your signed-in account does not currently have billing authority for an active provider account.</p></section></main>;
  }

  const accountIds = accounts.map(account => account.id);
  const [{ data: subscriptions }, { data: invoices }, { data: catalogPlans }, { data: catalogVersions }, { data: catalogFeatures }] = await Promise.all([
    db.from('provider_subscriptions').select('id,provider_account_id,plan_version_id,status,billing_interval,currency_code,amount_minor,current_period_start,current_period_end,trial_ends_at,grace_ends_at,cancel_at_period_end,cancelled_at,created_at')
      .in('provider_account_id', accountIds).order('created_at', { ascending: false }),
    db.from('subscription_invoices').select('id,provider_account_id,subscription_id,invoice_number,status,currency_code,subtotal_minor,tax_minor,total_minor,issued_at,due_at,paid_at,created_at')
      .in('provider_account_id', accountIds).order('created_at', { ascending: false }).limit(50),
    db.from('subscription_plans').select('id,plan_code,plan_name,audience,description,active,sort_order').eq('active', true).order('sort_order'),
    db.from('subscription_plan_versions').select('id,plan_id,version_number,billing_interval,currency_code,amount_minor,trial_days,sales_starts_at,sales_ends_at,sales_enabled')
      .eq('sales_enabled', true).order('amount_minor'),
    db.from('subscription_features').select('id,feature_key,feature_name,value_type,active').eq('active', true)
  ]);

  const versionIds = (catalogVersions ?? []).map(version => version.id);
  const [{ data: featureLinks }, { data: payments }] = await Promise.all([
    versionIds.length
      ? db.from('subscription_plan_version_features').select('plan_version_id,feature_id,feature_value').in('plan_version_id', versionIds)
      : Promise.resolve({ data: [] as any[] }),
    invoices?.length
      ? db.from('subscription_payments').select('id,provider_account_id,invoice_id,payment_provider,provider_reference,amount_minor,currency_code,status,initiated_at,completed_at')
          .in('provider_account_id', accountIds).order('created_at', { ascending: false }).limit(50)
      : Promise.resolve({ data: [] as any[] })
  ]);

  const plansById = new Map((catalogPlans ?? []).map(plan => [plan.id, plan]));
  const featuresById = new Map((catalogFeatures ?? []).map(feature => [feature.id, feature]));
  const now = Date.now();
  const eligibleVersions = (catalogVersions ?? []).filter(version => {
    const plan = plansById.get(version.plan_id);
    const starts = new Date(version.sales_starts_at).getTime();
    const ends = version.sales_ends_at ? new Date(version.sales_ends_at).getTime() : Infinity;
    return !!plan && starts <= now && ends > now;
  });

  const accountSections = await Promise.all(accounts.map(async account => {
    const accountSubscriptions = (subscriptions ?? []).filter(row => row.provider_account_id === account.id);
    const current = accountSubscriptions.find(row => CURRENT_STATUSES.includes(row.status)) ?? accountSubscriptions[0] ?? null;
    const planVersion = current
      ? (catalogVersions ?? []).find(version => version.id === current.plan_version_id) ?? (await db.from('subscription_plan_versions').select('id,plan_id,version_number,billing_interval,currency_code,amount_minor,trial_days').eq('id', current.plan_version_id).maybeSingle()).data
      : null;
    const plan = planVersion ? (plansById.get(planVersion.plan_id) ?? (await db.from('subscription_plans').select('id,plan_code,plan_name,audience,description').eq('id', planVersion.plan_id).maybeSingle()).data) : null;
    const entitlements = current
      ? (await db.from('provider_subscription_entitlements').select('feature_key,feature_value,effective_from,effective_until')
          .eq('provider_account_id', account.id).eq('subscription_id', current.id).order('feature_key')).data ?? []
      : [];
    const accountInvoices = (invoices ?? []).filter(invoice => invoice.provider_account_id === account.id).slice(0, 10);
    const invoiceIds = accountInvoices.map(invoice => invoice.id);
    const accountPayments = (payments ?? []).filter(payment => payment.provider_account_id === account.id && invoiceIds.includes(payment.invoice_id));
    return { account, current, planVersion, plan, entitlements, invoices: accountInvoices, payments: accountPayments };
  }));

  return <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
    <PageHeader title="Provider billing" description="View subscription status, eligible plans, entitlements, invoices and recorded payments for provider accounts you administer." />
    <div className="mt-6 space-y-8">
      {accountSections.map(({ account, current, planVersion, plan, entitlements, invoices: accountInvoices, payments: accountPayments }) => {
        const accountName = account.account_name || (account as any).salons?.name || (account.provider_type === 'independent' ? 'Independent professional' : 'Salon account');
        const available = eligibleVersions.filter(version => {
          const item = plansById.get(version.plan_id);
          return item && (item.audience === 'both' || item.audience === account.provider_type);
        });
        return <section key={account.id} className="space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div><p className="text-xs font-semibold uppercase tracking-wide text-muted">{titleCase(account.provider_type)} provider</p><h2 className="mt-1 text-xl font-semibold">{accountName}</h2></div>
            <span className="rounded-full border px-3 py-1 text-xs font-medium">{titleCase(account.status)}</span>
          </div>
          <div className="grid gap-3 md:grid-cols-3">
            <article className="card"><p className="text-xs text-muted">Subscription status</p><p className="mt-2 text-lg font-semibold">{current ? titleCase(current.status) : 'No subscription'}</p><p className="mt-1 text-xs text-muted">{plan?.plan_name ?? 'No plan assigned'}</p></article>
            <article className="card"><p className="text-xs text-muted">Current price</p><p className="mt-2 text-lg font-semibold">{current ? money(current.amount_minor, current.currency_code) : '—'}</p><p className="mt-1 text-xs text-muted">{current ? titleCase(current.billing_interval) : 'Choose from an eligible plan'}</p></article>
            <article className="card"><p className="text-xs text-muted">Current billing period</p><p className="mt-2 text-sm font-semibold">{current ? date(current.current_period_start) : 'Not started'}</p><p className="mt-1 text-xs text-muted">Ends {current ? date(current.current_period_end) : 'when a subscription is activated'}</p></article>
          </div>
          {current?.cancel_at_period_end && <p className="rounded-lg border border-amber-500/40 bg-amber-500/5 p-3 text-sm">Cancellation is scheduled for the end of the current billing period.</p>}
          {current?.grace_ends_at && <p className="rounded-lg border p-3 text-sm">Grace period ends {date(current.grace_ends_at)}.</p>}
          {current && <section className="card"><h3 className="font-semibold">Included entitlements</h3>{entitlements.length ? <dl className="mt-3 grid gap-3 sm:grid-cols-2">{entitlements.map((item: any) => <div key={item.feature_key} className="rounded-lg border p-3"><dt className="text-sm font-medium">{titleCase(item.feature_key)}</dt><dd className="mt-1 break-all text-sm text-muted">{JSON.stringify(item.feature_value)}</dd><dd className="mt-1 text-xs text-muted">Effective {date(item.effective_from)}{item.effective_until ? ` · until ${date(item.effective_until)}` : ''}</dd></div>)}</dl> : <p className="mt-2 text-sm text-muted">No entitlement snapshot has been recorded for this subscription.</p>}</section>}
          <section className="card"><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold">Plans available to this account</h3><span className="text-xs text-muted">Catalogue only · no payment or activation action</span></div>{available.length ? <div className="mt-3 grid gap-3 md:grid-cols-2">{available.map(version => { const item = plansById.get(version.plan_id)!; const linked = (featureLinks ?? []).filter(link => link.plan_version_id === version.id); return <article key={version.id} className="rounded-lg border p-4"><div className="flex flex-wrap items-start justify-between gap-2"><div><h4 className="font-semibold">{item.plan_name}</h4><p className="text-xs text-muted">{item.description || titleCase(item.audience)} · {titleCase(version.billing_interval)}</p></div><p className="font-semibold">{money(version.amount_minor, version.currency_code)}</p></div><p className="mt-2 text-xs text-muted">{version.trial_days ? `${version.trial_days}-day trial · ` : ''}{version.currency_code} · Version {version.version_number}</p>{linked.length > 0 && <ul className="mt-3 space-y-1 text-sm">{linked.map(link => { const feature = featuresById.get(link.feature_id); return <li key={link.feature_id} className="flex justify-between gap-3"><span>{feature?.feature_name ?? feature?.feature_key ?? 'Feature'}</span><span className="text-muted">{JSON.stringify(link.feature_value)}</span></li>; })}</ul>}</article>; })}</div> : <p className="mt-2 text-sm text-muted">There are currently no published plans eligible for this provider type.</p>}</section>
          <section className="card"><h3 className="font-semibold">Invoices</h3>{accountInvoices.length ? <div className="mt-3 overflow-x-auto"><table className="w-full min-w-[620px] text-left text-sm"><thead><tr className="border-b text-xs text-muted"><th className="py-2 pr-3">Invoice</th><th className="py-2 pr-3">Issued</th><th className="py-2 pr-3">Due</th><th className="py-2 pr-3">Total</th><th className="py-2">Status</th></tr></thead><tbody>{accountInvoices.map(invoice => <tr key={invoice.id} className="border-b last:border-0"><td className="py-3 pr-3 font-medium">{invoice.invoice_number}</td><td className="py-3 pr-3">{date(invoice.issued_at)}</td><td className="py-3 pr-3">{date(invoice.due_at)}</td><td className="py-3 pr-3">{money(invoice.total_minor, invoice.currency_code)}</td><td className="py-3">{titleCase(invoice.status)}</td></tr>)}</tbody></table></div> : <p className="mt-2 text-sm text-muted">No invoices have been issued.</p>}</section>
          <section className="card"><h3 className="font-semibold">Recorded payments</h3>{accountPayments.length ? <div className="mt-3 overflow-x-auto"><table className="w-full min-w-[560px] text-left text-sm"><thead><tr className="border-b text-xs text-muted"><th className="py-2 pr-3">Provider</th><th className="py-2 pr-3">Reference</th><th className="py-2 pr-3">Amount</th><th className="py-2 pr-3">Date</th><th className="py-2">Status</th></tr></thead><tbody>{accountPayments.map(payment => <tr key={payment.id} className="border-b last:border-0"><td className="py-3 pr-3">{titleCase(payment.payment_provider)}</td><td className="py-3 pr-3">{payment.provider_reference || '—'}</td><td className="py-3 pr-3">{money(payment.amount_minor, payment.currency_code)}</td><td className="py-3 pr-3">{date(payment.completed_at || payment.initiated_at)}</td><td className="py-3">{titleCase(payment.status)}</td></tr>)}</tbody></table></div> : <p className="mt-2 text-sm text-muted">No payment records are available.</p>}</section>
        </section>;
      })}
    </div>
  </main>;
}
