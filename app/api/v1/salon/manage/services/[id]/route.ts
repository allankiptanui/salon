import { z } from 'zod';
import { admin } from '@/lib/supabase/admin';
import { ok, fail, guard } from '@/lib/api';
import { serviceBody } from '@/lib/salon-schemas';

const idOk = (id: string) => z.string().uuid().safeParse(id).success;

async function loadAuthorizedService(id: string, salonId: string, role: string, branchIds: string[]) {
  const db = admin();
  const { data, error } = await db.from('salon_services')
    .select('id,salon_id,branch_id')
    .eq('id', id).eq('salon_id', salonId).is('deleted_at', null).maybeSingle();
  if (error) return { error: 'lookup' as const, data: null };
  if (!data) return { error: 'not_found' as const, data: null };
  if (data.branch_id === null) {
    if (role !== 'admin') return { error: 'forbidden' as const, data: null };
  } else if (role !== 'admin' && !branchIds.includes(data.branch_id)) {
    return { error: 'forbidden' as const, data: null };
  }
  return { error: null, data };
}

// Edit a service only inside the active salon and authorized branch.
export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const g = await guard('service:manage', { limit: 60 });
  if ('res' in g) return g.res;
  const { id } = await ctx.params;
  if (!idOk(id)) return fail(400, 'invalid', 'Bad id.');
  const b = serviceBody.safeParse(await req.json().catch(() => null));
  if (!b.success) return fail(400, 'invalid', 'Check the name, duration (multiples of 15 min) and price.');
  const target = await loadAuthorizedService(id, g.s.salonId, g.s.role, g.s.branchIds);
  if (target.error === 'not_found') return fail(404, 'not_found', 'Service not found.');
  if (target.error === 'forbidden') return fail(403, 'branch_forbidden', 'You cannot manage this service outside your authorized salon branch.');
  if (target.error) return fail(500, 'server_error', 'Could not load service.');
  const { error } = await admin().from('salon_services').update({
    name: b.data.name, description: b.data.description || null, duration_min: b.data.durationMin, price: b.data.price, active: b.data.active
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
  const target = await loadAuthorizedService(id, g.s.salonId, g.s.role, g.s.branchIds);
  if (target.error === 'not_found') return fail(404, 'not_found', 'Service not found.');
  if (target.error === 'forbidden') return fail(403, 'branch_forbidden', 'You cannot manage this service outside your authorized salon branch.');
  if (target.error) return fail(500, 'server_error', 'Could not load service.');
  const { error } = await admin().from('salon_services').update({ deleted_at: new Date().toISOString(), active: false })
    .eq('id', id).eq('salon_id', g.s.salonId).is('deleted_at', null);
  if (error) return fail(500, 'server_error', 'Could not delete.');
  await admin().from('audit_logs').insert({ actor_id: g.s.userId, salon_id: g.s.salonId, action: 'service.delete', entity: 'service', entity_id: id });
  return ok({ id });
}
