import { admin } from '@/lib/supabase/admin';
import { ok, fail, guard } from '@/lib/api';
import { serviceBody } from '@/lib/salon-schemas';

export async function POST(req: Request) {
  const g = await guard('service:manage', { limit: 30 });
  if ('res' in g) return g.res;
  const b = serviceBody.safeParse(await req.json().catch(() => null));
  if (!b.success) return fail(400, 'invalid', 'Check the name, duration (multiples of 15 min), price and branch.');
  const branchId = b.data.branchId ?? (g.s.branchIds.length === 1 ? g.s.branchIds[0] : null);
  if (!branchId || !g.s.branchIds.includes(branchId)) {
    return fail(400, 'branch_required', 'Select one of your authorized branches before creating a service.');
  }
  const db = admin();
  const { data: branch, error: branchError } = await db.from('salon_branches')
    .select('id').eq('id', branchId).eq('salon_id', g.s.salonId).eq('active', true).maybeSingle();
  if (branchError) return fail(500, 'server_error', 'Could not validate the selected branch.');
  if (!branch) return fail(403, 'branch_forbidden', 'The selected branch is not active in your salon.');
  const { data, error } = await db.from('salon_services').insert({
    salon_id: g.s.salonId, branch_id: branchId,
    name: b.data.name, description: b.data.description || null, duration_min: b.data.durationMin, price: b.data.price, active: b.data.active
  }).select('id').single();
  if (error) return fail(500, 'server_error', 'Could not create the service.');
  await db.from('audit_logs').insert({ actor_id: g.s.userId, salon_id: g.s.salonId, action: 'service.create', entity: 'service', entity_id: data.id, meta: { branch_id: branchId } });
  return ok({ id: data.id }, 201);
}
