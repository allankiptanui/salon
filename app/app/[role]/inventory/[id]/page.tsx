import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireRole } from '@/lib/session';
import { admin } from '@/lib/supabase/admin';
import { can } from '@/lib/permissions';
import { PageHeader } from '@/components/ui/page-header';
import { StatCard } from '@/components/ui/stat-card';
import { StockPill } from '@/components/inventory/stock-pill';
import { ProductForm } from '@/components/inventory/product-form';
import { ArchiveProductButton } from '@/components/inventory/archive-product-button';
import { MOVEMENT_LABELS, formatNairobi, formatQuantity, minorToKes, resolveBranchScope, visibleProductTypes } from '@/lib/salon/inventory';
import { loadProductDetail } from '@/lib/salon/inventory-server';

export const dynamic = 'force-dynamic';
const TYPE_LABEL: Record<string, string> = { retail: 'Retail', backbar: 'Backbar', both: 'Retail + backbar' };
const isUuid = (v: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

export default async function ProductDetail({ params }: { params: Promise<{ role: string; id: string }> }) {
  const s = await requireRole(['staff', 'receptionist', 'manager', 'admin']);
  const { id } = await params;
  const types = visibleProductTypes(s.role);
  const scope = resolveBranchScope(s.branchIds, null);
  if (!types || !scope.ok || !isUuid(id)) notFound();
  const db = admin();
  const result = await loadProductDetail(db, s, id, scope.branchIds, types);
  if (!result.ok) return <p className="card text-sm text-danger">This product could not be loaded. Please refresh.</p>;
  if (!result.value) notFound();
  const d = result.value;
  const p = d.product as Record<string, any>;
  const manages = can(s.role, 'inventory:manage');
  const seesCost = can(s.role, 'inventory:view_cost');
  const seesLedger = can(s.role, 'inventory:view_ledger');

  const [{ data: branchRows }, { data: cats }, { count: movementCount }, { data: actors }] = await Promise.all([
    db.from('salon_branches').select('id,name').eq('salon_id', s.salonId).in('id', s.branchIds),
    db.from('inventory_categories').select('id,name,active').eq('salon_id', s.salonId).order('name'),
    manages ? db.from('inventory_movements').select('id', { count: 'exact', head: true }).eq('salon_id', s.salonId).eq('product_id', id) : Promise.resolve({ count: 0 }),
    (() => {
      const ids = [...new Set([...(d.movements as { actor_id: string }[]).map((m) => m.actor_id), ...(d.price_history as { changed_by: string | null }[]).map((h) => h.changed_by).filter(Boolean) as string[]])];
      return ids.length ? db.from('profiles').select('id,full_name').in('id', ids) : Promise.resolve({ data: [] });
    })()
  ]);
  const branchName = (bid: string) => (branchRows ?? []).find((b: { id: string }) => b.id === bid)?.name ?? 'Branch';
  const locName = (lid: string) => (d.locations as { id: string; name: string }[]).find((l) => l.id === lid)?.name ?? 'Location';
  const actorName = (uid: string | null) => (actors ?? []).find((a: { id: string }) => a.id === uid)?.full_name ?? '—';
  const categories = (cats ?? []) as { id: string; name: string; active: boolean }[];
  const category = categories.find((c) => c.id === p.category_id)?.name ?? 'Uncategorised';
  const unit = p.unit_of_measure as string;
  const stockRows = d.stock as Record<string, any>[];

  return <>
    <PageHeader title={p.name} description={`${p.sku}${p.barcode ? ` · Barcode ${p.barcode}` : ''}${p.brand ? ` · ${p.brand}` : ''} · ${category}`}
      actions={<><Link className="btn-ghost" href={`/app/${s.role}/inventory?view=products`}>← All products</Link>{manages && <ArchiveProductButton productId={id} name={p.name} active={p.active} />}</>} />
    {!p.active && <p className="mb-4 rounded-xl bg-gold/20 p-3 text-sm">This product is archived. Its stock and history are kept; restore it to use it again.</p>}
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <StatCard label="On hand (your branches)" value={`${formatQuantity(d.on_hand)} ${unit}`} />
      <div className="card"><p className="label !mb-2">Reorder status</p><StockPill status={d.stock_status} /><p className="mt-2 text-xs text-muted">Reorder at {formatQuantity(d.reorder_level)} {unit}</p></div>
      <StatCard label="Type" value={TYPE_LABEL[p.product_type]} hint={`Unit: ${unit}`} />
      <StatCard label="Retail price" value={p.product_type === 'backbar' ? '—' : minorToKes(p.retail_price_minor)} hint={seesCost ? `Reference cost ${minorToKes(p.purchase_cost_minor)}` : undefined} />
    </div>
    {p.description && <p className="mt-4 max-w-3xl text-sm text-muted">{p.description}</p>}

    <section className="mt-8"><h2 className="label mb-3">Stock by branch and location</h2>
      {stockRows.length === 0 ? <p className="card text-sm text-muted">No stock has been recorded for this product yet.</p> : (
        <div className="card overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr className="border-b border-line text-muted"><th className="py-2">Branch</th><th>Location</th><th>On hand</th>{seesCost && <th>Avg cost / {unit}</th>}</tr></thead>
          <tbody>{stockRows.map((r) => <tr key={r.location_id} className="border-b border-line last:border-0"><td className="py-2">{branchName(r.branch_id)}</td><td>{locName(r.location_id)}</td><td>{formatQuantity(r.quantity_on_hand)} {unit}</td>{seesCost && <td>{minorToKes(r.avg_unit_cost_minor, { decimals: 2 })}</td>}</tr>)}</tbody></table></div>)}
    </section>

    {seesCost && <section className="mt-8"><h2 className="label mb-3">Cost and price history</h2>
      <div className="card overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr className="border-b border-line text-muted"><th className="py-2">Changed (Nairobi)</th><th>Reference cost</th><th>Retail price</th><th>By</th></tr></thead>
        <tbody>{(d.price_history as Record<string, any>[]).map((h, i) => <tr key={i} className="border-b border-line last:border-0"><td className="py-2">{formatNairobi(h.changed_at)}</td><td>{minorToKes(h.purchase_cost_minor)}</td><td>{minorToKes(h.retail_price_minor)}</td><td>{actorName(h.changed_by)}</td></tr>)}</tbody></table></div></section>}

    {seesLedger && <section className="mt-8"><h2 className="label mb-3">Recent movements</h2>
      {(d.movements as unknown[]).length === 0 ? <p className="card text-sm text-muted">No movements yet.</p> : (
        <div className="card overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr className="border-b border-line text-muted"><th className="py-2">When (Nairobi)</th><th>Type</th><th>Change</th><th>Balance</th><th>Location</th><th>By</th><th>Reason</th></tr></thead>
          <tbody>{(d.movements as Record<string, any>[]).map((m) => <tr key={m.id} className="border-b border-line align-top last:border-0">
            <td className="py-2 whitespace-nowrap">{formatNairobi(m.created_at)}</td><td>{MOVEMENT_LABELS[m.movement_type] ?? m.movement_type}</td>
            <td className={Number(m.quantity_delta) < 0 ? 'font-medium text-danger' : 'font-medium text-ok'}>{Number(m.quantity_delta) > 0 ? '+' : ''}{formatQuantity(m.quantity_delta)} {unit}</td>
            <td>{formatQuantity(m.balance_after)}</td><td>{branchName(m.branch_id)} · {locName(m.location_id)}</td><td>{actorName(m.actor_id)}</td><td className="max-w-xs text-muted">{m.reason ?? '—'}</td></tr>)}</tbody></table></div>)}
      <p className="mt-2 text-xs text-muted">Purchase and retail sales history will appear here once procurement and retail checkout are enabled.</p>
    </section>}

    {manages && <details className="card mt-8"><summary className="cursor-pointer font-display text-xl font-semibold">Edit product</summary>
      <div className="mt-4"><ProductForm categories={categories.filter((c) => c.active || c.id === p.category_id)} unitLocked={(movementCount ?? 0) > 0}
        product={{ id, sku: p.sku, barcode: p.barcode, name: p.name, description: p.description, category_id: p.category_id, brand: p.brand, unit_of_measure: unit, product_type: p.product_type, purchase_cost_minor: p.purchase_cost_minor, retail_price_minor: p.retail_price_minor, reorder_level: p.reorder_level }} /></div></details>}
  </>;
}
