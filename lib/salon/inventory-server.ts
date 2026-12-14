// Server-only inventory helpers shared by the API routes and the inventory pages.
// Authorization context always comes from the verified session, never from the request.
import 'server-only';
import type { NextResponse } from 'next/server';
import type { z } from 'zod';
import { admin } from '@/lib/supabase/admin';
import { fail, dbFail } from '@/lib/api';
import { can } from '@/lib/permissions';
import type { Session } from '@/lib/session';
import { fetchAllPages } from '@/lib/salon/pagination';
import {
  redactCosts, resolveBranchScope, safeSearchTerm, stockStatus, valueMinor, type ProductType, type StockStatus,
  type movementListQuery as MovementListQuery, type productListQuery as ProductListQuery
} from '@/lib/salon/inventory';

export type Db = ReturnType<typeof admin>;

export async function parseBody<T extends z.ZodType>(req: Request, schema: T): Promise<{ data: z.infer<T> } | { res: NextResponse }> {
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (parsed.success) return { data: parsed.data };
  const issue = parsed.error.issues[0];
  const field = issue?.path.join('.') || 'request';
  return { res: fail(400, 'invalid', issue?.code === 'custom' ? issue.message : `Check the "${field}" field and try again.`) };
}

export function parseQuery<T extends z.ZodType>(req: Request, schema: T): { data: z.infer<T> } | { res: NextResponse } {
  const params = Object.fromEntries(new URL(req.url).searchParams.entries());
  const parsed = schema.safeParse(params);
  if (parsed.success) return { data: parsed.data };
  return { res: fail(400, 'invalid_query', 'Check the filters and try again.') };
}

export function branchScopeOr403(s: Session, requested?: string | null): { branchIds: string[] } | { res: NextResponse } {
  const scope = resolveBranchScope(s.branchIds, requested);
  if (!scope.ok) return { res: fail(403, 'branch_forbidden', 'You do not have access to that branch.') };
  return { branchIds: scope.branchIds };
}

/** Friendly messages for catalogue constraint violations; everything else goes through dbFail. */
export function catalogueDbFail(error: { message?: string; code?: string } | null) {
  const msg = error?.message ?? '';
  if (error?.code === '23505') {
    if (msg.includes('inventory_products_sku_uq')) return fail(409, 'sku_taken', 'That SKU is already used by another product.');
    if (msg.includes('inventory_products_barcode_uq')) return fail(409, 'barcode_taken', 'That barcode is already used by another product.');
    if (msg.includes('inventory_categories_active_name_uq')) return fail(409, 'category_exists', 'A category with that name already exists.');
    if (msg.includes('inventory_locations_active_name_uq')) return fail(409, 'location_exists', 'That branch already has a location with that name.');
  }
  if (error?.code === '23503') return fail(400, 'invalid_reference', 'One of the selected records is not available.');
  return dbFail(error);
}

export async function audit(db: Db, s: Session, action: string, entity: string, entityId: string, meta: Record<string, unknown> = {}) {
  const { error } = await db.from('audit_logs').insert({ actor_id: s.userId, salon_id: s.salonId, action, entity, entity_id: entityId, meta });
  if (error) console.error('[inventory] audit log failed:', action, error.message);
}

export type BalanceRow = { branch_id: string; location_id: string; product_id: string; quantity_on_hand: string | number };

export async function loadBalances(db: Db, salonId: string, branchIds: string[], opts: { productIds?: string[]; locationId?: string } = {}) {
  return fetchAllPages<BalanceRow>((from, to) => {
    let q = db.from('inventory_stock_balances').select('branch_id,location_id,product_id,quantity_on_hand')
      .eq('salon_id', salonId).in('branch_id', branchIds);
    if (opts.productIds) q = q.in('product_id', opts.productIds);
    if (opts.locationId) q = q.eq('location_id', opts.locationId);
    return q.order('product_id').order('location_id').range(from, to);
  }, { pageSize: 1000, maxRows: 20000 });
}

export async function loadAvgCosts(db: Db, salonId: string, branchIds: string[], productIds?: string[]) {
  return fetchAllPages<{ branch_id: string; product_id: string; avg_unit_cost_minor: string | number | null }>((from, to) => {
    let q = db.from('inventory_branch_costs').select('branch_id,product_id,avg_unit_cost_minor')
      .eq('salon_id', salonId).in('branch_id', branchIds);
    if (productIds) q = q.in('product_id', productIds);
    return q.order('product_id').order('branch_id').range(from, to);
  }, { pageSize: 1000, maxRows: 20000 });
}

