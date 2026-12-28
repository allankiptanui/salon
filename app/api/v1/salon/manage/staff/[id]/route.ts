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

// Short public introduction shown on the website's team section (optional).
const bioBody = z.object({ bio: z.string().trim().max(240) });
export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const g = await guard('staff:manage', { limit: 30 });
  if ('res' in g) return g.res;
  const { id } = await ctx.params;
  if (!z.string().uuid().safeParse(id).success) return fail(400, 'invalid', 'Bad id.');
  const b = bioBody.safeParse(await req.json().catch(() => null));
  if (!b.success) return fail(400, 'invalid', 'The introduction can be up to 240 characters.');
  const db = admin();
  const { data: target, error: lookupError } = await db.from('staff_profiles')
    .select('user_id,branch_id').eq('user_id', id).eq('salon_id', g.s.salonId).maybeSingle();
  if (lookupError) return fail(500, 'server_error', 'Could not load stylist.');
  if (!target) return fail(404, 'not_found', 'Stylist not found.');
  if (target.branch_id === null ? g.s.role !== 'admin' : g.s.role !== 'admin' && !g.s.branchIds.includes(target.branch_id)) {
    return fail(403, 'branch_forbidden', 'You cannot manage staff outside your authorized salon branch.');
  }
  const { data, error } = await db.from('staff_profiles').update({ bio: b.data.bio || null })
    .eq('user_id', id).eq('salon_id', g.s.salonId).select('user_id');
  if (error) return fail(500, 'server_error', 'Could not save.');
  if (!data?.length) return fail(404, 'not_found', 'Stylist not found.');
  await db.from('audit_logs').insert({ actor_id: g.s.userId, salon_id: g.s.salonId, action: 'staff.bio', entity: 'staff', entity_id: id });
  return ok({ id });
}
