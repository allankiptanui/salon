import { requireRole } from '@/lib/session';
import { admin } from '@/lib/supabase/admin';
import { PageHeader } from '@/components/ui/page-header';
import { ReviewModerationAction } from '@/components/review-moderation-action';

export const dynamic='force-dynamic';
export default async function Reviews({searchParams}:{searchParams:Promise<{branch?:string}>}){
 const s=await requireRole(['manager','admin']);const sp=await searchParams;
 const branchId=sp.branch&&s.branchIds.includes(sp.branch)?sp.branch:s.role==='manager'?s.branchId:'';
 const db=admin();
 let q=db.from('appointment_reviews').select('id,rating,comment,status,created_at,customer_id,staff_id,appointments!appointment_reviews_appointment_id_fkey!inner(branch_id,starts_at),profiles!appointment_reviews_customer_id_fkey(full_name),staff_profiles!appointment_reviews_staff_id_fkey(profiles!staff_profiles_user_id_fkey(full_name)),salon_services!appointment_reviews_service_id_fkey(name)').eq('salon_id',s.salonId).order('created_at',{ascending:false}).limit(200);
 if(s.role==='manager')q=q.in('appointments.branch_id',s.branchIds);
 const [{data:rows,error},{data:branches}]=await Promise.all([q,db.from('salon_branches').select('id,name').eq('salon_id',s.salonId).in('id',s.branchIds).eq('active',true).order('name')]);
 if(error) console.error('[reviews] records query failed:',error.message);
 const visible=(rows??[]).filter((x:any)=>!branchId||(x.appointments as any)?.branch_id===branchId);
 return <>
  <PageHeader title="Verified customer reviews" description="Reviews are tied to completed appointments. Publish only after checking relevance, privacy and abuse concerns."/>
  {s.role==='admin'&&<form method="get" className="card mb-5 flex flex-wrap items-end gap-2"><label className="text-sm">Branch<select name="branch" className="field mt-1" defaultValue={branchId}><option value="">All branches</option>{(branches??[]).map((b:any)=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label><button className="btn-ghost">Apply</button></form>}
  {error?<p className="card text-sm text-danger">Reviews could not be loaded.</p>:!visible.length?<p className="card text-sm text-muted">No reviews recorded yet.</p>:<div className="space-y-3">{visible.map((x:any)=><article key={x.id} className="card"><div className="flex flex-wrap items-start justify-between gap-3"><div><p className="font-semibold">{'★'.repeat(x.rating)}{'☆'.repeat(5-x.rating)} · {x.salon_services?.name??'Service'}</p><p className="text-sm text-muted">{x.profiles?.full_name??'Customer'} · {x.staff_profiles?.profiles?.full_name??'Stylist'}</p><p className="mt-2 text-sm">{x.comment??'No written comment.'}</p><p className="mt-1 text-xs text-muted">{x.status} · {new Date(x.created_at).toLocaleString('en-KE')}</p></div><div className="flex gap-2">{x.status!=='published'&&<ReviewModerationAction id={x.id} status="published"/>}{x.status!=='hidden'&&<ReviewModerationAction id={x.id} status="hidden"/>}</div></div></article>)}</div>}
 </>;
}
