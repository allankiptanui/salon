import { admin } from '@/lib/supabase/admin';
import { ok, fail, dbFail } from '@/lib/api';
import { getSession } from '@/lib/session';
import { mediaUrl } from '@/lib/media';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Active services and eligible stylists for one branch in the current salon.
export async function GET(req: Request) {
  const session = await getSession();
  if (!session) return fail(401, 'unauthorized', 'Please sign in.');

  const branchId = new URL(req.url).searchParams.get('branch') ?? '';
  if (!UUID.test(branchId)) return fail(400, 'invalid_branch', 'Choose a valid branch.');
  if (session.role !== 'customer' && !session.branchIds.includes(branchId)) {
    return fail(403, 'branch_forbidden', 'You cannot view services outside your assigned branches.');
  }

  const db = admin();
  const [{ data: branch, error: branchError }, { data: services, error: serviceError }] = await Promise.all([
    db.from('salon_branches').select('id')
      .eq('id', branchId).eq('salon_id', session.salonId).eq('active', true).maybeSingle(),
    db.from('salon_services').select('id,name,description,duration_min,price,image_path')
      .eq('salon_id', session.salonId).eq('active', true).is('deleted_at', null)
      .or(`branch_id.is.null,branch_id.eq.${branchId}`).order('price')
  ]);
  if (branchError || serviceError) return dbFail(branchError ?? serviceError);
  if (!branch) return fail(404, 'branch_not_found', 'That branch is not available in this salon.');

  const { data: staffRows, error: staffError } = await db.from('staff_profiles')
    .select('user_id,photo_path')
    .eq('salon_id', session.salonId).eq('branch_id', branchId).eq('active', true);
  if (staffError) return dbFail(staffError);

  const staffProfileIds = [...new Set((staffRows ?? []).map((row: any) => row.user_id))];
  const { data: memberships, error: membershipError } = staffProfileIds.length
    ? await db.from('salon_memberships').select('user_id')
        .eq('salon_id', session.salonId).eq('role', 'staff').eq('active', true)
        .in('user_id', staffProfileIds)
    : { data: [], error: null };
  if (membershipError) return dbFail(membershipError);

  const activeStaffIds = [...new Set((memberships ?? []).map((row: any) => row.user_id))];
  const serviceIds = (services ?? []).map((service: any) => service.id);
  const [{ data: links, error: linksError }, { data: profiles, error: profilesError }] =
    activeStaffIds.length && serviceIds.length
      ? await Promise.all([
          db.from('staff_services').select('service_id,staff_id')
            .eq('salon_id', session.salonId).in('staff_id', activeStaffIds).in('service_id', serviceIds),
          db.from('profiles').select('id,full_name').in('id', activeStaffIds)
        ])
      : [{ data: [], error: null }, { data: [], error: null }];
  if (linksError || profilesError) return dbFail(linksError ?? profilesError);

  const photoByStaff = new Map((staffRows ?? []).map((row: any) => [row.user_id, row.photo_path]));
  const nameByStaff = new Map((profiles ?? []).map((row: any) => [row.id, row.full_name]));
  const staffByService = new Map<string, { id: string; name: string | null; photo: string | null }[]>();
  for (const link of links ?? []) {
    const people = staffByService.get(link.service_id) ?? [];
    people.push({
      id: link.staff_id,
      name: nameByStaff.get(link.staff_id) ?? 'Stylist',
      photo: mediaUrl(photoByStaff.get(link.staff_id) ?? null)
    });
    staffByService.set(link.service_id, people);
  }

  return ok((services ?? []).map(({ image_path, ...service }: any) => ({
    ...service,
    image: mediaUrl(image_path),
    staff: staffByService.get(service.id) ?? []
  })));
}
