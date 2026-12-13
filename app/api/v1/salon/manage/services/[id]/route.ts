import { z } from 'zod';
import { admin } from '@/lib/supabase/admin';
import { ok, fail, guard } from '@/lib/api';
import { serviceBody } from '@/lib/salon-schemas';

const idOk = (id: string) => z.string().uuid().safeParse(id).success;
const branchServiceBody = serviceBody.extend({ branchId: z.string().uuid() });

// Edit. Past appointments keep the price they were booked at (snapshot), so changing a price is safe.
export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const g = await guard('service:manage', { limit: 60 });
  if ('res' in g) return g.res;
  const { id } = await ctx.params;
  if (!idOk(id)) return fail(400, 'invalid', 'Bad id.');
  const b = branchServiceBody.safeParse(await req.json().catch(() => null));
  if (!b.success) return fail(400, 'invalid', 'Check the name, duration (multiples of 15 min) and price.');
  const db = admin();
  const { data: current, error: readError } = await db.from('salon_services').select('id,branch_id').eq('id',id).eq('salon_id',g.s.salonId).maybeSingle();
  if (readError) return fail(500,'server_error','Could not verify service access.');
  if (!current) return fail(404,'not_found','Service not found.');
  if (g.s.role === 'manager' && (!current.branch_id || !g.s.branchIds.includes(current.branch_id) || !g.s.branchIds.includes(b.data.branchId))) return fail(403,'branch_forbidden','You can only manage services assigned to your branches.');
  const { data: targetBranch, error: branchError } = await db.from('salon_branches').select('id').eq('id',b.data.branchId).eq('salon_id',g.s.salonId).eq('active',true).maybeSingle();
  if (branchError) return fail(500,'server_error','Could not verify the selected branch.');
  if (!targetBranch) return fail(404,'branch_not_found','Select an active branch in this salon.');
  const { error } = await db.from('salon_services').update({
    branch_id: b.data.branchId, name: b.data.name, description: b.data.description || null, duration_min: b.data.durationMin, price: b.data.price, active: b.data.active
  }).eq('id', id).eq('salon_id', g.s.salonId).is('deleted_at', null);
  if (error) return fail(500, 'server_error', 'Could not save.');
  await admin().from('audit_logs').insert({ actor_id: g.s.userId, salon_id: g.s.salonId, action: 'service.update', entity: 'service', entity_id: id });
  return ok({ id });
}

// Soft delete: hidden from booking, history stays intact.
export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const g = await guard('service:manage', { limit: 30 });
  if ('res' in g) return g.res;
  const { id } = await ctx.params;
  if (!idOk(id)) return fail(400, 'invalid', 'Bad id.');
  const db = admin();
  const { data: current, error: readError } = await db.from('salon_services').select('id,branch_id').eq('id',id).eq('salon_id',g.s.salonId).maybeSingle();
  if (readError) return fail(500,'server_error','Could not verify service access.');
  if (!current) return fail(404,'not_found','Service not found.');
  if (g.s.role === 'manager' && (!current.branch_id || !g.s.branchIds.includes(current.branch_id))) return fail(403,'branch_forbidden','You can only manage services assigned to your branches.');
  const { error } = await db.from('salon_services').update({ deleted_at: new Date().toISOString(), active: false }).eq('id', id).eq('salon_id', g.s.salonId);
  if (error) return fail(500, 'server_error', 'Could not delete.');
  await admin().from('audit_logs').insert({ actor_id: g.s.userId, salon_id: g.s.salonId, action: 'service.delete', entity: 'service', entity_id: id });
  return ok({ id });
}
