import { z } from 'zod';
import { admin } from '@/lib/supabase/admin';
import { guard, ok, fail, dbFail } from '@/lib/api';
import { locationPatchBody } from '@/lib/salon/inventory';
import { audit, catalogueDbFail, parseBody } from '@/lib/salon/inventory-server';

const isUuid = (v: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const g = await guard('inventory:manage', { limit: 30 });
  if ('res' in g) return g.res;
  const { s } = g;
  const { id } = await params;
  if (!isUuid(id)) return fail(404, 'not_found', 'Location not found.');
  const body = await parseBody(req, locationPatchBody);
  if ('res' in body) return body.res;
  const v = body.data as z.infer<typeof locationPatchBody>;
  const db = admin();
  const { data: loc, error: loadError } = await db.from('inventory_locations').select('id,branch_id').eq('id', id).eq('salon_id', s.salonId).maybeSingle();
  if (loadError) return dbFail(loadError);
  // an unassigned branch is reported as not found so its existence is not leaked
  if (!loc || !s.branchIds.includes(loc.branch_id)) return fail(404, 'not_found', 'Location not found.');
  if (v.active === false) {
    const { data: stocked, error } = await db.from('inventory_stock_balances').select('product_id').eq('salon_id', s.salonId).eq('location_id', id).gt('quantity_on_hand', 0).limit(1);
    if (error) return dbFail(error);
    if (stocked?.length) return fail(409, 'location_has_stock', 'Move or write off the remaining stock before archiving this location.');
  }
  const { data, error } = await db.from('inventory_locations').update({
    ...(v.name !== undefined && { name: v.name }), ...(v.locationType !== undefined && { location_type: v.locationType }), ...(v.active !== undefined && { active: v.active })
  }).eq('id', id).eq('salon_id', s.salonId).select('id,branch_id,name,location_type,active,created_at,updated_at').single();
  if (error) return catalogueDbFail(error);
  await audit(db, s, v.active === false ? 'inventory.location.archived' : 'inventory.location.updated', 'inventory_location', id, v);
  return ok(data);
}
