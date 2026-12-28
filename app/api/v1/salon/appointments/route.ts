import { admin } from '@/lib/supabase/admin';
import { ok, fail, guard, dbFail } from '@/lib/api';
import { bookBody, pageQuery } from '@/lib/salon-schemas';
import { appointmentReadBranchScope } from '@/lib/permissions';

// Book. Send an "Idempotency-Key" header (any unique string per click) so retries never double-book.
export async function POST(req: Request) {
  const g = await guard('appointment:book', { limit: 10 });
  if ('res' in g) return g.res;
  const body = bookBody.safeParse(await req.json().catch(() => null));
  if (!body.success) return fail(400, 'invalid', 'Invalid booking details.');
  const key = req.headers.get('idempotency-key')?.slice(0, 100) ?? null;

  const { data, error } = await admin().rpc('book_appointment', {
    p_customer: g.s.userId, p_service: body.data.serviceId, p_staff: body.data.staffId,
    p_start: body.data.startsAt, p_notes: body.data.notes ?? null, p_key: key
  });
  if (error) {
    if (error.message?.includes('idempotency_key_conflict')) {
      return fail(409, 'idempotency_key_conflict', 'This idempotency key was already used with different booking details.');
    }
    return dbFail(error);
  }
  return ok({ id: data }, 201);
}

// List. Every result is salon-scoped; manager/admin reads are further restricted to authorized branches.
export async function GET(req: Request) {
  const s = await (await import('@/lib/session')).getSession();
  if (!s) return fail(401, 'unauthorized', 'Please sign in.');
  const q = pageQuery.parse(Object.fromEntries(new URL(req.url).searchParams));
  const from = (q.page - 1) * q.pageSize;

  let query = admin().from('appointments')
    .select('id,starts_at,ends_at,status,price,payment_status,notes,customer_id,staff_id,salon_services(name)', { count: 'exact' })
    .eq('salon_id', s.salonId)
    .order('starts_at', { ascending: false }).range(from, from + q.pageSize - 1);
  const readableBranches = appointmentReadBranchScope(s.role, s.branchIds);
  if (readableBranches) {
    // Managers are limited to assigned branches; admins receive all active salon branches.
    query = query.in('branch_id', readableBranches);
  } else if (s.role === 'staff') {
    query = query.eq('staff_id', s.userId);
  } else {
    query = query.eq('customer_id', s.userId);
  }
  const { data, count, error } = await query;
  if (error) return fail(500, 'server_error', 'Could not load appointments.');
  return Response.json({ data, page: q.page, pageSize: q.pageSize, total: count ?? 0 });
}
