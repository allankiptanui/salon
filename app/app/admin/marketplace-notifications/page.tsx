import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { admin } from '@/lib/supabase/admin';
import { PageHeader } from '@/components/ui/page-header';

export const metadata:Metadata={title:'Marketplace notification operations'};
export const dynamic='force-dynamic';

const label=(value:string)=>value.replaceAll('_',' ').replaceAll('.',' · ');
const when=(value:string)=>new Intl.DateTimeFormat('en-KE',{dateStyle:'medium',timeStyle:'short',timeZone:'Africa/Nairobi'}).format(new Date(value));

export default async function MarketplaceNotificationOperationsPage(){
  const auth=await createClient();
  const {data}=await auth.auth.getClaims();
  const userId=typeof data?.claims?.sub==='string'?data.claims.sub:null;
  if(!userId)redirect('/login?next=/app/admin/marketplace-notifications');

  const db=admin();
  const {data:actor,error:actorError}=await db.from('profiles')
    .select('role,suspended_at,deleted_at').eq('id',userId).maybeSingle();
  if(actorError||actor?.role!=='admin'||actor.suspended_at||actor.deleted_at){
    return <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6"><PageHeader title="Marketplace notification operations"/><p role="alert" className="card mt-5 text-sm text-danger">Platform administrator access is required.</p></main>;
  }

  const statuses=['queued','processing','retry','sent','delivered','failed','suppressed'] as const;
  const counts=await Promise.all(statuses.map(async status=>{
    const {count,error}=await db.from('independent_notification_delivery_jobs').select('id',{count:'exact',head:true}).eq('status',status);
    return {status,count:count??0,error};
  }));
  const [{data:jobs,error},{count:pendingEventCount,error:pendingEventCountError},{data:events,error:eventError}]=await Promise.all([
    db.from('independent_notification_delivery_jobs')
      .select('id,recipient_type,event_type,channel,status,attempts,next_attempt_at,provider_reference,delivered_at,last_error,created_at')
      .order('created_at',{ascending:false}).limit(100),
    db.from('independent_notification_delivery_events').select('id',{count:'exact',head:true}).is('processed_at',null),
    db.from('independent_notification_delivery_events')
      .select('id,provider,provider_reference,event_type,delivery_job_id,received_at,processed_at,processing_error')
      .order('received_at',{ascending:false}).limit(50)
  ]);

  return <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
    <PageHeader title="Marketplace notification operations" description="Delivery queue health for independent-professional bookings. Recipient contact details and message bodies are intentionally not displayed."/>
    <section className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
      {counts.map(item=><div key={item.status} className="card"><p className="text-xs capitalize text-muted">{label(item.status)}</p><p className="mt-1 text-2xl font-semibold tabular-nums">{item.count}</p></div>)}
    </section>
    {(counts.some(x=>x.error)||error||pendingEventCountError||eventError)&&<p role="alert" className="mt-5 rounded-xl border border-danger/30 bg-danger/5 p-3 text-sm text-danger">Some delivery metrics could not be loaded. Refresh or inspect the server logs.</p>}
    <section className="mt-7">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">Provider callback reconciliation</h2>
        <span className="text-xs text-muted">Latest 50 callback events</span>
      </div>
      <div className="card mb-3 flex items-center justify-between gap-3">
        <div><p className="text-xs text-muted">Pending callback reconciliation</p><p className="mt-1 text-2xl font-semibold tabular-nums">{pendingEventCount??'—'}</p></div>
        <p className="max-w-xl text-xs text-muted">Events remain pending until matched to a delivery job and safely applied. The worker retries unfinished reconciliation on later runs.</p>
      </div>
      {!events?.length?<div className="card py-7 text-center text-sm text-muted">No provider callback events recorded.</div>:
      <div className="overflow-x-auto rounded-2xl border border-line"><table className="min-w-full text-left text-sm">
        <thead className="bg-surface-muted text-xs uppercase tracking-wide text-muted"><tr><th className="px-3 py-3">Received</th><th className="px-3 py-3">Provider</th><th className="px-3 py-3">Event</th><th className="px-3 py-3">Reference</th><th className="px-3 py-3">Linked job</th><th className="px-3 py-3">Reconciliation</th><th className="px-3 py-3">Error</th></tr></thead>
        <tbody>{events.map(event=><tr key={event.id} className="border-t border-line">
          <td className="whitespace-nowrap px-3 py-3">{when(event.received_at)}</td>
          <td className="px-3 py-3 uppercase">{event.provider}</td>
          <td className="px-3 py-3">{label(event.event_type)}</td>
          <td className="max-w-36 break-all px-3 py-3 font-mono text-xs">{event.provider_reference.slice(0,18)}…</td>
          <td className="px-3 py-3 font-mono text-xs">{event.delivery_job_id?event.delivery_job_id.slice(0,8):'Unmatched'}</td>
          <td className="px-3 py-3">{event.processed_at?<span className="text-success">Processed</span>:<span className="text-warning">Pending</span>}</td>
          <td className="max-w-48 break-words px-3 py-3 text-xs text-muted">{event.processing_error??'—'}</td>
        </tr>)}</tbody>
      </table></div>}
    </section>
    <section className="mt-7">
      <div className="mb-3 flex items-center justify-between gap-3"><h2 className="text-lg font-semibold">Latest delivery attempts</h2><span className="text-xs text-muted">Latest 100 records · Nairobi time</span></div>
      {!jobs?.length?<div className="card py-10 text-center"><p className="font-medium">No independent booking notifications yet</p><p className="mt-1 text-sm text-muted">New booking lifecycle events will appear here after a provider and customer use the marketplace.</p></div>:
      <div className="overflow-x-auto rounded-2xl border border-line"><table className="min-w-full text-left text-sm">
        <thead className="bg-surface-muted text-xs uppercase tracking-wide text-muted"><tr><th className="px-3 py-3">Created</th><th className="px-3 py-3">Recipient</th><th className="px-3 py-3">Event</th><th className="px-3 py-3">Channel</th><th className="px-3 py-3">Status</th><th className="px-3 py-3">Attempts</th><th className="px-3 py-3">Last error</th></tr></thead>
        <tbody>{jobs.map(job=><tr key={job.id} className="border-t border-line"><td className="whitespace-nowrap px-3 py-3">{when(job.created_at)}</td><td className="px-3 py-3 capitalize">{job.recipient_type}</td><td className="px-3 py-3">{label(job.event_type)}</td><td className="px-3 py-3 uppercase">{job.channel}</td><td className="px-3 py-3 capitalize">{label(job.status)}</td><td className="px-3 py-3 tabular-nums">{job.attempts}</td><td className="max-w-56 break-words px-3 py-3 text-xs text-muted">{job.last_error??'—'}</td></tr>)}</tbody>
      </table></div>}
    </section>
  </main>;
}
