import { requireRole } from '@/lib/session';
import { admin } from '@/lib/supabase/admin';
import { PageHeader } from '@/components/ui/page-header';
import { PolicyEditor } from '@/components/policy-editor';
import { FileText, ShieldCheck, Clock3, ChevronDown } from 'lucide-react';

export const dynamic='force-dynamic';
const labels:Record<string,string>={booking:'Booking terms',deposits:'Deposits & payments',cancellations_refunds:'Cancellations & refunds',no_show:'Late arrivals & no-shows',privacy_notice:'Privacy notice',data_retention:'Data retention',customer_communications:'Customer communications',marketing_consent:'Marketing consent',cookie_notice:'Cookies & analytics',incident_response:'Data incident response',tips:'Tips & gratuities',staff_hours_overtime:'Staff hours & overtime',commissions:'Staff commissions',complaints:'Customer complaints',promotions_referrals:'Promotions & referrals'};
export default async function Policies(){
 const s=await requireRole(['admin','manager','staff','receptionist','customer']);
 const isAdmin=s.role==='admin';
 const query=admin().from('salon_policy_versions').select('id,policy_key,version,title,content,status,effective_from,created_at,published_at').eq('salon_id',s.salonId).order('policy_key').order('version',{ascending:false});
 const {data,error}=isAdmin?await query.limit(200):await query.eq('status','published').lte('effective_from',new Date().toISOString()).limit(100);
 const records=data??[];const published=records.filter(p=>p.status==='published');const drafts=records.filter(p=>p.status==='draft');const groups=Array.from(new Set(records.map(p=>p.policy_key)));
 return <>
  <PageHeader title={isAdmin?'Policy centre':'Salon policies'} description={isAdmin?'Review the salon policy library, draft versions and publication readiness.':'Current published booking, payment, privacy and customer service policies.'}/>
  {isAdmin&&<section className="mb-5 grid gap-3 sm:grid-cols-3">
   <div className="rounded-2xl border border-line bg-card p-4"><div className="flex items-center gap-2 text-muted"><FileText size={17}/><span className="text-xs font-medium uppercase tracking-wide">Policy areas</span></div><p className="mt-2 font-display text-3xl">{groups.length}</p></div>
   <div className="rounded-2xl border border-line bg-card p-4"><div className="flex items-center gap-2 text-muted"><Clock3 size={17}/><span className="text-xs font-medium uppercase tracking-wide">Draft versions</span></div><p className="mt-2 font-display text-3xl">{drafts.length}</p></div>
   <div className="rounded-2xl border border-line bg-card p-4"><div className="flex items-center gap-2 text-muted"><ShieldCheck size={17}/><span className="text-xs font-medium uppercase tracking-wide">Published versions</span></div><p className="mt-2 font-display text-3xl">{published.length}</p></div>
  </section>}
  {error?<p className="card text-sm text-danger">Policy library could not be loaded. Please retry.</p>:!records.length?<p className="card text-sm text-muted">No policy documents are available yet.</p>:<section className="space-y-3" aria-label="Policy library">
   {groups.map(key=>{const versions=records.filter(p=>p.policy_key===key);return <details key={key} className="group overflow-hidden rounded-2xl border border-line bg-card" open={isAdmin&&versions.some(p=>p.status==='draft')}>
    <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-3 p-4 [&::-webkit-details-marker]:hidden">
     <span className="flex min-w-0 items-center gap-3"><span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-champagne text-brand"><FileText size={18}/></span><span className="min-w-0"><span className="block text-sm font-semibold">{labels[key]??key.replaceAll('_',' ')}</span><span className="mt-0.5 block text-xs text-muted">{versions.length} {versions.length===1?'version':'versions'} · {versions[0]?.title}</span></span></span>
     <span className="flex items-center gap-2"><span className={'badge '+(versions.some(p=>p.status==='published')?'bg-emerald-900/10 text-ok':'bg-amber-500/10 text-amber-700 dark:text-amber-300')}>{versions.some(p=>p.status==='published')?'Published':'Draft'}</span><ChevronDown size={17} className="text-muted transition group-open:rotate-180"/></span>
    </summary>
    <div className="border-t border-line px-4 pb-4">{versions.map(p=><article key={p.id} className="mt-3 rounded-xl bg-bg/70 p-4">
     <div className="flex flex-wrap items-center justify-between gap-2"><div><p className="text-sm font-semibold">{p.title}</p><p className="mt-0.5 text-xs text-muted">Version {p.version} · {p.status==='published'&&p.effective_from?'Effective '+new Date(p.effective_from).toLocaleDateString('en-KE'):'Not published'}</p></div><span className={'badge '+(p.status==='published'?'bg-emerald-900/10 text-ok':'bg-amber-500/10 text-amber-700 dark:text-amber-300')}>{p.status}</span></div>
     <div className="mt-3 whitespace-pre-wrap text-sm leading-6 text-muted">{p.content}</div>
    </article>)}</div>
   </details>})}
  </section>}
  {isAdmin&&<section className="mt-8"><div className="mb-3"><p className="eyebrow">Policy administration</p><h2 className="mt-1 font-display text-2xl font-semibold">Create a new version</h2><p className="mt-1 text-sm text-muted">Save changes as a draft first. Publish only after owner approval and legal review.</p></div><PolicyEditor/></section>}
 </>;
}
