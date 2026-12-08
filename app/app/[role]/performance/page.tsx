import { requireRole } from '@/lib/session';
import { admin } from '@/lib/supabase/admin';
import { PageHeader } from '@/components/ui/page-header';
import { StatCard } from '@/components/ui/stat-card';
import { nairobiToday } from '@/lib/salon/dates';
import { monthStart } from '@/lib/salon/staff';
import { kes } from '@/lib/salon/format';
import { fetchAllPages } from '@/lib/salon/pagination';
import Link from 'next/link';

export const dynamic = 'force-dynamic';

const minutes = (a: any) => a.service_started_at && a.service_ended_at
  ? Math.max(0, (new Date(a.service_ended_at).getTime()-new Date(a.service_started_at).getTime())/60000) : null;

export default async function Performance({ searchParams }: { searchParams: Promise<{ branch?: string; service?: string }> }) {
  const s = await requireRole(['staff','manager','admin']);
  const sp = await searchParams;
  const branchId = s.role==='staff' ? s.branchId : (sp.branch!==undefined ? (sp.branch && s.branchIds.includes(sp.branch) ? sp.branch : '') : s.role==='manager' ? s.branchId : '');
  const serviceId = sp.service ?? '';
  const db=admin();
  const [{data:branches},{data:services},{data:staffRows,error:staffError},{data:links,error:linksError}] = await Promise.all([
    db.from('salon_branches').select('id,name').eq('salon_id',s.salonId).in('id',s.branchIds).eq('active',true).order('name'),
    db.from('salon_services').select('id,name,branch_id').eq('salon_id',s.salonId).eq('active',true).is('deleted_at',null).order('name'),
    (s.role==='staff'?db.from('staff_profiles').select('user_id,branch_id,profiles!staff_profiles_user_id_fkey(full_name)').eq('salon_id',s.salonId).eq('user_id',s.userId):db.from('staff_profiles').select('user_id,branch_id,profiles!staff_profiles_user_id_fkey(full_name)').eq('salon_id',s.salonId).in('branch_id',branchId?[branchId]:s.branchIds)),
    db.from('staff_services').select('staff_id,service_id').eq('salon_id',s.salonId)
  ]);
  if(staffError||linksError){ console.error('[performance] staff lookup failed:',staffError?.message,linksError?.message); return <><PageHeader title="Performance" /><p role="alert" className="card text-sm text-danger">Performance data could not be loaded. Refresh the page; if the problem continues, contact an administrator.</p></>; }
  const eligible = serviceId ? new Set((links??[]).filter((x:any)=>x.service_id===serviceId).map((x:any)=>x.staff_id)) : null;
  const visibleStaff=[...new Map((staffRows??[]).filter((x:any)=>!eligible||eligible.has(x.user_id)).map((x:any)=>[x.user_id,x])).values()];
  const staffIds=visibleStaff.map((x:any)=>x.user_id);
  const start=monthStart(nairobiToday());
  let apptQuery=db.from('appointments').select('id,customer_id,staff_id,service_id,status,price,starts_at,service_started_at,service_ended_at,cancellation_source,salon_services!appointments_service_id_fkey(name,duration_min)')
    .eq('salon_id',s.salonId).gte('starts_at',start);
  if(s.role==='staff') apptQuery=apptQuery.eq('staff_id',s.userId);
  else if(branchId) apptQuery=apptQuery.eq('branch_id',branchId);
  else apptQuery=apptQuery.in('branch_id',s.branchIds);
  if(serviceId) apptQuery=apptQuery.eq('service_id',serviceId);
  apptQuery=apptQuery.order('starts_at',{ascending:true}).order('id',{ascending:true});
  const emptyRows={data:[] as any[],error:null,truncated:false};
  const [
    appointmentResult,timeResult,commissionResult,tipResult,overtimeResult
  ] = await Promise.all([
    fetchAllPages((from,to)=>apptQuery.range(from,to)),
    staffIds.length?fetchAllPages((from,to)=>db.from('staff_time_entries').select('id,staff_id,clock_in_at,clock_out_at,break_minutes').eq('salon_id',s.salonId).in('staff_id',staffIds).in('branch_id',branchId?[branchId]:s.branchIds).gte('clock_in_at',start).not('clock_out_at','is',null).order('clock_in_at',{ascending:true}).order('id',{ascending:true}).range(from,to)):Promise.resolve(emptyRows),
    staffIds.length?fetchAllPages((from,to)=>db.from('staff_commission_ledger').select('id,staff_id,commission_amount,status').eq('salon_id',s.salonId).in('staff_id',staffIds).in('branch_id',branchId?[branchId]:s.branchIds).gte('created_at',start).order('created_at',{ascending:true}).order('id',{ascending:true}).range(from,to)):Promise.resolve(emptyRows),
    staffIds.length?fetchAllPages((from,to)=>db.from('appointment_tips').select('id,staff_id,amount,status').eq('salon_id',s.salonId).in('staff_id',staffIds).gte('created_at',start).order('created_at',{ascending:true}).order('id',{ascending:true}).range(from,to)):Promise.resolve(emptyRows),
    staffIds.length?fetchAllPages((from,to)=>db.from('staff_overtime_requests').select('id,staff_id,requested_minutes,actual_minutes,status').eq('salon_id',s.salonId).in('staff_id',staffIds).gte('created_at',start).order('created_at',{ascending:true}).order('id',{ascending:true}).range(from,to)):Promise.resolve(emptyRows)
  ]);
  const appointments=appointmentResult.data??[];
  const timeEntries=timeResult.data??[];
  const commissions=commissionResult.data??[];
  const tips=tipResult.data??[];
  const overtime=overtimeResult.data??[];
  let reviewQuery=db.from('appointment_reviews').select('id,staff_id,rating,appointments!inner(branch_id)')
    .eq('salon_id',s.salonId).eq('status','published').gte('created_at',start).in('staff_id',staffIds);
  if(s.role==='staff') reviewQuery=reviewQuery.eq('appointments.branch_id',s.branchId);
  else if(branchId) reviewQuery=reviewQuery.eq('appointments.branch_id',branchId);
  else reviewQuery=reviewQuery.in('appointments.branch_id',s.branchIds);
  const reviewResult=staffIds.length?await fetchAllPages((from,to)=>reviewQuery.order('created_at',{ascending:true}).order('id',{ascending:true}).range(from,to)):emptyRows;
  const reviews=reviewResult.data??[];
  const results=[appointmentResult,timeResult,commissionResult,tipResult,overtimeResult,reviewResult];
  const dataError=results.find(result=>result.error)?.error;
  const truncated=results.some(result=>result.truncated);
  if(dataError||truncated){
    console.error('[performance] metric query failed or exceeded row cap:',dataError);
    return <><PageHeader title="Performance" /><p role="alert" className="card text-sm text-danger">{dataError?'Performance metrics could not be loaded. Refresh the page; if the problem continues, contact an administrator.':'This performance period exceeds the 10,000-row reporting limit. Narrow the branch or service filter before relying on these totals.'}</p></>;
  }
  const rows=visibleStaff.map((st:any)=>{
    const items=(appointments??[]).filter((a:any)=>a.staff_id===st.user_id);
    const completed=items.filter((a:any)=>a.status==='completed');
    const durations=completed.map(minutes).filter((x:any)=>x!==null) as number[];
    const avg=durations.length?durations.reduce((a,b)=>a+b,0)/durations.length:null;
    const clients=new Set(completed.map((a:any)=>a.customer_id)).size;
    const revenue=completed.reduce((t:number,a:any)=>t+a.price,0);
    const worked=(timeEntries??[]).filter((x:any)=>x.staff_id===st.user_id).reduce((t:number,x:any)=>t+Math.max(0,(new Date(x.clock_out_at).getTime()-new Date(x.clock_in_at).getTime())/3600000-x.break_minutes/60),0);
    const commission=(commissions??[]).filter((x:any)=>x.staff_id===st.user_id&&x.status!=='reversed').reduce((t:number,x:any)=>t+x.commission_amount,0);
    const tipTotal=(tips??[]).filter((x:any)=>x.staff_id===st.user_id&&x.status!=='reversed').reduce((t:number,x:any)=>t+x.amount,0);
    const overtimeRows=(overtime??[]).filter((x:any)=>x.staff_id===st.user_id);
    const staffReviews=(reviews??[]).filter((x:any)=>x.staff_id===st.user_id);
    const averageRating=staffReviews.length?staffReviews.reduce((t:number,x:any)=>t+x.rating,0)/staffReviews.length:null;
    const serviceStats=new Map<string,{id:string;name:string;standard:number;actual:number[];count:number}>();
    for(const a of completed){const key=a.service_id;const d=minutes(a);if(d===null)continue;const svc=Array.isArray(a.salon_services)?a.salon_services[0]:a.salon_services;const old=serviceStats.get(key)??{id:key,name:svc?.name??'Service',standard:svc?.duration_min??0,actual:[] as number[],count:0};old.actual.push(d);old.count++;serviceStats.set(key,old);}
    return {id:st.user_id,name:st.profiles?.full_name??'Stylist',averageRating,reviewCount:staffReviews.length,assigned:items.length,completed:completed.length,cancelled:items.filter((a:any)=>a.status==='cancelled').length,declined:items.filter((a:any)=>a.cancellation_source==='stylist').length,clients,revenue,avg,validDurations:durations.length,worked,commission,tipTotal,overtimeRows,serviceStats:[...serviceStats.values()]};
  });
  const totals=rows.reduce((t:any,r:any)=>({bookings:t.bookings+r.assigned,completed:t.completed+r.completed,clients:t.clients+r.clients,revenue:t.revenue+r.revenue}),{bookings:0,completed:0,clients:0,revenue:0});
  return <>
    <PageHeader title={s.role==='staff'?'My performance':'Team performance'} description="Current month · Nairobi time. Metrics use recorded appointment and time-entry data; duration averages include only completed services with both actual timestamps." />
    {s.role!=='staff' && <form method="get" className="card mb-5 flex flex-wrap items-end gap-3">
      <label className="text-sm">Branch<select name="branch" className="field mt-1" defaultValue={branchId}><option value="">All authorised branches</option>{(branches??[]).map((b:any)=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
      <label className="text-sm">Service<select name="service" className="field mt-1" defaultValue={serviceId}><option value="">All services</option>{(services??[]).filter((x:any)=>!branchId||!x.branch_id||x.branch_id===branchId).map((x:any)=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
      <button className="btn-ghost">Apply filters</button>
    </form>}
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <StatCard label="Appointments" value={totals.bookings} />
      <StatCard label="Completed" value={totals.completed} hint={totals.bookings? `${Math.round(totals.completed/totals.bookings*100)}% of appointments`:'No appointment sample'} />
      <StatCard label="Clients served" value={totals.clients} hint="Unique completed-appointment customers per stylist, summed" />
      <StatCard label="Completed service value" value={kes(totals.revenue)} />
    </div>
    {!rows.length?<p className="card mt-6 text-sm text-muted">No staff or appointments match these filters.</p>:<div className="mt-6 space-y-4">{rows.map((r:any)=><section key={r.id} className="card">
      <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="font-semibold">{r.name}</h2><p className="text-xs text-muted">{r.assigned} assigned · {r.completed} completed · {r.clients} clients served</p></div><div className="text-right"><p className="font-semibold">{kes(r.revenue)}</p><p className="text-xs text-muted">completed service value</p></div></div>
      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
        <div className="flex min-h-24 flex-col justify-between rounded-xl border border-line bg-panel p-3"><p className="text-lg font-semibold tabular-nums">{r.avg===null?'—':`${Math.round(r.avg)} min`}</p><p className="text-xs leading-5 text-muted">Average actual duration</p></div>
        <div className="flex min-h-24 flex-col justify-between rounded-xl border border-line bg-panel p-3"><p className="text-lg font-semibold tabular-nums">{r.worked.toFixed(1)} h</p><p className="text-xs leading-5 text-muted">Recorded paid hours</p></div>
        <div className="flex min-h-24 flex-col justify-between rounded-xl border border-line bg-panel p-3"><p className="text-lg font-semibold tabular-nums">{kes(r.commission)}</p><p className="text-xs leading-5 text-muted">Accrued commission</p></div>
        <div className="flex min-h-24 flex-col justify-between rounded-xl border border-line bg-panel p-3"><p className="text-lg font-semibold tabular-nums">{kes(r.tipTotal)}</p><p className="text-xs leading-5 text-muted">Recorded tips</p></div>
        <div className="flex min-h-24 flex-col justify-between rounded-xl border border-line bg-panel p-3"><p className="text-lg font-semibold tabular-nums">{r.averageRating===null?'—':r.averageRating.toFixed(2)+' / 5'}</p><p className="text-xs leading-5 text-muted">Published review rating</p></div>
      </div>
      <div className="mt-4 flex flex-wrap gap-4 text-xs text-muted"><span>{r.cancelled} cancelled</span><span>{r.declined} stylist declines</span><span>{r.overtimeRows.length} overtime requests</span><span>{r.overtimeRows.filter((x:any)=>x.status==='pending').length} awaiting approval</span></div>
      {r.serviceStats.length>0&&<div className="mt-4 overflow-x-auto"><p className="label">Service-specific duration (completed only)</p><table className="w-full text-left text-sm"><thead><tr className="border-b border-line text-muted"><th className="py-2">Service</th><th>Standard</th><th>Average actual</th><th>Sample</th></tr></thead><tbody>{r.serviceStats.map((x:any)=><tr key={x.name} className="border-b border-line last:border-0"><td className="py-2"><Link className="font-medium underline underline-offset-2" href={`/app/${s.role}/history?service=${x.id}&staff=${r.id}${s.role!=='staff'? `&branch=${branchId}`:''}`}>{x.name}</Link></td><td>{x.standard} min</td><td>{Math.round(x.actual.reduce((a:number,b:number)=>a+b,0)/x.actual.length)} min</td><td>{x.count}</td></tr>)}</tbody></table></div>}
    </section>)}</div>}
    <p className="mt-5 text-xs text-muted">Interpretation note: this page does not calculate customer ratings or a quality score because the current verified-review dataset is not yet implemented. Do not use raw speed or revenue alone for staff ranking or disciplinary decisions.</p>
  </>;
}
