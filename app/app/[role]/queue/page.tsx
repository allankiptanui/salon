import { requireRole } from '@/lib/session';
import { admin } from '@/lib/supabase/admin';
import { PageHeader } from '@/components/ui/page-header';
import { StaffQueue } from '@/components/staff-queue';

export const dynamic = 'force-dynamic';

export default async function QueuePage({ searchParams }: { searchParams: Promise<{ branch?: string }> }) {
  const s = await requireRole(['receptionist','manager','admin']);
  const sp = await searchParams;
  const branchId = sp.branch && s.branchIds.includes(sp.branch) ? sp.branch : null;
  const db = admin();
  const expiryBranches: (string | null)[] = branchId ? [branchId] : s.role === 'admin' ? [null] : s.branchIds;
  for (const expiryBranch of expiryBranches) {
    const { error: expiryError } = await db.rpc('expire_walkin_appointment_offers', { p_salon: s.salonId, p_branch: expiryBranch });
    if (expiryError) console.error('[queue-page] offer expiry failed:', expiryError.message);
  }
  let query = db.from('walk_in_queue_entries')
    .select('id,branch_id,queue_date,queue_number,customer_name,recipient_name,phone_e164,service_id,recipient_age,price_snapshot,currency,status,checked_in_at,salon_branches!walk_in_queue_branch_salon_fk(name),salon_services!walk_in_queue_service_fk(name)')
    .eq('salon_id', s.salonId).in('status', ['waiting','called','offered'])
    .order('checked_in_at', { ascending: true }).limit(200);
  if (branchId) query = query.eq('branch_id', branchId);
  else if (s.role !== 'admin') query = query.in('branch_id', s.branchIds);
  const [{ data, error }, { data: branches, error: branchError }, { data: staffRows, error: staffError }] = await Promise.all([
    query,
    db.from('salon_branches').select('id,name').eq('salon_id', s.salonId).eq('active', true).in('id', s.branchIds).order('name'),
    db.from('staff_profiles').select('user_id,branch_id,profiles!staff_profiles_user_id_fkey(full_name)').eq('salon_id',s.salonId).eq('active',true).in('branch_id',s.branchIds)
  ]);
  if (error || branchError || staffError) {
    console.error('[queue-page] query failed:', error?.message, branchError?.message,staffError?.message);
    return <><PageHeader title="Walk-in queue"/><p role="alert" className="card text-sm text-danger">Could not load the queue. Refresh or contact an administrator.</p></>;
  }
  const staffIds=(staffRows??[]).map((row:any)=>row.user_id);
  const {data:serviceLinks,error:serviceLinkError}=staffIds.length?await db.from('staff_services').select('staff_id,service_id').eq('salon_id',s.salonId).in('staff_id',staffIds):{data:[] as any[],error:null};
  if(serviceLinkError)console.error('[queue-page] stylist service lookup failed:',serviceLinkError.message);
  const stylists=(staffRows??[]).map((row:any)=>({id:row.user_id,name:row.profiles?.full_name??'Stylist',branchId:row.branch_id,serviceIds:(serviceLinks??[]).filter((link:any)=>link.staff_id===row.user_id).map((link:any)=>link.service_id)}));
  const positionByBranchDay = new Map<string, number>();\n  const entries = (data ?? []).map((entry: any) => {\n    const positionKey = `${entry.branch_id}:${entry.queue_date}`;\n    const position = (positionByBranchDay.get(positionKey) ?? 0) + 1;\n    positionByBranchDay.set(positionKey, position);\n    return ({
    id: entry.id, branchId: entry.branch_id, branch: entry.salon_branches?.name ?? 'Branch',
    queueNumber: `W-${String(entry.queue_number).padStart(3,'0')}`,
    customerName: entry.customer_name, recipientName: entry.recipient_name, phone: entry.phone_e164,
    service: entry.salon_services?.name ?? 'Service', age: entry.recipient_age,
    price: entry.price_snapshot, currency: entry.currency, status: entry.status,
    serviceId: entry.service_id, checkedInAt: entry.checked_in_at, position: index + 1
  }));
  return <>
    <PageHeader title="Walk-in queue" description="Live QR arrivals for your authorized branches. Refresh to load the latest queue."/>
    {(branches ?? []).length > 1 && <form method="get" className="mb-4 flex flex-wrap items-end gap-2">
      <label className="text-sm">Branch<select className="field mt-1" name="branch" defaultValue={branchId ?? ''}>
        <option value="">All authorized branches</option>{(branches ?? []).map((branch: any)=><option key={branch.id} value={branch.id}>{branch.name}</option>)}
      </select></label>
      <button className="btn-ghost">Apply</button>
    </form>}
    <StaffQueue entries={entries} stylists={stylists}/>
  </>;
}
