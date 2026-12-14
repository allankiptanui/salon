import { z } from 'zod';
import { admin } from '@/lib/supabase/admin';
import { guard, ok, fail, dbFail } from '@/lib/api';
import { can } from '@/lib/permissions';
import { locationBody } from '@/lib/salon/inventory';
import { audit, branchScopeOr403, catalogueDbFail, parseBody } from '@/lib/salon/inventory-server';

const COLUMNS = 'id,branch_id,name,location_type,active,created_at,updated_at';

export async function GET(req: Request) {
  const g = await guard('inventory:view');
  if ('res' in g) return g.res;
  const { s } = g;
  const scope = branchScopeOr403(s, new URL(req.url).searchParams.get('branch'));
  if ('res' in scope) return scope.res;
  let q = admin().from('inventory_locations').select(COLUMNS).eq('salon_id', s.salonId).in('branch_id', scope.branchIds).order('name');
  if (!can(s.role, 'inventory:manage')) q = q.eq('active', true);
  const { data, error } = await q;
  if (error) return dbFail(error);
  return ok({ items: data ?? [] });
}

export async function POST(req: Request) {
  const g = await guard('inventory:manage', { limit: 30 });
  if ('res' in g) return g.res;
  const { s } = g;
  const body = await parseBody(req, locationBody);
  if ('res' in body) return body.res;
  const v = body.data as z.infer<typeof locationBody>;
  // the branch must be one this user is assigned to (admins: every active branch) in their own salon
  if (!s.branchIds.includes(v.branchId)) return fail(403, 'branch_forbidden', 'You do not have access to that branch.');
  const db = admin();
  const { data, error } = await db.from('inventory_locations').insert({ salon_id: s.salonId, branch_id: v.branchId, name: v.name, location_type: v.locationType })
    .select(COLUMNS).single();
  if (error) return catalogueDbFail(error);
  await audit(db, s, 'inventory.location.created', 'inventory_location', data.id, { branch_id: v.branchId, name: v.name });
  return ok(data, 201);
}
