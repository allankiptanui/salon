import {requireRole} from '@/lib/session';
import {admin} from '@/lib/supabase/admin';
import {PageHeader} from '@/components/ui/page-header';
import {StaffTransferReview} from '@/components/staff-transfer-manager';

export const dynamic='force-dynamic';

export default async function StaffTransfersPage(){
  const s=await requireRole(['admin']);
  const db=admin();
  const {data:requests,error}=await db.from('staff_transfer_requests')
    .select('id,staff_id,source_branch_id,target_branch_id,effective_date,reason,status,review_note,created_at,staff_profiles!staff_transfer_requests_staff_id_fkey(profiles!staff_profiles_user_id_fkey(full_name,email)),source:salon_branches!staff_transfer_requests_source_branch_id_fkey(name),target:salon_branches!staff_transfer_requests_target_branch_id_fkey(name)')
    .eq('salon_id',s.salonId).order('created_at',{ascending:false}).limit(200);
  if(error){
    console.error('[staff-transfers]',error.message);
    return <><PageHeader title="Staff transfers"/><p role="alert" className="card text-sm text-danger">Transfer requests could not be loaded. Refresh or contact support.</p></>;
  }
  const pending=(requests??[]).filter((x:any)=>x.status==='pending');
  const history=(requests??[]).filter((x:any)=>x.status!=='pending');
  return <>
    <PageHeader title="Staff transfer approvals" description="Review permanent branch transfers submitted by managers. Approval updates the stylist’s active branch and moves their weekly working hours."/>
    <section className="mt-6 space-y-3"><div className="flex items-center justify-between"><h2 className="label">Awaiting approval</h2><span className="text-sm text-muted">{pending.length} pending</span></div><StaffTransferReview requests={pending as any[]}/></section>
    <section className="mt-8 space-y-3"><h2 className="label">Decision history</h2><StaffTransferReview requests={history as any[]}/></section>
  </>;
}
