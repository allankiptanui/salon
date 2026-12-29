import { admin } from '@/lib/supabase/admin';
import { ok, fail, guard, dbFail } from '@/lib/api';
import { slotsQuery } from '@/lib/salon-schemas';

export async function GET(req: Request) {
  const g = await guard('appointment:book', { limit: 120 });
  if ('res' in g) return g.res;

  const q = slotsQuery.safeParse(Object.fromEntries(new URL(req.url).searchParams));
  if (!q.success) return fail(400, 'invalid', 'branch, service, staff and date (YYYY-MM-DD) are required.');
  if (g.s.role !== 'customer' && !g.s.branchIds.includes(q.data.branch)) {
    return fail(403, 'branch_forbidden', 'You cannot check availability outside your assigned branches.');
  }

  const db = admin();
  const [{ data: branch, error: branchError }, { data: service, error: serviceError },
    { data: staff, error: staffError }, { data: membership, error: membershipError },
    { data: staffService, error: staffServiceError }] = await Promise.all([
    db.from('salon_branches').select('id')
      .eq('id', q.data.branch).eq('salon_id', g.s.salonId).eq('active', true).maybeSingle(),
    db.from('salon_services').select('id')
      .eq('id', q.data.service).eq('salon_id', g.s.salonId).eq('active', true)
      .is('deleted_at', null).or(`branch_id.is.null,branch_id.eq.${q.data.branch}`).maybeSingle(),
    db.from('staff_profiles').select('user_id')
      .eq('salon_id', g.s.salonId).eq('branch_id', q.data.branch)
      .eq('user_id', q.data.staff).eq('active', true).maybeSingle(),
    db.from('salon_memberships').select('user_id')
      .eq('salon_id', g.s.salonId).eq('user_id', q.data.staff)
      .eq('role', 'staff').eq('active', true).maybeSingle(),
    db.from('staff_services').select('staff_id')
      .eq('salon_id', g.s.salonId).eq('staff_id', q.data.staff)
      .eq('service_id', q.data.service).maybeSingle()
  ]);
  if (branchError || serviceError || staffError || membershipError || staffServiceError) {
    return dbFail(branchError ?? serviceError ?? staffError ?? membershipError ?? staffServiceError);
  }
  if (!branch || !service || !staff || !membership || !staffService) {
    return fail(404, 'service_unavailable', 'That branch, service or stylist is unavailable.');
  }

  const { data, error } = await db.rpc('get_slots_for_salon', {
    p_salon: g.s.salonId,
    p_branch: q.data.branch,
    p_service: q.data.service,
    p_staff: q.data.staff,
    p_date: q.data.date
  });
  if (error) return dbFail(error);
  return ok((data as { slot: string }[] | string[] | null ?? [])
    .map((row) => typeof row === 'string' ? row : row.slot));
}
