import { requireRole } from '@/lib/session';
import { admin } from '@/lib/supabase/admin';
import { PageHeader } from '@/components/ui/page-header';
import { PolicyEditor } from '@/components/policy-editor';

export const dynamic='force-dynamic';
export default async function Policies(){
 const s=await requireRole(['admin','manager','staff','receptionist','customer']);
 if(s.role!=='admin'){
  const {data,error}=await admin().from('salon_policy_versions').select('id,policy_key,version,title,content,effective_from,published_at').eq('salon_id',s.salonId).eq('status','published').lte('effective_from',new Date().toISOString()).order('policy_key');
  return <><PageHeader title="Salon policies" description="Current published booking, payment, privacy and customer service policies."/>{error?<p className="card text-sm text-danger">Policies could not be loaded. Please contact the salon for current terms.</p>:!data?.length?<p className="card text-sm text-muted">The salon has not published policy documents here yet. Please contact the branch for current terms.</p>:<div className="space-y-3">{data.map((p:any)=><article key={p.id} className="card"><div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold">{p.title}</h2><span className="text-xs text-muted">Version {p.version} · Effective {new Date(p.effective_from).toLocaleDateString('en-KE')}</span></div><p className="mt-3 whitespace-pre-wrap text-sm leading-6">{p.content}</p></article>)}</div>}</>;
 }
 const {data:policies,error}=await admin().from('salon_policy_versions').select('id,policy_key,version,title,status,effective_from,created_at,published_at').eq('salon_id',s.salonId).order('created_at',{ascending:false}).limit(100);
 return <>
  <PageHeader title="Policy centre" description="Versioned booking, payment, privacy, staff and customer policies. Publishing notifies customers in-app."/>
  <PolicyEditor/>
  <section className="mt-8"><h2 className="label mb-3">Policy version history</h2>{error?<p className="card text-sm text-danger">Policy history could not be loaded.</p>:!policies?.length?<p className="card text-sm text-muted">No policy versions have been created.</p>:<div className="card overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr className="border-b border-line text-muted"><th className="py-2">Policy</th><th>Version</th><th>Title</th><th>Status</th><th>Effective</th></tr></thead><tbody>{policies.map((p:any)=><tr key={p.id} className="border-b border-line last:border-0"><td className="py-2">{p.policy_key.replaceAll('_',' ')}</td><td>v{p.version}</td><td>{p.title}</td><td>{p.status}</td><td>{p.effective_from?new Date(p.effective_from).toLocaleDateString('en-KE'):'Draft'}</td></tr>)}</tbody></table></div>}</section>
 </>;
}
