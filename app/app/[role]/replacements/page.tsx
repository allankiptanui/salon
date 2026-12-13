import { requireRole } from '@/lib/session';
import { admin } from '@/lib/supabase/admin';
import { PageHeader } from '@/components/ui/page-header';
import { ReplacementQueue } from '@/components/replacement-queue';

export const dynamic = 'force-dynamic';

export default async function ReplacementsPage() {
  const s = await requireRole(['customer','staff','receptionist','manager','admin']);
  const db = admin();
  let myAppointments: any[] = [];
  if (s.role === 'staff') {
    const { data, error } = await db.from('appointments').select('id,starts_at,status,service_id')
      .eq('salon_id',s.salonId).eq('staff_id',s.userId).in('status',['pending','confirmed'])
      .gt('starts_at',new Date().toISOString()).order('starts_at',{ascending:true}).limit(30);
    if (error) throw new Error('stylist_appointments_unavailable');
    const serviceIds=[...new Set((data??[]).map((a:any)=>a.service_id))];
    const {data:services}=serviceIds.length?await db.from('salon_services').select('id,name').in('id',serviceIds):{data:[]};
    const names=new Map((services??[]).map((x:any)=>[x.id,x.name]));
    myAppointments=(data??[]).map((a:any)=>({...a,service_name:names.get(a.service_id)??'Service'}));
  }
  let appointmentIds: string[] = [];
  if (s.role === 'customer') {
    const { data, error } = await db.from('appointments').select('id').eq('salon_id',s.salonId).eq('customer_id',s.userId);
    if (error) throw new Error('replacement_appointments_unavailable');
    appointmentIds = (data??[]).map((x:any)=>x.id);
  }
  let q = db.from('appointment_replacement_requests')
    .select('id,appointment_id,branch_id,original_staff_id,proposed_staff_id,requested_by,stylist_reason,customer_status,manager_status,created_at')
    .eq('salon_id',s.salonId);
  if (s.role === 'customer') q = appointmentIds.length ? q.in('appointment_id',appointmentIds) : q.eq('appointment_id','00000000-0000-0000-0000-000000000000');
  else if (s.role === 'staff') q = q.eq('original_staff_id',s.userId);
  else q = q.in('branch_id',s.branchIds);
  const { data: requests, error } = await q.order('created_at',{ascending:false}).limit(100);
  if (error) throw new Error('replacement_queue_unavailable');
  const rows = requests??[];
  const appointmentIdsForRows = [...new Set(rows.map((r:any)=>r.appointment_id))];
  const staffIds = [...new Set(rows.flatMap((r:any)=>[r.original_staff_id,r.proposed_staff_id].filter(Boolean)))];
  const [{data:appointments},{data:people},{data:branches}] = await Promise.all([
    appointmentIdsForRows.length ? db.from('appointments').select('id,starts_at,service_id,customer_id,status').in('id',appointmentIdsForRows).eq('salon_id',s.salonId) : Promise.resolve({data:[]}),
    staffIds.length ? db.from('profiles').select('id,full_name').in('id',staffIds) : Promise.resolve({data:[]}),
    db.from('salon_branches').select('id,name').eq('salon_id',s.salonId).in('id',s.branchIds)
  ]);
  const serviceIds=[...new Set((appointments??[]).map((a:any)=>a.service_id))];
  const {data:services}=serviceIds.length?await db.from('salon_services').select('id,name').in('id',serviceIds):{data:[]};
  const candidateQuery=await db.from('staff_profiles').select('user_id,branch_id,profiles!staff_profiles_user_id_fkey(full_name)')
    .eq('salon_id',s.salonId).eq('active',true).in('branch_id',s.branchIds);
  const appointmentMap=new Map((appointments??[]).map((a:any)=>[a.id,a]));
  const peopleMap=new Map((people??[]).map((p:any)=>[p.id,p.full_name]));
  const serviceMap=new Map((services??[]).map((x:any)=>[x.id,x.name]));
  const branchMap=new Map((branches??[]).map((x:any)=>[x.id,x.name]));
  const view=rows.map((r:any)=>{const a:any=appointmentMap.get(r.appointment_id);return {...r,
    appointment_start:a?.starts_at??null,appointment_status:a?.status??'unknown',
    service_name:serviceMap.get(a?.service_id)??'Service',
    branch_name:branchMap.get(r.branch_id)??'Branch',
    original_staff_name:peopleMap.get(r.original_staff_id)??'Original stylist',
    proposed_staff_name:peopleMap.get(r.proposed_staff_id)??null
  };});
  const candidates=(candidateQuery.data??[]).map((x:any)=>({id:x.user_id,name:x.profiles?.full_name??'Stylist',branchId:x.branch_id}));
  return <>
    <PageHeader title="Appointment replacements" description={s.role==='customer'?'Review proposed stylist changes. Your existing appointment stays unchanged unless you consent and management approves.':'Review stylist replacement requests, customer consent and manager decisions.'}/>
    <div className="mt-6"><ReplacementQueue role={s.role as 'customer'|'staff'|'receptionist'|'manager'|'admin'} rows={view} candidates={candidates} myAppointments={myAppointments}/></div>
  </>;
}
