import { redirect } from 'next/navigation';
import { requireRole } from '@/lib/session';
import { admin } from '@/lib/supabase/admin';
import { PageHeader } from '@/components/ui/page-header';
import { QueryErrorState } from '@/components/ui/query-error-state';
import { StaffQueue } from '@/components/staff-queue';
import { nairobiToday } from '@/lib/salon/dates';

type QueueEntryRow = {
  id: string; branch_id: string; queue_date: string; queue_number: number; customer_name: string;
  recipient_name: string; phone_e164: string; service_id: string; recipient_age: number;
  price_snapshot: number; currency: string; status: string; checked_in_at: string;
  salon_branches: { name: string } | { name: string }[] | null; salon_services: { name: string } | { name: string }[] | null;
};
type StaffProfileRow = { user_id: string; branch_id: string; profiles: { full_name: string | null } | { full_name: string | null }[] | null };
type StaffServiceRow = { staff_id: string; service_id: string };
type QueueOfferRow = { queue_entry_id: string; staff_id: string; starts_at: string; ends_at: string; expires_at: string };
type OfferStaffRow = { id: string; full_name: string | null };
type QueuePositionRow = { queue_entry_id: string; queue_position: number | string };
type BranchRow = { id: string; name: string };

function firstRelation<T>(value: T | T[] | null | undefined): T | null {
  return Array.isArray(value) ? value[0] ?? null : value ?? null;
}

export const dynamic = 'force-dynamic';

