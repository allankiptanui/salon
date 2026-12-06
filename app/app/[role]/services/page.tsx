import { requireRole } from '@/lib/session';
import { admin } from '@/lib/supabase/admin';
import { mediaUrl } from '@/lib/media';
import { ServiceManager } from '@/components/service-manager';
import { PageHeader } from '@/components/ui/page-header';

export const dynamic = 'force-dynamic';

export default async function Services() {
  const s = await requireRole(['manager', 'admin']);
  let q = admin().from('salon_services')
    .select('id,name,description,duration_min,price,active,image_path,branch_id')
    .eq('salon_id', s.salonId).is('deleted_at', null);
  if (s.role === 'manager') q = q.in('branch_id',s.branchIds);
  const { data,error } = await q.order('price');
  if(error){
    console.error('[services] branch-scoped query failed:',error.message);
    return <><PageHeader title="Services"/><p role="alert" className="card text-sm text-danger">Services could not be loaded for your assigned branches.</p></>;
  }
  return <>
    <PageHeader title="Services" description={s.role==='manager'?'Manage services attached to your assigned branches. Shared salon-wide services require admin changes.':'Manage salon-wide and branch-specific services.'}/>
    <ServiceManager services={(data ?? []).map((d: any) => ({ ...d, image_url: mediaUrl(d.image_path) }))} />
  </>;
}
