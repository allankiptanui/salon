import { admin } from '@/lib/supabase/admin';
import { ok, fail } from '@/lib/api';
import { getSession } from '@/lib/session';
import { mediaUrl } from '@/lib/media';

// Active services plus the stylists who offer each one.
export async function GET() {
  if (!(await getSession())) return fail(401, 'unauthorized', 'Please sign in.');
  const db = admin();
  const { data: services, error } = await db.from('salon_services')
    .select('id,name,description,duration_min,price,image_path').eq('active', true).is('deleted_at', null).eq('salon_id', (await getSession())!.salonId).order('price');
  if (error) return fail(500, 'server_error', 'Could not load services.');
  const { data: links } = await db.from('staff_services')
    .select('service_id,staff_id,staff_profiles!inner(active,photo_path,profiles(full_name))').eq('salon_id', (await getSession())!.salonId).eq('staff_profiles.salon_id', (await getSession())!.salonId).eq('staff_profiles.branch_id', (await getSession())!.branchId).eq('staff_profiles.active', true);
  const staffBy = new Map<string, { id: string; name: string | null; photo: string | null }[]>();
  for (const l of (links ?? []) as any[]) {
    const arr = staffBy.get(l.service_id) ?? [];
    arr.push({ id: l.staff_id, name: l.staff_profiles?.profiles?.full_name ?? 'Stylist', photo: mediaUrl(l.staff_profiles?.photo_path) });
    staffBy.set(l.service_id, arr);
  }
  return ok((services ?? []).map(({ image_path, ...s }: any) => ({ ...s, image: mediaUrl(image_path), staff: staffBy.get(s.id) ?? [] })));
}
