import { requireRole } from '@/lib/session';
import { admin } from '@/lib/supabase/admin';
import { PageHeader } from '@/components/ui/page-header';
import { ManagerRequests } from '@/components/manager-requests';

export const dynamic = 'force-dynamic';

export default async function RequestsPage() {
  const s = await requireRole(['manager','admin']);
  const db = admin();
  let branchQuery = db.from('salon_branches').select('id,name,code')
    .eq('salon_id',s.salonId).eq('active',true);
  if (s.role === 'manager') branchQuery = branchQuery.in('id',s.branchIds);
  let requestQuery = db.from('manager_requests')
    .select('id,origin_branch_id,request_type,priority,title,description,status,response,created_at,salon_branches!manager_requests_branch_fk(name,code)')
    .eq('salon_id',s.salonId);
  if (s.role === 'manager') requestQuery = requestQuery.eq('submitted_by',s.userId).in('origin_branch_id',s.branchIds);
  const [{data:branches,error:branchError},{data:requests,error:requestError}] = await Promise.all([
    branchQuery.order('name'), requestQuery.order('created_at',{ascending:false}).limit(200)
  ]);
  if (branchError || requestError) {
    console.error('[manager-requests-page]',branchError?.message,requestError?.message);
    return <p role="alert" className="card text-sm text-danger">Could not load manager requests. Refresh or contact an administrator.</p>;
  }
  return <>
    <PageHeader title={s.role === 'admin' ? 'Manager requests' : 'Requests'} description={s.role === 'admin' ? 'Review, assign and track requests submitted by branch managers.' : 'Submit requests and follow their progress with the admin team.'}/>
    <div className="mt-6"><ManagerRequests requests={(requests ?? []) as any[]} branches={branches ?? []} canManage={s.role === 'admin'}/></div>
  </>;
}
