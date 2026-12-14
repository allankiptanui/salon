import { z } from 'zod';
import { admin } from '@/lib/supabase/admin';
import { guard, ok, dbFail } from '@/lib/api';
import { can } from '@/lib/permissions';
import { categoryBody } from '@/lib/salon/inventory';
import { audit, catalogueDbFail, parseBody } from '@/lib/salon/inventory-server';

export async function GET() {
  const g = await guard('inventory:view');
  if ('res' in g) return g.res;
  const { s } = g;
  let q = admin().from('inventory_categories').select('id,name,active,created_at,updated_at').eq('salon_id', s.salonId).order('name');
  if (!can(s.role, 'inventory:manage')) q = q.eq('active', true);
  const { data, error } = await q;
  if (error) return dbFail(error);
  return ok({ items: data ?? [] });
}

export async function POST(req: Request) {
  const g = await guard('inventory:manage', { limit: 30 });
  if ('res' in g) return g.res;
  const { s } = g;
  const body = await parseBody(req, categoryBody);
  if ('res' in body) return body.res;
  const v = body.data as z.infer<typeof categoryBody>;
  const db = admin();
  const { data, error } = await db.from('inventory_categories').insert({ salon_id: s.salonId, name: v.name })
    .select('id,name,active,created_at,updated_at').single();
  if (error) return catalogueDbFail(error);
  await audit(db, s, 'inventory.category.created', 'inventory_category', data.id, { name: v.name });
  return ok(data, 201);
}
