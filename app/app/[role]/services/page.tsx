import { requireRole } from '@/lib/session';
import { admin } from '@/lib/supabase/admin';
import { mediaUrl } from '@/lib/media';
import { ServiceManager } from '@/components/service-manager';
import { PageHeader } from '@/components/ui/page-header';

export const dynamic = 'force-dynamic';

export default async function Services() {
  const s = await requireRole(['manager', 'admin']);
  const { data } = await admin().from('salon_services')
    .select('id,name,description,duration_min,price,active,image_path').eq('salon_id', s.salonId).is('deleted_at', null).order('price');
  return (
    <>
      <PageHeader title="Services" />
      <ServiceManager services={(data ?? []).map((d: any) => ({ ...d, image_url: mediaUrl(d.image_path) }))} />
    </>
  );
}
