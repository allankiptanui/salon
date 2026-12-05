import { z } from 'zod';
import { admin } from '@/lib/supabase/admin';
import { ok, fail, guard, dbFail } from '@/lib/api';
import { userPatch } from '@/lib/salon-schemas';

// Membership changes are tenant-local; do not mutate a user's global Supabase
// account ban or global profile role from a salon-scoped admin screen.
export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const g = await guard('user:manage', { limit: 30 });
  if ('res' in g) return g.res;
  const { id } = await ctx.params;
  if (!z.string().uuid().safeParse(id).success) return fail(400, 'invalid', 'Bad id.');
  const b = userPatch.safeParse(await req.json().catch(() => null));
  if (!b.success) return fail(400, 'invalid', 'Nothing to change.');

  const db = admin();
  if (b.data.role) {
    const { error } = await db.rpc('set_salon_member_role', {
      p_actor: g.s.userId, p_salon: g.s.salonId, p_user: id, p_role: b.data.role
    });
    if (error) return dbFail(error);
  }
  if (b.data.suspended !== undefined) {
    const { error } = await db.rpc('set_salon_member_active', {
      p_actor: g.s.userId, p_salon: g.s.salonId, p_user: id, p_active: !b.data.suspended
    });
    if (error) return dbFail(error);
  }
  return ok({ id });
}