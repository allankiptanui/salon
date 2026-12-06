import { z } from 'zod';
import { admin } from '@/lib/supabase/admin';
import { fail, ok, guard, dbFail } from '@/lib/api';

const bodySchema = z.object({
  startsAt: z.string().datetime({ offset: true }),
  reason: z.string().trim().min(8).max(500)
});

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const g = await guard('appointment:update_any', { limit: 10 });
  if ('res' in g) return g.res;
  const { id } = await ctx.params;
  if (!z.string().uuid().safeParse(id).success) return fail(400, 'invalid', 'Invalid appointment.');
  const body = bodySchema.safeParse(await req.json().catch(() => null));
  if (!body.success) return fail(400, 'invalid', 'Choose a future start time and provide a reason.');
  const { data, error } = await admin().rpc('manager_reactivate_appointment_for_salon', {
    p_actor: g.s.userId, p_salon: g.s.salonId, p_appointment: id,
    p_new_start: body.data.startsAt, p_reason: body.data.reason
  });
  if (error) return dbFail(error);
  return ok({ id, endsAt: data });
}
