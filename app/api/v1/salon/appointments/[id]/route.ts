import { z } from 'zod';
import { admin } from '@/lib/supabase/admin';
import { ok, fail, dbFail } from '@/lib/api';
import { getSession } from '@/lib/session';
import { statusBody } from '@/lib/salon-schemas';
import { rateLimit } from '@/lib/rate-limit';

// Change status. The database function enforces WHO may do WHAT (customer: cancel own >2h ahead;
// stylist: own appointments; manager/admin: any) and which transitions are legal.
export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const s = await getSession();
  if (!s) return fail(401, 'unauthorized', 'Please sign in.');
  if (!(await rateLimit(`${s.userId}:status`, 30, 60_000))) return fail(429, 'rate_limited', 'Too many requests.');
  const { id } = await ctx.params;
  if (!z.string().uuid().safeParse(id).success) return fail(400, 'invalid', 'Bad id.');
  const body = statusBody.safeParse(await req.json().catch(() => null));
  if (!body.success) return fail(400, 'invalid', 'Invalid status.');

  const { error } = await admin().rpc('set_appointment_status_for_salon', { p_actor: s.userId, p_salon: s.salonId, p_id: id, p_status: body.data.status });
  if (error) return dbFail(error);
  return ok({ id, status: body.data.status });
}
