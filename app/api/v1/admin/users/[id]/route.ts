import { z } from 'zod';
import { admin } from '@/lib/supabase/admin';
import { ok, fail, guard, dbFail } from '@/lib/api';
import { userPatch } from '@/lib/salon-schemas';

// All changes are salon-local. Global Supabase bans are deliberately out of scope.
export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const g = await guard('user:manage', { limit: 30 });
  if ('res' in g) return g.res;
  const { id } = await ctx.params;
  if (!z.string().uuid().safeParse(id).success) return fail(400, 'invalid', 'Bad id.');
  if (id === g.s.userId) return fail(409, 'cannot_change_self', 'You cannot change your own role or suspend yourself.');
  const b = userPatch.safeParse(await req.json().catch(() => null));
  if (!b.success) return fail(400, 'invalid', 'Nothing to change.');

  const db = admin();
  const [{ data: member, error: memberError }, { data: customer, error: customerError }] = await Promise.all([
    db.from('salon_memberships').select('role,active').eq('salon_id',g.s.salonId).eq('user_id',id).maybeSingle(),
    db.from('salon_customers').select('active').eq('salon_id',g.s.salonId).eq('customer_id',id).maybeSingle()
  ]);
  if (memberError || customerError) return dbFail(memberError ?? customerError);
  const targetRole = member?.role ?? (customer ? 'customer' : null);
  if (!targetRole) return fail(404,'not_found','This account is not a member of the current salon.');

  if (g.s.authority !== 'owner' && ['owner','admin'].includes(targetRole)) {
    return fail(403,'authority_required','Only the salon owner can manage admin-level accounts.');
  }
  if (g.s.authority !== 'owner' && b.data.role === 'admin') {
    return fail(403,'owner_approval_required','Only the salon owner can grant admin privileges.');
  }
  if (targetRole === 'owner') {
    return fail(403,'owner_protected','The owner account cannot be changed from the salon user manager.');
  }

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