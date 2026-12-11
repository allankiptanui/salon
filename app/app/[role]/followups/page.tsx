import { requireRole } from '@/lib/session';
import { admin } from '@/lib/supabase/admin';
import { PageHeader } from '@/components/ui/page-header';
import { FollowupActions } from '@/components/followup-actions';

export const dynamic='force-dynamic';
export default async function Followups({searchParams}:{searchParams:Promise<{branch?:string}>}){
 const s=await requireRole(['staff','manager','admin']);const sp=await searchParams;
 const branchId=sp.branch&&s.branchIds.includes(sp.branch)?sp.branch:s.role==='manager'?s.branchId:'';
 const db=admin();
 let q=db.from('appointment_followups').select('id,branch_id,appointment_id,followup_type,status,reason,resolution,created_at,assigned_to,appointments!appointment_followups_appointment_id_fkey!inner(staff_id,starts_at,status,profiles!appointments_customer_id_fkey(full_name),salon_services!appointments_service_id_fkey(name),staff_profiles!appointments_staff_id_fkey(profiles!staff_profiles_user_id_fkey(full_name)))').eq('salon_id',s.salonId).order('created_at',{ascending:false}).limit(200);
 if(s.role==='manager')q=q.in('branch_id',s.branchIds);
 if(s.role==='staff')q=q.eq('status','awaiting_stylist').eq('appointments.staff_id',s.userId);
 if(branchId)q=q.eq('branch_id',branchId);
 const [{data:rows,error},{data:branches}]=await Promise.all([q,db.from('salon_branches').select('id,name').eq('salon_id',s.salonId).in('id',s.branchIds).eq('active',true).order('name')]);
 if(error) console.error('[followups] records query failed:',error.message);
 const visibleRows=(rows??[]).filter((x:any)=>s.role!=='staff'||x.appointments?.staff_id===s.userId);
 return <>
  <PageHeader title="Appointment follow-ups" description="Track customer cancellations and stylist declines separately. Every action is recorded and relevant people are notified."/>
  {s.role==='admin'&&<form method="get" className="card mb-5 flex flex-wrap items-end gap-2"><label className="text-sm">Branch<select name="branch" className="field mt-1" defaultValue={branchId}><option value="">All branches</option>{(branches??[]).map((b:any)=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label><button className="btn-ghost">Apply</button></form>}
  {error?<p className="card text-sm text-danger">Follow-up records could not be loaded.</p>:!visibleRows.length?<p className="card text-sm text-muted">No follow-ups are waiting for action.</p>:<div className="space-y-3">{visibleRows.map((x:any)=><article key={x.id} className="card">
   <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="font-semibold">{x.followup_type==='stylist_decline'?'Stylist decline':x.followup_type==='customer_cancellation'?'Customer cancellation':'Appointment follow-up'} · {x.status.replaceAll('_',' ')}</p><p className="mt-1 text-sm">{x.appointments?.salon_services?.name??'Appointment'} · {x.appointments?.profiles?.full_name??'Customer'}</p><p className="text-xs text-muted">{x.appointments?.staff_profiles?.profiles?.full_name??'Stylist'} · {x.appointments?.starts_at?new Date(x.appointments.starts_at).toLocaleString('en-KE'):''}</p><p className="mt-2 text-sm text-muted">Reason: {x.reason??'No reason supplied'}</p>{x.resolution&&<p className="mt-1 text-sm">Resolution: {x.resolution}</p>}</div><span className="text-xs text-muted">{new Date(x.created_at).toLocaleString('en-KE')}</span></div>
   {x.status!=='resolved'&&x.status!=='closed'&&<div className="mt-3"><FollowupActions id={x.id} role={s.role} type={x.followup_type}/></div>}
  </article>)}</div>}
 </>;
}
