import { admin } from '@/lib/supabase/admin';
import { ok, fail, dbFail } from '@/lib/api';
import { getSession } from '@/lib/session';
import { mediaUrl } from '@/lib/media';

// Active services plus stylists who have an active staff membership in this salon.
export async function GET() {
  const session = await getSession();
  if (!session) return fail(401, 'unauthorized', 'Please sign in.');

  const db = admin();
  const [{ data: services, error: servicesError }, { data: memberships, error: membershipsError }] = await Promise.all([
    db.from('salon_services')
      .select('id,name,description,duration_min,price,image_path')
      .eq('salon_id', session.salonId)
      .eq('active', true)
      .is('deleted_at', null)
      .order('price'),
    db.from('salon_memberships')
      .select('user_id')
      .eq('salon_id', session.salonId)
      .eq('role', 'staff')
      .eq('active', true)
  ]);

  if (servicesError) return dbFail(servicesError);
  if (membershipsError) return dbFail(membershipsError);

  const activeStaffUserIds = [...new Set((memberships ?? []).map((m: { user_id: string }) => m.user_id))];

  // A staff_profiles row can remain after a user's membership role changes.
  // Membership role + active status is authoritative for booking eligibility.
  if (activeStaffUserIds.length === 0) {
    return ok((services ?? []).map(({ image_path, ...s }: any) => ({
      ...s,
      image: mediaUrl(image_path),
      staff: []
    })));
  }

  // 0008 adds tenant-composite foreign keys alongside the original single-column
  // foreign keys. Name the intended FK explicitly to avoid PostgREST ambiguity.
  const { data: links, error: linksError } = await db.from('staff_services')
    .select('service_id,staff_id,staff_profiles!staff_services_staff_tenant_fk!inner(active,photo_path,profiles(full_name))')
    .eq('salon_id', session.salonId)
    .in('staff_id', activeStaffUserIds)
    .eq('staff_profiles.salon_id', session.salonId)
    .eq('staff_profiles.branch_id', session.branchId)
    .eq('staff_profiles.active', true);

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
