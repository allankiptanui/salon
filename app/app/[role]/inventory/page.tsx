import Link from 'next/link';
import { requireRole } from '@/lib/session';
import { admin } from '@/lib/supabase/admin';
import { can } from '@/lib/permissions';
import { PageHeader } from '@/components/ui/page-header';
import { StatCard } from '@/components/ui/stat-card';
import { EmptyState } from '@/components/ui/empty-state';
import { Pagination } from '@/components/ui/pagination';
import { StockPill } from '@/components/inventory/stock-pill';
import { ProductForm } from '@/components/inventory/product-form';
import { StockChangeForm, TransferForm, type AvailableMap } from '@/components/inventory/stock-forms';
import { CategoryManager, LocationManager } from '@/components/inventory/setup-manager';
import {
  MOVEMENT_LABELS, MOVEMENT_TYPES, PRODUCT_TYPES, formatNairobi, formatQuantity, minorToKes, movementListQuery, productListQuery,
  resolveBranchScope, stockStatus, visibleProductTypes
} from '@/lib/salon/inventory';
import { listMovements, listProducts, loadBalances, loadOverview, totalsByProduct } from '@/lib/salon/inventory-server';

export const dynamic = 'force-dynamic';
type SP = Record<string, string | undefined>;
const TYPE_LABEL: Record<string, string> = { retail: 'Retail', backbar: 'Backbar', both: 'Retail + backbar' };
const VIEW_LABEL: Record<string, string> = { overview: 'Overview', products: 'Products', stock: 'Stock & transfers', movements: 'Stock ledger', setup: 'Categories & locations' };

