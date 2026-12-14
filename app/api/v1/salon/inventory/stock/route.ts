import { z } from 'zod';
import { admin } from '@/lib/supabase/admin';
import { guard, ok, fail, dbFail } from '@/lib/api';
import { redactCosts, stockListQuery, stockStatus, visibleProductTypes } from '@/lib/salon/inventory';
import { branchScopeOr403, loadAvgCosts, loadBalances, parseQuery, totalsByProduct } from '@/lib/salon/inventory-server';

// Read-only stock-on-hand by product and location. Quantities are never written here: stock changes only via
// the adjustments/transfers endpoints (and later receiving, sales and consumption), which post to the ledger.
export async function GET(req: Request) {
  const g = await guard('inventory:view');
  if ('res' in g) return g.res;
  const { s } = g;
  const types = visibleProductTypes(s.role);
  if (!types) return fail(403, 'forbidden', 'You are not allowed to do that.');
  const parsed = parseQuery(req, stockListQuery);
  if ('res' in parsed) return parsed.res;
  const q = parsed.data as z.infer<typeof stockListQuery>;
  const scope = branchScopeOr403(s, q.branch);
  if ('res' in scope) return scope.res;
  const db = admin();

  const { data: products, error: pe } = await db.from('inventory_products')
    .select('id,sku,name,unit_of_measure,product_type,reorder_level,active').eq('salon_id', s.salonId).in('product_type', types)
    .eq('active', true).match(q.product ? { id: q.product } : {}).order('name').limit(5000);
  if (pe) return dbFail(pe);
  const ids = (products ?? []).map((p: { id: string }) => p.id);
  if (!ids.length) return ok({ items: [] });
  const [balances, costs] = await Promise.all([
    loadBalances(db, s.salonId, scope.branchIds, { productIds: ids, locationId: q.location }),
    s.role === 'staff' || s.role === 'receptionist' ? Promise.resolve({ data: [], error: null, truncated: false }) : loadAvgCosts(db, s.salonId, scope.branchIds, ids)
  ]);
  if (balances.error) return dbFail(balances.error as { message?: string });
  const totals = totalsByProduct(balances.data ?? []);
  const byId = new Map((products ?? []).map((p: { id: string }) => [p.id, p]));
  const avg = new Map((costs.data ?? []).map((c) => [`${c.branch_id}:${c.product_id}`, c.avg_unit_cost_minor]));

  const items = (balances.data ?? []).map((b) => {
    const p = byId.get(b.product_id) as { sku: string; name: string; unit_of_measure: string; reorder_level: string } | undefined;
    const productOnHand = totals.get(b.product_id) ?? 0;
    return redactCosts({
      product_id: b.product_id, sku: p?.sku, name: p?.name, unit_of_measure: p?.unit_of_measure,
      branch_id: b.branch_id, location_id: b.location_id, quantity_on_hand: Number(b.quantity_on_hand),
      product_on_hand: productOnHand, reorder_level: p?.reorder_level,
      stock_status: stockStatus(productOnHand, Number(p?.reorder_level ?? 0)),
      avg_unit_cost_minor: avg.get(`${b.branch_id}:${b.product_id}`) ?? null
    }, s.role);
  }).filter((i: { stock_status: string }) => !q.status || i.stock_status === q.status);
  return ok({ items, truncated: Boolean(balances.truncated) });
}
