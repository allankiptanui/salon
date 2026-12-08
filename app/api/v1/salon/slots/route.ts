import { admin } from '@/lib/supabase/admin';
import { ok, fail, guard, dbFail } from '@/lib/api';
import { slotsQuery } from '@/lib/salon-schemas';

export async function GET(req: Request) {
  const g = await guard('appointment:book', { limit: 120 });
  if ('res' in g) return g.res;
  const q = slotsQuery.safeParse(Object.fromEntries(new URL(req.url).searchParams));
  if (!q.success) return fail(400, 'invalid', 'service, staff and date (YYYY-MM-DD) are required.');
  const db = admin();
  const { data: branch, error: branchError } = await db.from('salon_branches').select('id').eq('id', q.data.branch).eq('salon_id', g.s.salonId).eq('active', true).maybeSingle();
  if (branchError) return dbFail(branchError);
  if (!branch) return fail(404, 'branch_not_found', 'That branch is unavailable.');
  const { data: service, error: serviceError } = await db.from('salon_services').select('id').eq('id', q.data.service).eq('salon_id', g.s.salonId).or(`branch_id.is.null,branch_id.eq.${q.data.branch}`).eq('active', true).is('deleted_at', null).maybeSingle();
  if (serviceError) return dbFail(serviceError);
  if (!service) return fail(404, 'service_not_available', 'That service is not offered at the selected branch.');
  const { error: expiryError } = await db.rpc('expire_unpaid_appointment_holds', {
    p_actor: g.s.userId, p_salon: g.s.salonId, p_branch: q.data.branch
  });
  if (expiryError) return dbFail(expiryError);
  const { data, error } = await db.rpc('get_slots_for_salon', {
    p_salon: g.s.salonId, p_branch: q.data.branch, p_service: q.data.service, p_staff: q.data.staff, p_date: q.data.date
  });
  if (error) return dbFail(error);
  return ok((data as { slot: string }[] | string[] | null ?? []).map((r) => (typeof r === 'string' ? r : r.slot)));
}
