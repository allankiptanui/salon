import { z } from 'zod';
import { admin } from '@/lib/supabase/admin';
import { fail, ok, guard, dbFail } from '@/lib/api';

const bodySchema = z.object({
  reason: z.string().trim().min(8).max(500),
  policy: z.string().trim().max(80).optional().default('manager_discretion')
});

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const g = await guard('appointment:update_any', { limit: 15 });
  if ('res' in g) return g.res;
  const { id } = await ctx.params;
  if (!z.string().uuid().safeParse(id).success) return fail(400, 'invalid', 'Invalid appointment.');
  const body = bodySchema.safeParse(await req.json().catch(() => null));
  if (!body.success) return fail(400, 'invalid', 'Provide a reason of at least 8 characters.');
  const { error } = await admin().rpc('manager_waive_appointment_deposit_for_salon', {
    p_actor: g.s.userId, p_salon: g.s.salonId, p_appointment: id,
    p_reason: body.data.reason, p_policy: body.data.policy
  });
  if (error) return dbFail(error);
  return ok({ id, depositWaived: true });
}
