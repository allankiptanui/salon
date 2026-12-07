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
    .select('id,origin_branch_id,request_type,priority,title,description,status,response,assigned_admin_id,incident_category,incident_occurred_at,resolution_summary,resolved_at,updated_at,created_at,salon_branches!manager_requests_branch_fk(name,code)')
    .eq('salon_id',s.salonId);
  if (s.role === 'manager') requestQuery = requestQuery.eq('submitted_by',s.userId).in('origin_branch_id',s.branchIds);
  const [{data:branches,error:branchError},{data:requests,error:requestError}] = await Promise.all([
    branchQuery.order('name'), requestQuery.order('created_at',{ascending:false}).limit(200)
  ]);
  if (branchError || requestError) {
    console.error('[manager-requests-page]',branchError?.message,requestError?.message);
    return <p role="alert" className="card text-sm text-danger">Could not load requests. Refresh or contact an administrator.</p>;
  }
  let admins: {id:string;full_name:string|null;email:string|null}[] = [];
  if (s.role === 'admin') {
    const {data:members,error:memberError} = await db.from('salon_memberships')
      .select('user_id').eq('salon_id',s.salonId).in('role',['admin','owner']).eq('active',true);
    if (memberError) console.error('[manager-requests-admins]',memberError.message);
    const ids = [...new Set((members ?? []).map(m=>m.user_id))];
    if (ids.length) {
      const {data:profiles,error:profileError} = await db.from('profiles')
        .select('id,full_name,email').in('id',ids).is('suspended_at',null).is('deleted_at',null).order('full_name');
      if (profileError) console.error('[manager-requests-admin-profiles]',profileError.message);
      admins = profiles ?? [];
    }
  }
  return <>
    <PageHeader title={s.role === 'admin' ? 'Manager requests & incidents' : 'Requests'} description={s.role === 'admin' ? 'Triage branch requests, assign an admin owner and track incident resolution.' : 'Submit operational requests and incidents, then follow their progress.'}/>
    <div className="mt-6"><ManagerRequests requests={(requests ?? []) as any[]} branches={branches ?? []} admins={admins} canManage={s.role === 'admin'}/></div>
  </>;
}
