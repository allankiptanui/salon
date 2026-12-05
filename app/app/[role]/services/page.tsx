import { requireRole } from '@/lib/session';
import { admin } from '@/lib/supabase/admin';
import { ServiceManager } from '@/components/service-manager';

export const dynamic = 'force-dynamic';

export default async function Services() {
  await requireRole(['manager', 'admin']);
  const { data } = await admin().from('salon_services')
    .select('id,name,description,duration_min,price,active').is('deleted_at', null).order('price');
  return (
    <>
      <h1 className="mb-6 text-2xl font-semibold">Services</h1>
      <ServiceManager services={data ?? []} />
    </>
  );
}
