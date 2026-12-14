import { z } from 'zod';
import { admin } from '@/lib/supabase/admin';
import { guard, ok, fail, dbFail } from '@/lib/api';
import { signedDelta, stockChangeBody } from '@/lib/salon/inventory';
import { parseBody } from '@/lib/salon/inventory-server';

// Opening balance, adjustment, damaged stock and wastage. The browser sends a positive quantity and an operation type;
// the server derives the sign, the salon, the actor, and checks branch access before the transactional function runs.
export async function POST(req: Request) {
  const g = await guard('inventory:adjust', { limit: 30 });
  if ('res' in g) return g.res;
  const { s } = g;
  const body = await parseBody(req, stockChangeBody);
  if ('res' in body) return body.res;
  const v = body.data as z.infer<typeof stockChangeBody>;
  const db = admin();

  const { data: loc, error: locError } = await db.from('inventory_locations').select('id,branch_id').eq('id', v.locationId).eq('salon_id', s.salonId).maybeSingle();
  if (locError) return dbFail(locError);
  if (!loc || !s.branchIds.includes(loc.branch_id)) return fail(403, 'branch_forbidden', 'You do not have access to that location.');

  const { data, error } = await db.rpc('record_inventory_stock_change_for_salon', {
    p_actor: s.userId, p_salon: s.salonId, p_location: v.locationId, p_product: v.productId, p_type: v.type,
    p_delta: signedDelta(v), p_unit_cost: v.unitCostMinor ?? null, p_reason: v.reason || null, p_key: v.idempotencyKey
  });
  if (error) return dbFail(error);
  return ok(data, data?.replayed ? 200 : 201);
}
