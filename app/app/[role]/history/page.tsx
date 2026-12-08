import Link from 'next/link';
import { requireRole } from '@/lib/session';
import { admin } from '@/lib/supabase/admin';
import { fmtDateTime } from '@/lib/salon/dates';
import { kes } from '@/lib/salon/format';
import { PageHeader } from '@/components/ui/page-header';
import { Pagination } from '@/components/ui/pagination';

export const dynamic = 'force-dynamic';
const PAGE_SIZE = 25;
const minutes = (a: any) => a.service_started_at && a.service_ended_at
  ? Math.max(0, Math.round((new Date(a.service_ended_at).getTime() - new Date(a.service_started_at).getTime()) / 60000))
  : null;

export default async function History({ searchParams }: { searchParams: Promise<{ page?: string; branch?: string; service?: string; staff?: string; status?: string }> }) {
  const s = await requireRole(['staff','manager','admin']);
  const sp = await searchParams;
  const page = Math.max(1, Math.min(10000, Number(sp.page) || 1));
  const branchId = s.role === 'staff' ? s.branchId : (sp.branch !== undefined ? (sp.branch && s.branchIds.includes(sp.branch) ? sp.branch : '') : s.role === 'manager' ? s.branchId : '');
  const serviceId = sp.service ?? '';
  const staffId = s.role === 'staff' ? s.userId : (sp.staff ?? '');
  const status = ['completed','no_show','cancelled'].includes(sp.status ?? '') ? sp.status! : '';
  const db = admin();

  const [{ data: branches, error: branchError }, { data: services, error: serviceError }, { data: staffRows, error: staffError }] = await Promise.all([
    db.from('salon_branches').select('id,name').eq('salon_id',s.salonId).in('id',s.branchIds).eq('active',true).order('name'),
    db.from('salon_services').select('id,name,branch_id').eq('salon_id',s.salonId).is('deleted_at',null).order('name'),
    db.from('staff_profiles').select('user_id,branch_id,profiles!staff_profiles_user_id_fkey(full_name)').eq('salon_id',s.salonId).eq('active',true).in('branch_id',branchId?[branchId]:s.branchIds)
  ]);
  if (branchError || serviceError || staffError) {
    console.error('[service-history] filter lookup failed:',branchError?.message,serviceError?.message,staffError?.message);
    return <><PageHeader title="Service history" /><p role="alert" className="card text-sm text-danger">Service history filters could not be loaded. Refresh and try again.</p></>;
  }

  let query = db.from('appointments')
    .select('id,branch_id,staff_id,customer_id,service_id,starts_at,ends_at,status,price,service_started_at,service_ended_at,cancellation_source,salon_services!appointments_service_id_fkey(name,duration_min),staff_profiles!appointments_staff_id_fkey(profiles!staff_profiles_user_id_fkey(full_name)),profiles!customer_id(full_name)',{count:'exact'})
    .eq('salon_id',s.salonId)
    .in('status',['completed','no_show','cancelled']);
  if (s.role === 'staff') query = query.eq('staff_id',s.userId).eq('branch_id',s.branchId);
  else {
    query = branchId ? query.eq('branch_id',branchId) : query.in('branch_id',s.branchIds);
    if (staffId) query = query.eq('staff_id',staffId);
  }
  if (serviceId) query = query.eq('service_id',serviceId);
  if (status) query = query.eq('status',status);
  const {data,error,count} = await query.order('starts_at',{ascending:false}).order('id',{ascending:false}).range((page-1)*PAGE_SIZE,page*PAGE_SIZE-1);
  if (error) {
    console.error('[service-history] appointment query failed:',error.message);
    return <><PageHeader title="Service history" /><p role="alert" className="card text-sm text-danger">Service history could not be loaded. Refresh and try again.</p></>;
  }
  const rows = data ?? [];
  const pages = Math.max(1,Math.ceil((count??0)/PAGE_SIZE));
  const completed = rows.filter((a:any)=>a.status==='completed');
  const serviceGroups = new Map<string,{name:string;count:number;duration:number[];value:number}>();
  for (const a of completed) {
    const service = Array.isArray(a.salon_services) ? a.salon_services[0] : a.salon_services;
    const group: {name:string;count:number;duration:number[];value:number} = serviceGroups.get(a.service_id) ?? {name:service?.name??'Service',count:0,duration:[],value:0};
    group.count++;
    group.value += Number(a.price??0);
    const duration=minutes(a);
    if(duration!==null) group.duration.push(duration);
    serviceGroups.set(a.service_id,group);
  }
  const uniqueStaff=[...new Map((staffRows??[]).map((st:any)=>[st.user_id,st])).values()];
  const historyHref=(nextPage:number)=>`/app/${s.role}/history?page=${nextPage}${s.role!=='staff'?`&branch=${branchId}`:''}${serviceId?`&service=${serviceId}`:''}${staffId&&s.role!=='staff'?`&staff=${staffId}`:''}${status?`&status=${status}`:''}`;
  return <>
    <PageHeader title={s.role==='staff'?'My service history':'Team service history'} description="Completed, cancelled and no-show appointments. Actual duration is shown only when both service timestamps were recorded." />
    {s.role!=='staff'&&<form method="get" className="card mb-5 flex flex-wrap items-end gap-3">
      <label className="text-sm">Branch<select name="branch" className="field mt-1" defaultValue={branchId}><option value="">All authorised branches</option>{(branches??[]).map((b:any)=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
      <label className="text-sm">Stylist<select name="staff" className="field mt-1" defaultValue={staffId}><option value="">All stylists</option>{uniqueStaff.map((st:any)=><option key={st.user_id} value={st.user_id}>{st.profiles?.full_name??'Stylist'}</option>)}</select></label>
      <label className="text-sm">Service<select name="service" className="field mt-1" defaultValue={serviceId}><option value="">All services</option>{(services??[]).filter((x:any)=>!branchId||!x.branch_id||x.branch_id===branchId).map((x:any)=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
      <label className="text-sm">Outcome<select name="status" className="field mt-1" defaultValue={status}><option value="">All outcomes</option><option value="completed">Completed</option><option value="cancelled">Cancelled</option><option value="no_show">No-show</option></select></label>
      <button className="btn-ghost">Apply filters</button>
    </form>}
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      <div className="card"><p className="text-2xl font-semibold">{count??0}</p><p className="text-xs text-muted">Matching records</p></div>
      <div className="card"><p className="text-2xl font-semibold">{completed.length}</p><p className="text-xs text-muted">Completed on this page</p></div>
      <div className="card"><p className="text-2xl font-semibold">{completed.filter((a:any)=>minutes(a)!==null).length}</p><p className="text-xs text-muted">With actual duration</p></div>
      <div className="card"><p className="text-2xl font-semibold">{kes(completed.reduce((t:number,a:any)=>t+Number(a.price??0),0))}</p><p className="text-xs text-muted">Completed value on this page</p></div>
    </div>
    {serviceGroups.size>0&&<section className="card mt-6"><h2 className="font-semibold">Completed services on this page</h2><p className="mt-1 text-xs text-muted">Use a service row to inspect its underlying appointment history.</p><div className="mt-3 overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr className="border-b border-line text-muted"><th className="py-2">Service</th><th>Completed</th><th>Avg. actual</th><th>Service value</th></tr></thead><tbody>{[...serviceGroups.entries()].map(([id,g])=><tr key={id} className="border-b border-line last:border-0"><td className="py-2"><Link className="font-medium underline underline-offset-2" href={`/app/${s.role}/history?service=${id}${branchId&&s.role!=='staff'?`&branch=${branchId}`:''}${staffId&&s.role!=='staff'?`&staff=${staffId}`:''}`}>{g.name}</Link></td><td>{g.count}</td><td>{g.duration.length?Math.round(g.duration.reduce((a,b)=>a+b,0)/g.duration.length)+' min':'—'}</td><td>{kes(g.value)}</td></tr>)}</tbody></table></div></section>}
    {!rows.length?<p className="card mt-6 text-sm text-muted">No service history matches these filters.</p>:<section className="mt-6"><h2 className="label mb-3">Appointment records</h2><ul className="space-y-2">{rows.map((a:any)=>{
      const service=Array.isArray(a.salon_services)?a.salon_services[0]:a.salon_services;
      const stylist=Array.isArray(a.staff_profiles)?a.staff_profiles[0]:a.staff_profiles;
      const customer=Array.isArray(a.profiles)?a.profiles[0]:a.profiles;
      const duration=minutes(a);
      return <li key={a.id} className="card flex flex-wrap items-center justify-between gap-3"><div className="min-w-0"><p className="font-medium">{service?.name??'Service'} · {customer?.full_name??'Customer'}</p><p className="mt-1 text-sm text-muted">{fmtDateTime(a.starts_at)} · {stylist?.profiles?.full_name??'Stylist'}</p><p className="text-xs text-muted">Ref #{a.id.slice(0,8).toUpperCase()} · {duration===null?'Actual duration not recorded':`Actual duration ${duration} min`}{service?.duration_min? ` · Standard ${service.duration_min} min`:''}</p></div><div className="text-right text-sm"><p className="font-medium">{kes(Number(a.price??0))}</p><p className="capitalize text-muted">{a.status.replace('_',' ')}{a.cancellation_source==='stylist'?' · stylist declined':''}</p></div></li>;
    })}</ul></section>}
    <Pagination page={page} pages={pages} href={historyHref} />
  </>;
}
