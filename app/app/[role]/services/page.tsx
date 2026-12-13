import { requireRole } from '@/lib/session';
import { admin } from '@/lib/supabase/admin';
import { mediaUrl } from '@/lib/media';
import { ServiceManager } from '@/components/service-manager';
import { PageHeader } from '@/components/ui/page-header';

export const dynamic = 'force-dynamic';

export default async function Services() {
  const s = await requireRole(['manager', 'admin']);
  const db = admin();
  let q = db.from('salon_services')
    .select('id,name,description,duration_min,price,active,image_path,branch_id')
    .eq('salon_id', s.salonId).is('deleted_at', null);
  let branchQuery = db.from('salon_branches').select('id,name').eq('salon_id',s.salonId).eq('active',true).order('name');
  if (s.role === 'manager') {
    q = q.in('branch_id',s.branchIds);
    branchQuery = branchQuery.in('id',s.branchIds);
  }
  const [{data,error},{data:branches,error:branchError}] = await Promise.all([q.order('price'),branchQuery]);
  if(error||branchError){
    console.error('[services] branch-scoped query failed:',error?.message,branchError?.message);
    return <><PageHeader title="Services"/><p role="alert" className="card text-sm text-danger">Services and branch assignments could not be loaded.</p></>;
  }
  return <>
    <PageHeader title="Services" description={s.role==='manager'?'Manage services for your assigned branches.':'Assign each service to the branch where customers can book it.'}/>
    <ServiceManager services={(data ?? []).map((d: any) => ({ ...d, image_url: mediaUrl(d.image_path) }))} branches={branches ?? []} defaultBranchId={s.role==='manager' && s.branchIds.length===1 ? s.branchIds[0] : undefined} />
  </>;
}
