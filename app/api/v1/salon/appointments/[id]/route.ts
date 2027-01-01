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
  if (!rateLimit(`${s.userId}:status`, 30, 60_000)) return fail(429, 'rate_limited', 'Too many requests.');
  const { id } = await ctx.params;
  if (!z.string().uuid().safeParse(id).success) return fail(400, 'invalid', 'Bad id.');
  const body = statusBody.safeParse(await req.json().catch(() => null));
  if (!body.success) return fail(400, 'invalid', 'Invalid status.');

  const { error } = await admin().rpc('set_appointment_status_for_salon', { p_actor: s.userId, p_salon: s.salonId, p_id: id, p_status: body.data.status });
  if (error) {
    const message = String(error.message ?? '');
    if (message.includes('stylist_not_clocked_in')) return fail(409, 'stylist_not_clocked_in', 'The assigned stylist must clock in before this service can start.');
    if (message.includes('stylist_on_break')) return fail(409, 'stylist_on_break', 'The assigned stylist must end their active break before starting a service.');
    if (message.includes('scheduled_start_not_reached')) return fail(409, 'scheduled_start_not_reached', 'The stylist cannot start services before the scheduled shift without manager approval.');
    if (message.includes('stylist_schedule_missing')) return fail(409, 'stylist_schedule_missing', 'The stylist has no verified schedule for this branch today.');
    if (message.includes('stylist_not_active')) return fail(403, 'stylist_not_active', 'The assigned stylist is not currently active at this branch.');
    return dbFail(error);
  }
  return ok({ id, status: body.data.status });
}
