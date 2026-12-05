import { z } from 'zod';
import { admin } from '@/lib/supabase/admin';
import { ok, fail, guard, dbFail } from '@/lib/api';
import { userPatch } from '@/lib/salon-schemas';

// Change a user's role and/or suspend / restore them. The database functions enforce every safety rule
// (admin only, never yourself, stylists with upcoming bookings, audit trail).
export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const g = await guard('user:manage', { limit: 30 });
  if ('res' in g) return g.res;
  const { id } = await ctx.params;
  if (!z.string().uuid().safeParse(id).success) return fail(400, 'invalid', 'Bad id.');
  const b = userPatch.safeParse(await req.json().catch(() => null));
  if (!b.success) return fail(400, 'invalid', 'Nothing to change.');

  const db = admin();
  if (b.data.role) {
    const { error } = await db.rpc('admin_set_role', { p_actor: g.s.userId, p_user: id, p_role: b.data.role });
    if (error) return dbFail(error);
  }
  if (b.data.suspended !== undefined) {
    const { error } = await db.rpc('admin_set_suspended', { p_actor: g.s.userId, p_user: id, p_suspend: b.data.suspended });
    if (error) return dbFail(error);
    // also stop the login itself (best effort: the database flag already blocks every page and API call)
    const { error: banErr } = await db.auth.admin.updateUserById(id, { ban_duration: b.data.suspended ? '876000h' : 'none' });
    if (banErr) console.error('[admin] auth ban update failed:', banErr.message);
  }
  return ok({ id });
}
