import { requireRole } from '@/lib/session';
import { admin } from '@/lib/supabase/admin';
import { PageHeader } from '@/components/ui/page-header';
import { ReceptionShiftHandover } from '@/components/reception-shift-handover';

export const dynamic = 'force-dynamic';

export default async function ReceptionHandoverPage({searchParams}:{searchParams:Promise<{branch?:string}>}) {
  const s=await requireRole(['receptionist','manager','admin']);
  const sp=await searchParams;
  const db=admin();
  const {data:branches,error:branchError}=await db.from('salon_branches')
    .select('id,name').eq('salon_id',s.salonId).eq('active',true).in('id',s.branchIds).order('name');
  if(branchError) {
    console.error('[reception-handover] branches failed:',branchError.message);
    return <><PageHeader title="Reception shift handover"/><p role="alert" className="card text-sm text-danger">Could not load authorized branches.</p></>;
  }
  const branchId=sp.branch&&s.branchIds.includes(sp.branch)?sp.branch:(branches??[]).some(b=>b.id===s.branchId)?s.branchId:(branches??[])[0]?.id;
  const branch=(branches??[]).find(b=>b.id===branchId);
  if(!branch)return <><PageHeader title="Reception shift handover"/><p className="card text-sm text-muted">No active branch is assigned to your account.</p></>;
  const {data:rows,error}=await db.from('reception_shift_handovers')
    .select('id,created_by,handover_to,notes,open_queue_count,pending_appointment_count,cash_variance,created_at,acknowledged_by,acknowledged_at')
    .eq('salon_id',s.salonId).eq('branch_id',branch.id).order('created_at',{ascending:false}).limit(15);
  if(error) {
    console.error('[reception-handover] history failed:',error.message);
    return <><PageHeader title="Reception shift handover"/><p role="alert" className="card text-sm text-danger">Handover history could not be loaded. Confirm the database migration is applied.</p></>;
  }
  return <>
    <PageHeader title="Reception shift handover" description="Leave a traceable record of outstanding customer, appointment and cash matters before changing shifts."/>
    {(branches??[]).length>1&&<form method="get" className="mb-4 flex flex-wrap items-end gap-2">
      <label className="text-sm">Branch<select className="field mt-1" name="branch" defaultValue={branch.id}>
        {(branches??[]).map(b=><option key={b.id} value={b.id}>{b.name}</option>)}
      </select></label>
      <button className="btn-ghost">Switch branch</button>
    </form>}
    <ReceptionShiftHandover branchId={branch.id} branchName={branch.name} currentUserId={s.userId} initialRows={rows??[]}/>
  </>;
}
