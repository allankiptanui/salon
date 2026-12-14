import { z } from 'zod';
import { admin } from '@/lib/supabase/admin';
import { guard, ok, fail, dbFail } from '@/lib/api';
import { transferBody } from '@/lib/salon/inventory';
import { parseBody } from '@/lib/salon/inventory-server';

// Atomic paired transfer (out + in in one transaction). The caller must be assigned to the SOURCE branch.
export async function POST(req: Request) {
  const g = await guard('inventory:transfer', { limit: 30 });
  if ('res' in g) return g.res;
  const { s } = g;
  const body = await parseBody(req, transferBody);
  if ('res' in body) return body.res;
  const v = body.data as z.infer<typeof transferBody>;
  const db = admin();

  const { data: from, error: fromError } = await db.from('inventory_locations').select('id,branch_id').eq('id', v.fromLocationId).eq('salon_id', s.salonId).maybeSingle();
  if (fromError) return dbFail(fromError);
  if (!from || !s.branchIds.includes(from.branch_id)) return fail(403, 'branch_forbidden', 'You can only transfer stock out of a branch you are assigned to.');

  const { data, error } = await db.rpc('transfer_inventory_stock_for_salon', {
    p_actor: s.userId, p_salon: s.salonId, p_from_location: v.fromLocationId, p_to_location: v.toLocationId,
    p_product: v.productId, p_quantity: v.quantity, p_reason: v.reason, p_key: v.idempotencyKey
  });
  if (error) return dbFail(error);
  return ok(data, data?.replayed ? 200 : 201);
}