export default async function QueuePage({ searchParams }: { searchParams: Promise<{ branch?: string; page?: string }> }) {
  const s = await requireRole(['receptionist','manager','admin']);
  const sp = await searchParams;
  const branchId = sp.branch && s.branchIds.includes(sp.branch) ? sp.branch : null;
  const pageNumber = Math.max(1, Number.parseInt(sp.page ?? '1', 10) || 1);
  const pageSize = 50;
  const db = admin();
  const expiryBranches: (string | null)[] = branchId ? [branchId] : s.role === 'admin' ? [null] : s.branchIds;
  for (const expiryBranch of expiryBranches) {
    const { error: expiryError } = await db.rpc('expire_walkin_appointment_offers', { p_salon: s.salonId, p_branch: expiryBranch });
    if (expiryError) console.error('[queue-page] offer expiry failed:', expiryError.message);
  }
  let query = db.from('walk_in_queue_entries')
    .select('id,branch_id,queue_date,queue_number,customer_name,recipient_name,phone_e164,service_id,recipient_age,price_snapshot,currency,status,checked_in_at,salon_branches!walk_in_queue_branch_salon_fk(name),salon_services!walk_in_queue_service_fk(name)', { count: 'exact' })
    .eq('salon_id', s.salonId).eq('queue_date', nairobiToday()).in('status', ['waiting','called','offered'])
    .order('queue_date', { ascending: true }).order('queue_number', { ascending: true })
    .range((pageNumber - 1) * pageSize, pageNumber * pageSize - 1);
  if (branchId) query = query.eq('branch_id', branchId);
  else if (s.role !== 'admin') query = query.in('branch_id', s.branchIds);
  const [{ data, error, count }, { data: branches, error: branchError }, { data: staffRows, error: staffError }, { data: memberships, error: membershipError }] = await Promise.all([
    query,
    db.from('salon_branches').select('id,name').eq('salon_id', s.salonId).eq('active', true).in('id', s.branchIds).order('name'),
    db.from('staff_profiles').select('user_id,branch_id,profiles!staff_profiles_user_id_fkey(full_name)').eq('salon_id',s.salonId).eq('active',true).in('branch_id',s.branchIds),
    db.from('salon_memberships').select('user_id').eq('salon_id',s.salonId).eq('role','staff').eq('active',true)
  ]);
  if (error || branchError || staffError || membershipError) {
    console.error('[queue-page] query failed:', error?.message, branchError?.message,staffError?.message,membershipError?.message);
    return <><PageHeader title="Walk-in queue"/><QueryErrorState title="Queue unavailable" message="The queue could not be loaded. Retry, or contact an administrator if the problem continues." /></>;
  }
  const activeStaffIds=new Set((memberships??[]).map((row)=>row.user_id));
  const activeStaffRows=((staffRows??[]) as StaffProfileRow[]).filter((row)=>activeStaffIds.has(row.user_id));
  const staffIds=activeStaffRows.map((row)=>row.user_id);
  const {data:serviceLinks,error:serviceLinkError}=staffIds.length?await db.from('staff_services').select('staff_id,service_id').eq('salon_id',s.salonId).in('staff_id',staffIds):{data:[] as StaffServiceRow[],error:null};
  if(serviceLinkError)console.error('[queue-page] stylist service lookup failed:',serviceLinkError.message);
  const typedServiceLinks=(serviceLinks??[]) as StaffServiceRow[];
  const stylists=activeStaffRows.map((row)=>({id:row.user_id,name:firstRelation(row.profiles)?.full_name??'Stylist',branchId:row.branch_id,serviceIds:typedServiceLinks.filter((link)=>link.staff_id===row.user_id).map((link)=>link.service_id)}));
  const totalPages=Math.max(1,Math.ceil((count??0)/pageSize));
  if(pageNumber>totalPages){
    const params=new URLSearchParams();
    if(branchId)params.set('branch',branchId);
    params.set('page',String(totalPages));
    redirect(`/app/${s.role}/queue?${params.toString()}`);
  }
  const queueRows=(data??[]) as QueueEntryRow[];
  const queueEntryIds=queueRows.map((entry)=>entry.id);
  const {data:activeOffers,error:offerError}=queueEntryIds.length
    ? await db.from('appointment_slot_holds')
        .select('queue_entry_id,staff_id,starts_at,ends_at,expires_at')
        .eq('salon_id',s.salonId).eq('status','held').gt('expires_at',new Date().toISOString())
        .in('queue_entry_id',queueEntryIds)
    : {data:[] as QueueOfferRow[],error:null};
  if(offerError)console.error('[queue-page] active offer lookup failed:',offerError.message);
  const typedOffers=(activeOffers??[]) as QueueOfferRow[];
  const offerStaffIds=[...new Set(typedOffers.map((offer)=>offer.staff_id))];
  const {data:offerStaff,error:offerStaffError}=offerStaffIds.length
    ? await db.from('profiles').select('id,full_name').in('id',offerStaffIds)
    : {data:[] as OfferStaffRow[],error:null};
  if(offerStaffError)console.error('[queue-page] offer stylist lookup failed:',offerStaffError.message);
  const offerByEntry=new Map(typedOffers.map((offer)=>[offer.queue_entry_id,{
    staffName:((offerStaff??[]) as OfferStaffRow[]).find((person)=>person.id===offer.staff_id)?.full_name??'Assigned stylist',
    startsAt:offer.starts_at,endsAt:offer.ends_at,expiresAt:offer.expires_at
  }] as const));
  const waitingRows=queueRows.filter((entry)=>entry.status==='waiting');
  let positionByEntry=new Map<string,number|null>();
  if(waitingRows.length){
    const {data:positionRows,error:positionError}=await db.rpc('get_walkin_queue_positions',{
      p_salon:s.salonId,p_queue_entry_ids:waitingRows.map((entry)=>entry.id)
    });
    if(positionError){
      console.error('[queue-page] optimized queue position lookup failed:',positionError.message);
      const fallback=await Promise.all(waitingRows.map(async(entry)=>{
        const result=await db.from('walk_in_queue_entries').select('id',{count:'exact',head:true})
          .eq('salon_id',s.salonId).eq('branch_id',entry.branch_id).eq('queue_date',entry.queue_date)
          .eq('status','waiting').lte('queue_number',entry.queue_number);
        if(result.error)console.error('[queue-page] fallback queue position lookup failed:',result.error.message);
        return [entry.id,result.error?null:(result.count??0)] as const;
      }));
      positionByEntry=new Map(fallback);
    }else{
      positionByEntry=new Map(((positionRows??[]) as QueuePositionRow[]).map((row)=>[row.queue_entry_id,Number(row.queue_position)] as const));
    }
  }
  const entries = queueRows.map((entry) => {
    const position = entry.status==='waiting' ? positionByEntry.get(entry.id) ?? null : null;
    return ({
    id: entry.id, branchId: entry.branch_id, branch: firstRelation(entry.salon_branches)?.name ?? 'Branch',
    queueNumber: `W-${String(entry.queue_number).padStart(3,'0')}`,
    customerName: entry.customer_name, recipientName: entry.recipient_name, phone: entry.phone_e164,
    service: firstRelation(entry.salon_services)?.name ?? 'Service', age: entry.recipient_age,
    price: entry.price_snapshot, currency: entry.currency, status: entry.status,
    serviceId: entry.service_id, checkedInAt: entry.checked_in_at, position, offer: offerByEntry.get(entry.id) ?? null
    });
  });
  return <>
    <PageHeader title="Walk-in queue" description="Live QR arrivals for your authorized branches. The queue refreshes automatically every 15 seconds."/>
    {(branches ?? []).length > 1 && <form method="get" className="mb-4 flex flex-wrap items-end gap-2">
      <label className="text-sm">Branch<select className="field mt-1" name="branch" defaultValue={branchId ?? ''}>
        <option value="">All authorized branches</option>{((branches ?? []) as BranchRow[]).map((branch)=><option key={branch.id} value={branch.id}>{branch.name}</option>)}
      </select></label>
      <button className="btn-ghost">Apply</button>
    </form>}
    {serviceLinkError&&<p role="alert" className="mb-3 rounded-xl border border-danger/30 p-3 text-sm text-danger">Stylist service assignments could not be loaded. Appointment offers are disabled until the service data is available.</p>}
    <StaffQueue entries={entries} stylists={stylists} role={s.role} page={pageNumber} pageCount={Math.max(1,Math.ceil((count??0)/pageSize))} branchId={branchId}/>
  </>;
}