export function totalsByProduct(rows: BalanceRow[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const r of rows) m.set(r.product_id, (m.get(r.product_id) ?? 0) + Number(r.quantity_on_hand));
  return m;
}

export type OverviewProduct = { id: string; name: string; sku: string; unit_of_measure: string; reorder_level: string | number; product_type: string };
export type Overview = {
  activeProducts: number; unitsByMeasure: Record<string, number>; valuationMinor: number | null;
  low: (OverviewProduct & { onHand: number; status: StockStatus })[];
  out: (OverviewProduct & { onHand: number; status: StockStatus })[];
  branches: { id: string; name: string; valuationMinor: number | null; skus: number }[];
  recent: Record<string, unknown>[];
  truncated: boolean;
};

/**
 * Dashboard numbers for the caller's branch scope. `types` limits visible product types by role;
 * valuation and ledger rows are only computed when the role may see them.
 */
export async function loadOverview(db: Db, s: Session, branchIds: string[], types: string[], opts: { withCost: boolean; withLedger: boolean }): Promise<Overview> {
  const [products, balances, branchRows, costs] = await Promise.all([
    fetchAllPages<OverviewProduct>((from, to) => db.from('inventory_products')
      .select('id,name,sku,unit_of_measure,reorder_level,product_type').eq('salon_id', s.salonId).eq('active', true)
      .in('product_type', types).order('name').range(from, to), { pageSize: 1000, maxRows: 10000 }),
    loadBalances(db, s.salonId, branchIds),
    db.from('salon_branches').select('id,name').eq('salon_id', s.salonId).in('id', branchIds).order('name'),
    opts.withCost ? loadAvgCosts(db, s.salonId, branchIds) : Promise.resolve({ data: [], error: null, truncated: false })
  ]);
  if (products.error || balances.error || branchRows.error || costs.error) throw new Error('inventory_overview_failed');
  const productList = products.data ?? [];
  const visible = new Set(productList.map((p) => p.id));
  const stock = (balances.data ?? []).filter((b) => visible.has(b.product_id));
  const totals = totalsByProduct(stock);
  const avg = new Map((costs.data ?? []).map((c) => [`${c.branch_id}:${c.product_id}`, c.avg_unit_cost_minor]));

  const rowsWithStatus = productList.map((p) => {
    const onHand = totals.get(p.id) ?? 0;
    return { ...p, onHand, status: stockStatus(onHand, Number(p.reorder_level)) };
  });
  const perBranch = (branchRows.data ?? []).map((b: { id: string; name: string }) => {
    const rows = stock.filter((r) => r.branch_id === b.id);
    return {
      id: b.id, name: b.name,
      skus: new Set(rows.filter((r) => Number(r.quantity_on_hand) > 0).map((r) => r.product_id)).size,
      valuationMinor: opts.withCost ? rows.reduce((n, r) => n + valueMinor(r.quantity_on_hand, avg.get(`${b.id}:${r.product_id}`) ?? null), 0) : null
    };
  });

  let recent: Record<string, unknown>[] = [];
  if (opts.withLedger) {
    const { data, error } = await db.from('inventory_movements')
      .select('id,branch_id,location_id,product_id,movement_type,quantity_delta,balance_after,reason,actor_id,created_at')
      .eq('salon_id', s.salonId).in('branch_id', branchIds).order('created_at', { ascending: false }).limit(8);
    if (error) throw new Error('inventory_overview_failed');
    recent = data ?? [];
  }
  return {
    activeProducts: productList.length,
    unitsByMeasure: rowsWithStatus.reduce<Record<string, number>>((m, r) => { m[r.unit_of_measure] = (m[r.unit_of_measure] ?? 0) + r.onHand; return m; }, {}),
    valuationMinor: opts.withCost ? perBranch.reduce((n, b) => n + (b.valuationMinor ?? 0), 0) : null,
    low: rowsWithStatus.filter((r) => r.status === 'low'),
    out: rowsWithStatus.filter((r) => r.status === 'out'),
    branches: perBranch,
    recent,
    truncated: Boolean(products.truncated || balances.truncated)
  };
}

