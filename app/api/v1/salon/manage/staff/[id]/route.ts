import { z } from 'zod';
import { admin } from '@/lib/supabase/admin';
import { ok, fail, guard, dbFail } from '@/lib/api';
import { staffBody } from '@/lib/salon-schemas';

// Replace a stylist's active flag, services and weekly hours atomically (database function checks the actor's role).
export async function PUT(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const g = await guard('staff:manage', { limit: 30 });
  if ('res' in g) return g.res;
  const { id } = await ctx.params;
  if (!z.string().uuid().safeParse(id).success) return fail(400, 'invalid', 'Bad id.');
  const b = staffBody.safeParse(await req.json().catch(() => null));
  if (!b.success) return fail(400, 'invalid_hours', 'Working hours are invalid (end must be after start).');
  const { error } = await admin().rpc('manage_staff', {
    p_actor: g.s.userId, p_staff: id, p_active: b.data.active, p_services: b.data.serviceIds, p_hours: b.data.hours
  });
  if (error) return dbFail(error);
  return ok({ id });
}
