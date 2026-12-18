import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';

export const metadata:Metadata={title:'Provider billing'};
export const dynamic='force-dynamic';

const money=(minor:number,currency:string)=>new Intl.NumberFormat('en-KE',{style:'currency',currency,maximumFractionDigits:2}).format(minor/100);
const date=(value:string|null)=>value?new Intl.DateTimeFormat('en-KE',{dateStyle:'medium',timeZone:'Africa/Nairobi'}).format(new Date(value)):'—';

export default async function ProviderBillingPage(){
  const db=await createClient();
  const {data:{user}}=await db.auth.getUser();
  if(!user)redirect('/login?next=/provider/billing');

  const {data:memberships,error:membershipError}=await db.from('provider_account_memberships')
    .select('provider_account_id,role,provider_accounts!inner(account_name,provider_type,status)')
    .eq('user_id',user.id).eq('active',true).in('role',['owner','admin']);
  if(membershipError)return <main className="mx-auto max-w-5xl px-4 py-10"><h1 className="text-3xl font-semibold">Billing</h1><p role="alert" className="card mt-5 text-sm text-danger">Billing access could not be loaded. Refresh and try again.</p></main>;
  const membership=(memberships??[]).find((m:any)=>m.provider_accounts?.[0]?.provider_type==='independent'&&m.provider_accounts?.[0]?.status==='active');
  if(!membership)return <main className="mx-auto max-w-5xl px-4 py-10"><h1 className="text-3xl font-semibold">Provider billing</h1><p className="card mt-5 text-sm text-muted">Billing is available to independent provider owners and administrators only.</p></main>;
  const accountId=membership.provider_account_id;
  const [{data:subscriptions,error:subscriptionError},{data:plans,error:planError},{data:invoices,error:invoiceError},{data:payments,error:paymentError}] = await Promise.all([
    db.from('provider_subscriptions').select('id,plan_version_id,status,billing_interval,currency_code,amount_minor,current_period_start,current_period_end,grace_ends_at,cancel_at_period_end,created_at')
      .eq('provider_account_id',accountId).order('created_at',{ascending:false}).limit(5),
    db.from('subscription_plans').select('id,plan_code,plan_name,audience,description')
      .eq('active',true).in('audience',['independent','both']).order('sort_order'),
    db.from('subscription_invoices').select('id,invoice_number,status,currency_code,subtotal_minor,tax_minor,total_minor,period_start,period_end,issued_at,due_at,paid_at,created_at')
      .eq('provider_account_id',accountId).order('created_at',{ascending:false}).limit(20),
    db.from('subscription_payments').select('id,invoice_id,payment_provider,provider_reference,amount_minor,currency_code,status,initiated_at,completed_at')
      .eq('provider_account_id',accountId).order('created_at',{ascending:false}).limit(20)
  ]);
  const catalogPlanIds=(plans??[]).map((x:any)=>x.id);
  const now=new Date().toISOString();
  const {data:catalogVersions}=catalogPlanIds.length?await db.from('subscription_plan_versions')
    .select('id,plan_id,version_number,billing_interval,currency_code,amount_minor,trial_days')
    .in('plan_id',catalogPlanIds).eq('sales_enabled',true).lte('sales_starts_at',now)
    .or(`sales_ends_at.is.null,sales_ends_at.gt.${now}`):{data:[] as any[]};
  const catalogByPlan=new Map<string,any[]>();
  for(const version of catalogVersions??[])catalogByPlan.set(version.plan_id,[...(catalogByPlan.get(version.plan_id)??[]),version]);
  const versionIds=[...new Set((subscriptions??[]).map((x:any)=>x.plan_version_id))];
  const {data:versions}=versionIds.length?await db.from('subscription_plan_versions')
    .select('id,plan_id,version_number,billing_interval,currency_code,amount_minor,trial_days')
    .in('id',versionIds):{data:[] as any[]};
  const planIds=[...new Set((versions??[]).map((x:any)=>x.plan_id))];
  const {data:versionPlans}=planIds.length?await db.from('subscription_plans')
    .select('id,plan_code,plan_name').in('id',planIds):{data:[] as any[]};
  const versionById=new Map((versions??[]).map((x:any)=>[x.id,x]));
  const planById=new Map((versionPlans??[]).map((x:any)=>[x.id,x]));
  const active= (subscriptions??[]).find((x:any)=>['active','trialing','past_due','grace_period','incomplete'].includes(x.status));

  return <main className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3"><div><p className="eyebrow">Independent professional workspace</p><h1 className="mt-2 text-3xl font-semibold">Subscription and billing</h1><p className="mt-2 text-sm text-muted">{membership.provider_accounts?.[0]?.account_name??'Independent provider account'}</p></div><Link href="/provider/setup" className="btn-ghost">Provider setup</Link></div>
    {(subscriptionError||planError||invoiceError||paymentError)&&<p role="alert" className="mb-4 rounded-xl border border-danger/30 bg-danger/5 p-3 text-sm text-danger">Some billing records could not be loaded. Check owner/admin billing access and refresh.</p>}
    <section className="card">
      <div className="flex flex-wrap items-center justify-between gap-3"><div><p className="eyebrow">Current subscription</p><h2 className="mt-1 text-xl font-semibold">{active?((planById.get(versionById.get(active.plan_version_id)?.plan_id) as any)?.plan_name??'Provider plan'):'No active subscription'}</h2></div><span className="rounded-full bg-champagne px-3 py-1 text-xs capitalize">{active?.status?.replace('_',' ')??'Not subscribed'}</span></div>
      {active?<div className="mt-4 grid gap-3 text-sm sm:grid-cols-3"><div><p className="text-muted">Price</p><p className="font-semibold">{money(active.amount_minor,active.currency_code)} / {active.billing_interval}</p></div><div><p className="text-muted">Current period</p><p className="font-semibold">{date(active.current_period_start)} – {date(active.current_period_end)}</p></div><div><p className="text-muted">Cancellation</p><p className="font-semibold">{active.cancel_at_period_end?'Ends at period end':'Not scheduled'}</p></div></div>:<p className="mt-3 text-sm text-muted">No subscription has been activated for this provider account. You can complete profile setup and accept marketplace bookings while Lilland finalizes plan terms and billing activation.</p>}
      <p className="mt-4 text-xs text-muted">Checkout, renewals and subscription changes are not enabled yet. No charge can be initiated from this page.</p>
    </section>
    <section className="mt-7"><h2 className="text-xl font-semibold">Available plans</h2>{plans?.length?<div className="mt-3 grid gap-3 sm:grid-cols-2">{plans.map((plan:any)=><article key={plan.id} className="card"><h3 className="font-semibold">{plan.plan_name}</h3><p className="mt-1 text-xs text-muted">{plan.plan_code} · {plan.audience}</p>{plan.description&&<p className="mt-2 text-sm text-muted">{plan.description}</p>}{(catalogByPlan.get(plan.id)??[]).length?<ul className="mt-3 space-y-2">{(catalogByPlan.get(plan.id)??[]).map((version:any)=><li key={version.id} className="flex items-center justify-between gap-2 text-sm"><span className="capitalize">{version.billing_interval} · {version.trial_days} trial days</span><strong>{money(version.amount_minor,version.currency_code)}</strong></li>)}</ul>:<p className="mt-3 text-xs text-muted">No sales-enabled price versions are published for this plan.</p>}</article>)}</div>:<p className="card mt-3 text-sm text-muted">No independent-provider subscription plans are published yet. No prices or plan limits have been invented.</p>}</section>
    <section className="mt-7"><h2 className="text-xl font-semibold">Invoices</h2>{invoices?.length?<div className="card mt-3 overflow-x-auto !p-0"><table className="table-clean"><thead><tr><th>Invoice</th><th>Status</th><th>Total</th><th>Due</th></tr></thead><tbody>{invoices.map((invoice:any)=><tr key={invoice.id}><td>{invoice.invoice_number}</td><td className="capitalize">{invoice.status.replace('_',' ')}</td><td>{money(invoice.total_minor,invoice.currency_code)}</td><td>{date(invoice.due_at)}</td></tr>)}</tbody></table></div>:<p className="card mt-3 text-sm text-muted">No invoices have been issued.</p>}</section>
    <section className="mt-7"><h2 className="text-xl font-semibold">Subscription payments</h2>{payments?.length?<div className="card mt-3 overflow-x-auto !p-0"><table className="table-clean"><thead><tr><th>Provider</th><th>Reference</th><th>Status</th><th>Amount</th><th>Completed</th></tr></thead><tbody>{payments.map((payment:any)=><tr key={payment.id}><td>{payment.payment_provider}</td><td>{payment.provider_reference??'—'}</td><td className="capitalize">{payment.status.replace('_',' ')}</td><td>{money(payment.amount_minor,payment.currency_code)}</td><td>{date(payment.completed_at)}</td></tr>)}</tbody></table></div>:<p className="card mt-3 text-sm text-muted">No subscription payments recorded.</p>}</section>
  </main>;
}
