import { z } from 'zod';
import { admin } from '@/lib/supabase/admin';
import { guard, ok, fail, dbFail } from '@/lib/api';
import { productCreateBody, productListQuery, redactCosts, visibleProductTypes } from '@/lib/salon/inventory';
import { PRODUCT_COLUMNS as COLUMNS, audit, branchScopeOr403, catalogueDbFail, listProducts, parseBody, parseQuery } from '@/lib/salon/inventory-server';

export async function GET(req: Request) {
  const g = await guard('inventory:view');
  if ('res' in g) return g.res;
  const { s } = g;
  const types = visibleProductTypes(s.role);
  if (!types) return fail(403, 'forbidden', 'You are not allowed to do that.');
  const parsed = parseQuery(req, productListQuery);
  if ('res' in parsed) return parsed.res;
  const q = parsed.data as z.infer<typeof productListQuery>;
  const scope = branchScopeOr403(s, q.branch);
  if ('res' in scope) return scope.res;
  if (q.type && !types.includes(q.type)) return ok({ items: [], page: q.page, pageSize: q.pageSize, total: 0 });

  const result = await listProducts(admin(), s, q, scope.branchIds, types);
  if (!result.ok) return dbFail(result.error);
  return ok({ ...result.value, page: q.page, pageSize: q.pageSize });
}

export async function POST(req: Request) {
  const g = await guard('inventory:manage', { limit: 30 });
  if ('res' in g) return g.res;
  const { s } = g;
  const body = await parseBody(req, productCreateBody);
  if ('res' in body) return body.res;
  const v = body.data as z.infer<typeof productCreateBody>;
  const db = admin();

  if (v.categoryId) {
    const { data: cat, error } = await db.from('inventory_categories').select('id').eq('id', v.categoryId).eq('salon_id', s.salonId).eq('active', true).maybeSingle();
    if (error) return dbFail(error);
    if (!cat) return fail(400, 'invalid_category', 'Choose an active category from this salon.');
  }
  const { data, error } = await db.from('inventory_products').insert({
    salon_id: s.salonId, sku: v.sku, barcode: v.barcode, name: v.name, description: v.description, category_id: v.categoryId ?? null,
    brand: v.brand, unit_of_measure: v.unitOfMeasure, product_type: v.productType, purchase_cost_minor: v.purchaseCostMinor,
    retail_price_minor: v.retailPriceMinor, reorder_level: v.reorderLevel, created_by: s.userId, updated_by: s.userId
  }).select(COLUMNS).single();
  if (error) return catalogueDbFail(error);
  await audit(db, s, 'inventory.product.created', 'inventory_product', data.id, { sku: v.sku, name: v.name });
  return ok(redactCosts(data, s.role), 201);
}
