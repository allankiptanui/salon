import { z } from 'zod';
import { admin } from '@/lib/supabase/admin';
import { ok, fail, guard } from '@/lib/api';
import { serviceBody } from '@/lib/salon-schemas';

const branchServiceBody = serviceBody.extend({ branchId: z.string().uuid() });

export async function POST(req: Request) {
  const g = await guard('service:manage', { limit: 30 });
  if ('res' in g) return g.res;
  const b = branchServiceBody.safeParse(await req.json().catch(() => null));
  if (!b.success) return fail(400, 'invalid', 'Check the name, duration (multiples of 15 min) and price.');
  if (g.s.role === 'manager' && !g.s.branchIds.includes(b.data.branchId)) return fail(403, 'branch_forbidden', 'You can only add services to your assigned branches.');
  const db = admin();
  const { data: branch, error: branchError } = await db.from('salon_branches').select('id').eq('id',b.data.branchId).eq('salon_id',g.s.salonId).eq('active',true).maybeSingle();
  if (branchError) return fail(500,'server_error','Could not verify the selected branch.');
  if (!branch) return fail(404,'branch_not_found','Select an active branch in this salon.');
  const { data, error } = await db.from('salon_services').insert({
    salon_id: g.s.salonId, branch_id: b.data.branchId, name: b.data.name, description: b.data.description || null, duration_min: b.data.durationMin, price: b.data.price, active: b.data.active
  }).select('id').single();
  if (error) return fail(500, 'server_error', 'Could not create the service.');
  await admin().from('audit_logs').insert({ actor_id: g.s.userId, salon_id: g.s.salonId, action: 'service.create', entity: 'service', entity_id: data.id });
  return ok({ id: data.id }, 201);
}
