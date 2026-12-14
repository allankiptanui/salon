import { z } from 'zod';
import { admin } from '@/lib/supabase/admin';
import { guard, ok, fail } from '@/lib/api';
import { categoryPatchBody } from '@/lib/salon/inventory';
import { audit, catalogueDbFail, parseBody } from '@/lib/salon/inventory-server';

const isUuid = (v: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

// Rename or archive a category. Archiving keeps products and history; it only removes the category from new-product pickers.
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const g = await guard('inventory:manage', { limit: 30 });
  if ('res' in g) return g.res;
  const { s } = g;
  const { id } = await params;
  if (!isUuid(id)) return fail(404, 'not_found', 'Category not found.');
  const body = await parseBody(req, categoryPatchBody);
  if ('res' in body) return body.res;
  const v = body.data as z.infer<typeof categoryPatchBody>;
  const db = admin();
  const { data, error } = await db.from('inventory_categories').update({ ...(v.name !== undefined && { name: v.name }), ...(v.active !== undefined && { active: v.active }) })
    .eq('id', id).eq('salon_id', s.salonId).select('id,name,active,created_at,updated_at').maybeSingle();
  if (error) return catalogueDbFail(error);
  if (!data) return fail(404, 'not_found', 'Category not found.');
  await audit(db, s, v.active === false ? 'inventory.category.archived' : 'inventory.category.updated', 'inventory_category', id, v);
  return ok(data);
}
