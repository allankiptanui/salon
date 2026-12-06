import { admin } from '@/lib/supabase/admin';
import { ok, fail, dbFail } from '@/lib/api';
import { getSession } from '@/lib/session';
import { mediaUrl } from '@/lib/media';

// Active services plus the active stylists in this salon branch who offer each one.
export async function GET() {
  const session = await getSession();
  if (!session) return fail(401, 'unauthorized', 'Please sign in.');

  const db = admin();
  const { data: services, error: servicesError } = await db.from('salon_services')
    .select('id,name,description,duration_min,price,image_path')
    .eq('salon_id', session.salonId)
    .eq('active', true)
    .is('deleted_at', null)
    .order('price');

  if (servicesError) return dbFail(servicesError);

  // 0008 adds tenant-composite foreign keys alongside the original single-column
  // foreign keys. Name the intended FK explicitly or PostgREST can report an
  // ambiguous relationship and return no stylist links.
  const { data: links, error: linksError } = await db.from('staff_services')
    .select('service_id,staff_id,staff_profiles!staff_services_staff_tenant_fk!inner(active,photo_path,profiles(full_name))')
    .eq('salon_id', session.salonId)
    .eq('staff_profiles.salon_id', session.salonId)
    .eq('staff_profiles.branch_id', session.branchId)
    .eq('staff_profiles.active', true);

  // Never turn a failed relationship query into a successful response with an
  // empty staff array; surface a generic API error and log the DB detail server-side.
  if (linksError) return dbFail(linksError);

  const staffBy = new Map<string, { id: string; name: string | null; photo: string | null }[]>();
  for (const l of (links ?? []) as any[]) {
    const arr = staffBy.get(l.service_id) ?? [];
    arr.push({
      id: l.staff_id,
      name: l.staff_profiles?.profiles?.full_name ?? 'Stylist',
      photo: mediaUrl(l.staff_profiles?.photo_path)
    });
    staffBy.set(l.service_id, arr);
  }

  return ok((services ?? []).map(({ image_path, ...s }: any) => ({
    ...s,
    image: mediaUrl(image_path),
    staff: staffBy.get(s.id) ?? []
  })));
}
