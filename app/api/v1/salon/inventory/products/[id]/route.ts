import { z } from 'zod';
import { admin } from '@/lib/supabase/admin';
import { guard, ok, fail, dbFail } from '@/lib/api';
import { productPatchBody, redactCosts, visibleProductTypes } from '@/lib/salon/inventory';
import { PRODUCT_COLUMNS as COLUMNS, audit, branchScopeOr403, catalogueDbFail, loadProductDetail, parseBody } from '@/lib/salon/inventory-server';
const isUuid = (v: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: Ctx) {
  const g = await guard('inventory:view');
  if ('res' in g) return g.res;
  const { s } = g;
  const { id } = await params;
  const types = visibleProductTypes(s.role);
  if (!types || !isUuid(id)) return fail(404, 'not_found', 'Product not found.');
  const scope = branchScopeOr403(s, null);
  if ('res' in scope) return scope.res;
  const result = await loadProductDetail(admin(), s, id, scope.branchIds, types);
  if (!result.ok) return dbFail(result.error);
  if (!result.value) return fail(404, 'not_found', 'Product not found.');
  return ok(result.value);
}

export async function PATCH(req: Request, { params }: Ctx) {
  const g = await guard('inventory:manage', { limit: 30 });
  if ('res' in g) return g.res;
  const { s } = g;
  const { id } = await params;
  if (!isUuid(id)) return fail(404, 'not_found', 'Product not found.');
  const body = await parseBody(req, productPatchBody);
  if ('res' in body) return body.res;
  const v = body.data as z.infer<typeof productPatchBody>;
  const db = admin();

  const { data: existing, error: loadError } = await db.from('inventory_products').select(COLUMNS).eq('id', id).eq('salon_id', s.salonId).maybeSingle();
  if (loadError) return dbFail(loadError);
  if (!existing) return fail(404, 'not_found', 'Product not found.');
  if (v.categoryId) {
    const { data: cat } = await db.from('inventory_categories').select('id').eq('id', v.categoryId).eq('salon_id', s.salonId).eq('active', true).maybeSingle();
    if (!cat) return fail(400, 'invalid_category', 'Choose an active category from this salon.');
  }
  const patch: Record<string, unknown> = { updated_by: s.userId };
  const map: Record<string, string> = {
    sku: 'sku', barcode: 'barcode', name: 'name', description: 'description', categoryId: 'category_id', brand: 'brand',
    unitOfMeasure: 'unit_of_measure', productType: 'product_type', purchaseCostMinor: 'purchase_cost_minor',
    retailPriceMinor: 'retail_price_minor', reorderLevel: 'reorder_level', active: 'active'
  };
  for (const [k, col] of Object.entries(map)) if ((v as Record<string, unknown>)[k] !== undefined) patch[col] = (v as Record<string, unknown>)[k];
  const { data, error } = await db.from('inventory_products').update(patch).eq('id', id).eq('salon_id', s.salonId).select(COLUMNS).single();
  if (error) return catalogueDbFail(error);
  const changed = Object.keys(patch).filter((c) => c !== 'updated_by' && (existing as Record<string, unknown>)[c] !== (data as Record<string, unknown>)[c]);
  const archived = changed.includes('active');
  await audit(db, s, archived ? (data.active ? 'inventory.product.restored' : 'inventory.product.archived') : 'inventory.product.updated',
    'inventory_product', id, { changed });
  return ok(redactCosts(data, s.role));
}

// Products with stock history are never hard-deleted; DELETE archives the product and keeps every transaction.
export async function DELETE(_req: Request, { params }: Ctx) {
  const g = await guard('inventory:manage', { limit: 30 });
  if ('res' in g) return g.res;
  const { s } = g;
  const { id } = await params;
  if (!isUuid(id)) return fail(404, 'not_found', 'Product not found.');
  const db = admin();
  const { data, error } = await db.from('inventory_products').update({ active: false, updated_by: s.userId })
    .eq('id', id).eq('salon_id', s.salonId).select('id,active,archived_at').maybeSingle();
  if (error) return dbFail(error);
  if (!data) return fail(404, 'not_found', 'Product not found.');
  await audit(db, s, 'inventory.product.archived', 'inventory_product', id, {});
  return ok(data);
}