export default async function InventoryPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const s = await requireRole(['staff', 'receptionist', 'manager', 'admin']);
  const raw = await searchParams;
  const sp: SP = Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]));
  const types = visibleProductTypes(s.role);
  const manages = can(s.role, 'inventory:manage');
  const seesLedger = can(s.role, 'inventory:view_ledger');
  const seesCost = can(s.role, 'inventory:view_cost');
  if (!types) return <EmptyState title="Inventory is not available for your role" />;

  const tabs = manages ? ['overview', 'products', 'stock', ...(seesLedger ? ['movements'] : []), 'setup'] : ['products'];
  const view = tabs.includes(sp.view ?? '') ? (sp.view as string) : tabs[0];
  const scope = resolveBranchScope(s.branchIds, sp.branch);
  const base = `/app/${s.role}/inventory`;
  const link = (over: Record<string, string | number | undefined>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...sp, ...over })) if (v !== undefined && v !== '') p.set(k, String(v));
    return `${base}?${p.toString()}`;
  };

  const db = admin();
  const { data: branchRows } = await db.from('salon_branches').select('id,name').eq('salon_id', s.salonId).eq('active', true).in('id', s.branchIds).order('name');
  const branches = (branchRows ?? []) as { id: string; name: string }[];
  const branchName = (id: string) => branches.find((b) => b.id === id)?.name ?? 'Branch';

  const header = <PageHeader title="Inventory" description={manages
    ? 'Branch-level stock for retail and professional products. Every change is recorded in a permanent ledger, valued at weighted average cost.'
    : 'Product availability for your branch.'} />;
  const tabNav = tabs.length > 1 && (
    <nav aria-label="Inventory sections" className="mb-6 flex flex-wrap gap-2">
      {tabs.map((t) => <Link key={t} href={`${base}?view=${t}${sp.branch ? `&branch=${sp.branch}` : ''}`} aria-current={t === view ? 'page' : undefined}
        className={t === view ? 'btn btn-sm' : 'btn-ghost btn-sm'}>{VIEW_LABEL[t]}</Link>)}
    </nav>
  );
  const branchFilter = branches.length > 1 && (
    <form method="get" className="card mb-6 flex flex-wrap items-end gap-2">
      <input type="hidden" name="view" value={view} />
      <label className="text-sm">Branch
        <select name="branch" className="field mt-1" defaultValue={sp.branch ?? ''}>
          <option value="">All my branches</option>
          {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
        </select>
      </label>
      <button className="btn-ghost">Apply</button>
    </form>
  );
  if (!scope.ok) return <>{header}{tabNav}<EmptyState title="No branch access" text="You are not assigned to a branch yet. Ask a manager to assign you." /></>;

  // ------------------------------------------------------------------ overview
  if (view === 'overview') {
    let overview; let recent;
    try {
      overview = await loadOverview(db, s, scope.branchIds, types, { withCost: seesCost, withLedger: false });
      const r = await listMovements(db, s, movementListQuery.parse({ page: 1, pageSize: 8 }), scope.branchIds);
      recent = r.ok ? r.value.items : [];
    } catch {
      return <>{header}{tabNav}<p className="card text-sm text-danger">Inventory figures could not be loaded. Please refresh.</p></>;
    }
    const units = Object.entries(overview.unitsByMeasure).filter(([, v]) => v > 0).map(([u, v]) => `${formatQuantity(v)} ${u}`).join(' · ') || '0';
    return <>
      {header}{tabNav}{branchFilter}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <StatCard label="Active products" value={overview.activeProducts} />
        <StatCard label="Stock on hand" value={units} hint="Totals are kept per unit of measure" />
        {seesCost && <StatCard label="Inventory value" value={minorToKes(overview.valuationMinor ?? 0)} hint="Weighted average cost" />}
        <StatCard label="Low stock" value={overview.low.length} hint="At or below reorder level" />
        <StatCard label="Out of stock" value={overview.out.length} />
      </div>
      {overview.truncated && <p className="mt-3 text-xs text-muted">Figures cover the first 10,000 products and 20,000 stock rows.</p>}
      <section className="mt-8"><h2 className="label mb-3">Branch comparison</h2>
        <div className="card overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr className="border-b border-line text-muted"><th className="py-2">Branch</th><th>Products in stock</th>{seesCost && <th>Value</th>}</tr></thead>
          <tbody>{overview.branches.map((b) => <tr key={b.id} className="border-b border-line last:border-0"><td className="py-2">{b.name}</td><td>{b.skus}</td>{seesCost && <td>{minorToKes(b.valuationMinor ?? 0)}</td>}</tr>)}</tbody></table></div></section>
      <div className="mt-8 grid gap-6 lg:grid-cols-2">
        {([['Needs reordering', overview.low], ['Out of stock', overview.out]] as const).map(([title, list]) => (
          <section key={title}><h2 className="label mb-3">{title}</h2>
            {list.length === 0 ? <p className="card text-sm text-muted">Nothing here.</p> : (
              <ul className="card divide-y divide-line">{list.slice(0, 10).map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                  <Link className="font-medium underline-offset-2 hover:underline" href={`${base}/${p.id}`}>{p.name}</Link>
                  <span className="text-muted">{formatQuantity(p.onHand)} / reorder at {formatQuantity(p.reorder_level)} {p.unit_of_measure}</span>
                </li>))}</ul>)}
          </section>))}
      </div>
      {seesLedger && <section className="mt-8"><h2 className="label mb-3">Recent stock movements</h2>
        {recent.length === 0 ? <p className="card text-sm text-muted">No stock movements yet.</p> : <MovementTable rows={recent} seesCost={seesCost} branchName={branchName} />}
        <p className="mt-2 text-sm"><Link className="underline" href={`${base}?view=movements`}>View the full ledger</Link></p></section>}
    </>;
  }

  // ------------------------------------------------------------------ products
  if (view === 'products') {
    const parsed = productListQuery.safeParse(sp);
    const q = parsed.success ? parsed.data : productListQuery.parse({});
    const [{ data: cats }, result] = await Promise.all([
      db.from('inventory_categories').select('id,name,active').eq('salon_id', s.salonId).order('name'),
      listProducts(db, s, q, scope.branchIds, types)
    ]);
    const categories = ((cats ?? []) as { id: string; name: string; active: boolean }[]);
    if (!result.ok) return <>{header}{tabNav}<p className="card text-sm text-danger">Products could not be loaded. Please refresh.</p></>;
    const { items, total } = result.value;
    const pages = Math.max(1, Math.ceil(total / q.pageSize));
    const catName = (id: string | null) => categories.find((c) => c.id === id)?.name ?? '—';
    return <>
      {header}{tabNav}
      {manages && <details className="card mb-6"><summary className="cursor-pointer font-display text-xl font-semibold">Add a product</summary>
        <div className="mt-4"><ProductForm categories={categories.filter((c) => c.active)} /></div></details>}
      {branchFilter}
      <form method="get" className="card mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <input type="hidden" name="view" value="products" />
        {sp.branch && <input type="hidden" name="branch" value={sp.branch} />}
        <label className="text-sm sm:col-span-2">Search name, SKU or barcode<input name="q" className="field mt-1" defaultValue={q.q ?? ''} maxLength={80} /></label>
        <label className="text-sm">Category<select name="category" className="field mt-1" defaultValue={q.category ?? ''}><option value="">All</option>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
        {types.length > 1 && <label className="text-sm">Type<select name="type" className="field mt-1" defaultValue={q.type ?? ''}><option value="">All</option>{PRODUCT_TYPES.map((t) => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}</select></label>}
        <label className="text-sm">Stock<select name="stock" className="field mt-1" defaultValue={q.stock ?? ''}><option value="">Any</option><option value="low">Low stock</option><option value="out">Out of stock</option></select></label>
        {manages && <label className="text-sm">Status<select name="status" className="field mt-1" defaultValue={q.status}><option value="active">Active</option><option value="archived">Archived</option><option value="all">All</option></select></label>}
        <div className="flex items-end gap-2"><button className="btn">Filter</button><Link className="btn-ghost" href={`${base}?view=products`}>Clear</Link></div>
      </form>
      {items.length === 0 ? <EmptyState title="No products found" text={manages ? 'Add your first product or adjust the filters.' : 'Try a different search.'} /> : (
        <div className="card overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr className="border-b border-line text-muted">
          <th className="py-2">Product</th><th>Category</th><th>Type</th><th>On hand</th><th>Status</th><th>Reorder at</th>{seesCost && <th>Cost</th>}<th>Price</th>
        </tr></thead><tbody>{items.map((p) => (
          <tr key={p.id} className={`border-b border-line last:border-0 ${p.active ? '' : 'opacity-60'}`}>
            <td className="py-2"><Link className="font-medium underline-offset-2 hover:underline" href={`${base}/${p.id}`}>{p.name}</Link>
              <span className="block text-xs text-muted">{p.sku}{p.barcode ? ` · ${p.barcode}` : ''}{p.brand ? ` · ${p.brand}` : ''}{p.active ? '' : ' · Archived'}</span></td>
            <td>{catName(p.category_id)}</td><td>{TYPE_LABEL[p.product_type]}</td>
            <td>{formatQuantity(p.on_hand)} {p.unit_of_measure}</td><td><StockPill status={p.stock_status} /></td>
            <td>{formatQuantity(p.reorder_level)}</td>{seesCost && <td>{minorToKes(p.purchase_cost_minor)}</td>}
            <td>{p.product_type === 'backbar' ? '—' : minorToKes(p.retail_price_minor)}</td>
          </tr>))}</tbody></table></div>)}
      <Pagination page={q.page} pages={pages} href={(n) => link({ view: 'products', page: n })} />
    </>;
  }

  // ------------------------------------------------------------------ setup (categories and locations)
  if (view === 'setup' && manages) {
    const [{ data: cats }, { data: locs }] = await Promise.all([
      db.from('inventory_categories').select('id,name,active').eq('salon_id', s.salonId).order('name'),
      db.from('inventory_locations').select('id,branch_id,name,location_type,active').eq('salon_id', s.salonId).in('branch_id', scope.branchIds).order('name')
    ]);
    return <>{header}{tabNav}<div className="grid gap-6 lg:grid-cols-2">
      <CategoryManager categories={(cats ?? []) as never[]} /><LocationManager locations={(locs ?? []) as never[]} branches={branches} />
    </div></>;
  }

  // ------------------------------------------------------------------ stock & transfers
  if (view === 'stock' && manages) {
    const [{ data: prods }, { data: locsScope }, { data: locsAll }, balances] = await Promise.all([
      db.from('inventory_products').select('id,sku,name,unit_of_measure,reorder_level').eq('salon_id', s.salonId).eq('active', true).order('name').limit(2000),
      db.from('inventory_locations').select('id,branch_id,name').eq('salon_id', s.salonId).eq('active', true).in('branch_id', scope.branchIds).order('name'),
      db.from('inventory_locations').select('id,branch_id,name').eq('salon_id', s.salonId).eq('active', true).order('name'),
      loadBalances(db, s.salonId, scope.branchIds)
    ]);
    if (balances.error) return <>{header}{tabNav}<p className="card text-sm text-danger">Stock could not be loaded. Please refresh.</p></>;
    const products = (prods ?? []) as { id: string; sku: string; name: string; unit_of_measure: string; reorder_level: string }[];
    const { data: allBranches } = await db.from('salon_branches').select('id,name').eq('salon_id', s.salonId).eq('active', true);
    const allBranchName = (id: string) => (allBranches ?? []).find((b: { id: string }) => b.id === id)?.name ?? 'Branch';
    const withBranch = (l: { id: string; branch_id: string; name: string }) => ({ id: l.id, name: l.name, branch_name: allBranchName(l.branch_id) });
    const locationsScope = ((locsScope ?? []) as { id: string; branch_id: string; name: string }[]).map(withBranch);
    const locationsAll = ((locsAll ?? []) as { id: string; branch_id: string; name: string }[]).map(withBranch);
    const available: AvailableMap = {};
    for (const b of balances.data ?? []) available[`${b.location_id}:${b.product_id}`] = Number(b.quantity_on_hand);
    const totals = totalsByProduct(balances.data ?? []);
    const byId = new Map(products.map((p) => [p.id, p]));
    const locName = new Map(locationsAll.map((l) => [l.id, `${l.name} · ${l.branch_name}`]));
    const rows = (balances.data ?? []).filter((b) => byId.has(b.product_id)).sort((a, b) => (byId.get(a.product_id)!.name).localeCompare(byId.get(b.product_id)!.name));
    return <>
      {header}{tabNav}{branchFilter}
      {locationsScope.length === 0 ? <EmptyState title="Add a stock location first" text="Stock is kept in locations such as a stockroom. Create one under Categories & locations."
        action={<Link className="btn" href={`${base}?view=setup`}>Set up locations</Link>} /> : (
        <div className="mb-8 grid gap-6 xl:grid-cols-2">
          <StockChangeForm products={products} locations={locationsScope} available={available} />
          <TransferForm products={products} locations={locationsAll} sourceLocationIds={locationsScope.map((l) => l.id)} available={available} />
        </div>)}
      <h2 className="label mb-3">Stock by location</h2>
      {rows.length === 0 ? <EmptyState title="No stock recorded yet" text="Record an opening balance to start tracking stock at a location." /> : (
        <div className="card overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr className="border-b border-line text-muted"><th className="py-2">Product</th><th>Location</th><th>On hand</th><th>Product status</th></tr></thead>
          <tbody>{rows.map((b) => { const p = byId.get(b.product_id)!; return (
            <tr key={`${b.location_id}:${b.product_id}`} className="border-b border-line last:border-0">
              <td className="py-2"><Link className="font-medium underline-offset-2 hover:underline" href={`${base}/${p.id}`}>{p.name}</Link><span className="block text-xs text-muted">{p.sku}</span></td>
              <td>{locName.get(b.location_id) ?? '—'}</td><td>{formatQuantity(b.quantity_on_hand)} {p.unit_of_measure}</td>
              <td><StockPill status={stockStatus(totals.get(p.id) ?? 0, Number(p.reorder_level))} /></td></tr>); })}</tbody></table></div>)}
    </>;
  }

  // ------------------------------------------------------------------ ledger
  if (view === 'movements' && seesLedger) {
    const parsed = movementListQuery.safeParse({
      ...sp, from: sp.from ? `${sp.from}T00:00:00+03:00` : undefined, to: sp.to ? `${sp.to}T23:59:59.999+03:00` : undefined
    });
    const q = parsed.success ? parsed.data : movementListQuery.parse({});
    const [{ data: prods }, result] = await Promise.all([
      db.from('inventory_products').select('id,name,sku').eq('salon_id', s.salonId).order('name').limit(2000),
      listMovements(db, s, q, scope.branchIds)
    ]);
    if (!result.ok) return <>{header}{tabNav}<p className="card text-sm text-danger">The ledger could not be loaded. Please refresh.</p></>;
    const pages = Math.max(1, Math.ceil(result.value.total / q.pageSize));
    return <>
      {header}{tabNav}{branchFilter}
      <form method="get" className="card mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <input type="hidden" name="view" value="movements" />{sp.branch && <input type="hidden" name="branch" value={sp.branch} />}
        <label className="text-sm">Product<select name="product" className="field mt-1" defaultValue={q.product ?? ''}><option value="">All</option>{(prods ?? []).map((p: { id: string; name: string; sku: string }) => <option key={p.id} value={p.id}>{p.name} ({p.sku})</option>)}</select></label>
        <label className="text-sm">Type<select name="type" className="field mt-1" defaultValue={q.type ?? ''}><option value="">All</option>{MOVEMENT_TYPES.map((t) => <option key={t} value={t}>{MOVEMENT_LABELS[t]}</option>)}</select></label>
        <label className="text-sm">From (Nairobi)<input type="date" name="from" className="field mt-1" defaultValue={sp.from ?? ''} /></label>
        <label className="text-sm">To (Nairobi)<input type="date" name="to" className="field mt-1" defaultValue={sp.to ?? ''} /></label>
        <div className="flex items-end gap-2"><button className="btn">Filter</button><Link className="btn-ghost" href={`${base}?view=movements`}>Clear</Link></div>
      </form>
      {result.value.items.length === 0 ? <EmptyState title="No movements match" text="Adjust the filters or record stock." /> : <MovementTable rows={result.value.items} seesCost={seesCost} branchName={branchName} />}
      <p className="mt-3 text-xs text-muted">The ledger is permanent: entries cannot be edited or deleted. Mistakes are corrected with a new movement.</p>
      <Pagination page={q.page} pages={pages} href={(n) => link({ view: 'movements', page: n })} />
    </>;
  }
  return <>{header}{tabNav}<EmptyState title="Section not available" /></>;
}