// ---------------------------------------------------------------------------------------------
// Shared read models: used by BOTH the API routes and the server-rendered pages.
// ---------------------------------------------------------------------------------------------
export const PRODUCT_COLUMNS = 'id,sku,barcode,name,description,category_id,brand,unit_of_measure,product_type,purchase_cost_minor,retail_price_minor,reorder_level,active,archived_at,created_at,updated_at';

type ProductQuery = import('zod').infer<typeof ProductListQuery>;
type MovementQuery = import('zod').infer<typeof MovementListQuery>;
type DbResult<T> = { ok: true; value: T } | { ok: false; error: { message?: string; code?: string } };

/** Products with on-hand stock for the caller's branch scope. Costs are removed for roles without cost access. */
export async function listProducts(db: Db, s: Session, q: ProductQuery, branchIds: string[], types: ProductType[]): Promise<DbResult<{ items: Record<string, any>[]; total: number }>> {
  let query = db.from('inventory_products').select(PRODUCT_COLUMNS, { count: 'exact' }).eq('salon_id', s.salonId)
    .in('product_type', q.type ? [q.type] : types);
  if (q.status === 'active') query = query.eq('active', true);
  if (q.status === 'archived') query = query.eq('active', false);
  if (q.category) query = query.eq('category_id', q.category);
  const term = safeSearchTerm(q.q);
  if (term) query = query.or(`name.ilike.%${term}%,sku.ilike.%${term}%,barcode.eq.${term}`);
  query = query.order('name');

  // Stock-status filters depend on computed balances, so they are applied before paging in memory (bounded).
  const needsStockFilter = Boolean(q.stock);
  const from = (q.page - 1) * q.pageSize;
  const { data: rows, error, count } = needsStockFilter ? await query.limit(2000) : await query.range(from, from + q.pageSize - 1);
  if (error) return { ok: false, error };
  const ids = (rows ?? []).map((r: { id: string }) => r.id);
  const wantsCost = can(s.role, 'inventory:view_cost');

  const [balances, costs] = await Promise.all([
    ids.length ? loadBalances(db, s.salonId, branchIds, { productIds: ids }) : Promise.resolve({ data: [] as BalanceRow[], error: null, truncated: false }),
    ids.length && wantsCost ? loadAvgCosts(db, s.salonId, branchIds, ids) : Promise.resolve({ data: [], error: null, truncated: false })
  ]);
  if (balances.error) return { ok: false, error: balances.error as { message?: string } };
  if (costs.error) return { ok: false, error: costs.error as { message?: string } };
  const totals = totalsByProduct(balances.data ?? []);
  const avg = new Map((costs.data ?? []).map((c) => [`${c.branch_id}:${c.product_id}`, c.avg_unit_cost_minor]));

  let items = (rows ?? []).map((p: Record<string, any> & { id: string; reorder_level: string }) => {
    const onHand = totals.get(p.id) ?? 0;
    const value = (balances.data ?? []).filter((b) => b.product_id === p.id)
      .reduce((n, b) => n + valueMinor(b.quantity_on_hand, avg.get(`${b.branch_id}:${b.product_id}`) ?? null), 0);
    return redactCosts({ ...p, on_hand: onHand, stock_status: stockStatus(onHand, Number(p.reorder_level)), value_minor: value }, s.role);
  });
  let total = count ?? items.length;
  if (needsStockFilter) {
    items = items.filter((i: { stock_status: string }) => i.stock_status === q.stock);
    total = items.length;
    items = items.slice(from, from + q.pageSize);
  }
  return { ok: true, value: { items, total } };
}

