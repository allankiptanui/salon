import { admin } from '@/lib/supabase/admin';
import { ok, fail, guard } from '@/lib/api';
import { serviceBody } from '@/lib/salon-schemas';

export async function POST(req: Request) {
  const g = await guard('service:manage', { limit: 30 });
  if ('res' in g) return g.res;
  const b = serviceBody.safeParse(await req.json().catch(() => null));
  if (!b.success) return fail(400, 'invalid', 'Check the name, duration (multiples of 15 min) and price.');
  const { data, error } = await admin().from('salon_services').insert({
    salon_id: g.s.salonId, branch_id: g.s.role === 'manager' ? g.s.branchId : null, name: b.data.name, description: b.data.description || null, duration_min: b.data.durationMin, price: b.data.price, active: b.data.active
  }).select('id').single();
  if (error) return fail(500, 'server_error', 'Could not create the service.');
  await admin().from('audit_logs').insert({ actor_id: g.s.userId, salon_id: g.s.salonId, action: 'service.create', entity: 'service', entity_id: data.id });
  return ok({ id: data.id }, 201);
}