function MovementTable({ rows, seesCost, branchName }: { rows: Record<string, any>[]; seesCost: boolean; branchName: (id: string) => string }) {
  return (
    <div className="card overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr className="border-b border-line text-muted">
      <th className="py-2">When (Nairobi)</th><th>Product</th><th>Type</th><th>Change</th><th>Balance after</th>{seesCost && <th>Unit cost</th>}<th>Branch</th><th>By</th><th>Reason</th>
    </tr></thead><tbody>{rows.map((m) => (
      <tr key={m.id} className="border-b border-line align-top last:border-0">
        <td className="py-2 whitespace-nowrap">{formatNairobi(m.created_at)}</td>
        <td>{m.product?.name ?? '—'}<span className="block text-xs text-muted">{m.product?.sku}</span></td>
        <td>{MOVEMENT_LABELS[m.movement_type] ?? m.movement_type}</td>
        <td className={Number(m.quantity_delta) < 0 ? 'font-medium text-danger' : 'font-medium text-ok'}>{Number(m.quantity_delta) > 0 ? '+' : ''}{formatQuantity(m.quantity_delta)} {m.product?.unit_of_measure}</td>
        <td>{formatQuantity(m.balance_after)}</td>{seesCost && <td>{minorToKes(m.unit_cost_minor, { decimals: 2 })}</td>}
        <td>{branchName(m.branch_id)}</td><td>{m.actor_name ?? '—'}</td><td className="max-w-xs text-muted">{m.reason ?? '—'}</td>
      </tr>))}</tbody></table></div>
  );
}