/** The immutable ledger, newest first, with product and actor names resolved. */
export async function listMovements(db: Db, s: Session, q: MovementQuery, branchIds: string[]): Promise<DbResult<{ items: Record<string, any>[]; total: number }>> {
  const from = (q.page - 1) * q.pageSize;
  let query = db.from('inventory_movements')
    .select('id,branch_id,location_id,product_id,movement_type,quantity_delta,unit_cost_minor,balance_after,source_type,source_id,transfer_id,reason,actor_id,created_at', { count: 'exact' })
    .eq('salon_id', s.salonId).in('branch_id', branchIds);
  if (q.product) query = query.eq('product_id', q.product);
  if (q.location) query = query.eq('location_id', q.location);
  if (q.type) query = query.eq('movement_type', q.type);
  if (q.from) query = query.gte('created_at', q.from);
  if (q.to) query = query.lte('created_at', q.to);
  const { data, error, count } = await query.order('created_at', { ascending: false }).order('id', { ascending: false }).range(from, from + q.pageSize - 1);
  if (error) return { ok: false, error };
  const rows = data ?? [];
  const productIds = [...new Set(rows.map((r: { product_id: string }) => r.product_id))];
  const actorIds = [...new Set(rows.map((r: { actor_id: string }) => r.actor_id))];
  const [products, actors] = await Promise.all([
    productIds.length ? db.from('inventory_products').select('id,sku,name,unit_of_measure').eq('salon_id', s.salonId).in('id', productIds) : Promise.resolve({ data: [], error: null }),
    actorIds.length ? db.from('profiles').select('id,full_name').in('id', actorIds) : Promise.resolve({ data: [], error: null })
  ]);
  if (products.error) return { ok: false, error: products.error };
  const pm = new Map((products.data ?? []).map((p: { id: string }) => [p.id, p]));
  const am = new Map((actors.data ?? []).map((a: { id: string; full_name: string | null }) => [a.id, a.full_name]));
  const items = rows.map((r: Record<string, any> & { product_id: string; actor_id: string }) =>
    redactCosts({ ...r, product: pm.get(r.product_id) ?? null, actor_name: am.get(r.actor_id) ?? null }, s.role));
  return { ok: true, value: { items, total: count ?? items.length } };
}

/** One product with stock by branch/location, price history and recent ledger rows, per the caller's permissions. */
export async function loadProductDetail(db: Db, s: Session, id: string, branchIds: string[], types: ProductType[]): Promise<DbResult<Record<string, any> | null>> {
  // Products outside the caller's visible types are reported as missing so their existence is not leaked.
  const { data: product, error } = await db.from('inventory_products').select(PRODUCT_COLUMNS)
    .eq('id', id).eq('salon_id', s.salonId).in('product_type', types).maybeSingle();
  if (error) return { ok: false, error };
  if (!product) return { ok: true, value: null };

  const withCost = can(s.role, 'inventory:view_cost');
  const withLedger = can(s.role, 'inventory:view_ledger');
  const [balances, costs, locations, history, movements] = await Promise.all([
    loadBalances(db, s.salonId, branchIds, { productIds: [id] }),
    withCost ? loadAvgCosts(db, s.salonId, branchIds, [id]) : Promise.resolve({ data: [], error: null, truncated: false }),
    db.from('inventory_locations').select('id,branch_id,name,location_type,active').eq('salon_id', s.salonId).in('branch_id', branchIds),
    withCost ? db.from('inventory_product_price_history').select('purchase_cost_minor,retail_price_minor,changed_by,changed_at')
      .eq('salon_id', s.salonId).eq('product_id', id).order('changed_at', { ascending: false }).limit(50) : Promise.resolve({ data: [], error: null }),
    withLedger ? db.from('inventory_movements').select('id,branch_id,location_id,movement_type,quantity_delta,unit_cost_minor,balance_after,reason,actor_id,created_at')
      .eq('salon_id', s.salonId).eq('product_id', id).in('branch_id', branchIds).order('created_at', { ascending: false }).limit(50) : Promise.resolve({ data: [], error: null })
  ]);
  for (const r of [balances, costs, locations, history, movements]) if (r.error) return { ok: false, error: r.error as { message?: string } };

  const onHand = totalsByProduct(balances.data ?? []).get(id) ?? 0;
  const avg = new Map((costs.data ?? []).map((c) => [c.branch_id, c.avg_unit_cost_minor]));
  return {
    ok: true,
    value: {
      product: redactCosts(product, s.role),
      on_hand: onHand,
      stock_status: stockStatus(onHand, Number(product.reorder_level)),
      reorder_level: product.reorder_level,
      stock: (balances.data ?? []).map((b) => redactCosts({ ...b, avg_unit_cost_minor: avg.get(b.branch_id) ?? null }, s.role)),
      locations: locations.data ?? [],
      price_history: history.data ?? [],
      movements: (movements.data ?? []).map((m: Record<string, unknown>) => redactCosts(m, s.role))
    }
  };
}
