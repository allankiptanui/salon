import { requireRole } from '@/lib/session';
import { admin } from '@/lib/supabase/admin';
import { mediaUrl } from '@/lib/media';
import { ServiceManager } from '@/components/service-manager';
import { PageHeader } from '@/components/ui/page-header';

export const dynamic = 'force-dynamic';

export default async function Services() {
  const session = await requireRole(['manager', 'admin']);
  const branchFilter = `branch_id.is.null,branch_id.in.(${session.branchIds.join(',')})`;
  const { data, error } = await admin().from('salon_services')
    .select('id,name,description,duration_min,price,active,image_path')
    .eq('salon_id', session.salonId).or(branchFilter).is('deleted_at', null).order('price');
  if (error) return <p role="alert" className="card text-sm text-danger">Could not load services for your salon and assigned branches.</p>;
  return (
    <>
      <PageHeader title="Services" />
      <ServiceManager services={(data ?? []).map((d: any) => ({ ...d, image_url: mediaUrl(d.image_path) }))} />
    </>
  );
}
