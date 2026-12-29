import Link from 'next/link';
import { requireRole } from '@/lib/session';
import { PageHeader } from '@/components/ui/page-header';
import { StatCard } from '@/components/ui/stat-card';
import { EmptyState } from '@/components/ui/empty-state';
import { loadInventoryReadModel, InventoryReadError, type InventoryReadModel } from '@/lib/salon/inventory-read';
import { loadInventoryOperationsReadModel, InventoryOperationsReadError } from '@/lib/salon/inventory-operations-read';
import { InventoryOperations } from '@/components/inventory/inventory-operations';
import { InventoryTransferOperations } from '@/components/inventory/inventory-transfer-operations';
import { loadInventoryTransferReadModel, InventoryTransferReadError } from '@/lib/salon/inventory-transfers-read';
import { inventoryTransferMutationsEnabled } from '@/lib/salon/inventory-transfer-feature';

export const dynamic = 'force-dynamic';

type SearchParams = Record<string, string | string[] | undefined>;

function quantity(value: string): string {
  const number = Number(value);
  return Number.isFinite(number)
    ? new Intl.NumberFormat('en-KE', { maximumFractionDigits: 6 }).format(number)
    : value;
}

function statusLabel(status: string): string {
  if (status === 'out_of_stock') return 'Out of stock';
  if (status === 'low_stock') return 'Low stock';
  return 'In stock';
}

export default async function InventoryPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const session = await requireRole(['staff', 'receptionist', 'manager', 'admin']);
  const raw = await searchParams;
  const first = (value: string | string[] | undefined) => Array.isArray(value) ? value[0] : value;
  const branchId = first(raw.branchId);
  const search = (first(raw.q) ?? '').trim().slice(0, 80);
  const page = Math.max(1, Math.min(10000, Math.floor(Number(first(raw.page) ?? 1) || 1)));

  let model: InventoryReadModel;
  try {
    model = await loadInventoryReadModel(session, { branchId, search, page });
  } catch (error) {
    const denied = error instanceof InventoryReadError
      && ['inventory_forbidden', 'inventory_branch_forbidden'].includes(error.code);
    return <>
      <PageHeader title="Inventory" description="Branch-scoped product and usable-stock visibility." />
      <EmptyState title={denied ? 'Inventory access is not enabled' : 'Inventory is temporarily unavailable'}
        text={denied
          ? 'Your current salon membership or branch assignment does not grant inventory viewing access.'
          : 'The inventory view could not be loaded. Refresh the page or contact an administrator.'} />
    </>;
  }

  const rows: Array<{
    product: InventoryReadModel['products'][number];
    variant: InventoryReadModel['products'][number]['variants'][number] | null;
  }> = [];
  for (const product of model.products) {
    if (product.variants.length) {
      for (const variant of product.variants) rows.push({ product, variant });
    } else {
      rows.push({ product, variant: null });
    }
  }
  let operations = null;
  try {
    operations = await loadInventoryOperationsReadModel(session, model.branchId);
  } catch (error) {
    if (!(error instanceof InventoryOperationsReadError)) {
      console.error('[inventory] operations context unavailable');
    }
  }
  let transferOperations = null;
  if (inventoryTransferMutationsEnabled()) {
    try {
      transferOperations = await loadInventoryTransferReadModel(session, model.branchId);
    } catch (error) {
      if (!(error instanceof InventoryTransferReadError)) {
        console.error('[inventory] transfer operations context unavailable');
      }
    }
  }
  const operationVariants = model.products.flatMap((product) => product.variants.map((variant) => ({
    id: variant.id,
    name: `${product.name} · ${variant.name}`,
    sku: variant.sku,
    trackingMode: variant.trackingMode,
    unitLabel: variant.unitLabel
  })));
  const pageCount = Math.max(1, Math.ceil(model.totalProducts / model.pageSize));
  const base = `/app/${session.role}/inventory`;

  return <>
    <PageHeader title="Inventory" description="Catalogue and branch stock visibility with authorized receipt and adjustment workflows. Stock shown is usable stock only; reserved, quarantined, damaged, expired, recalled and in-transit quantities are excluded."
      actions={<span className="rounded-full border border-line px-3 py-1 text-xs text-muted">RPC controlled</span>} />
    <form method="get" className="card mb-6 flex flex-wrap items-end gap-3">
      <label className="min-w-48 flex-1 text-sm">Search products
        <input className="field mt-1" type="search" name="q" maxLength={80} defaultValue={search} placeholder="Product name" />
      </label>
      {model.branches.length > 1 && <label className="min-w-48 text-sm">Branch
        <select className="field mt-1" name="branchId" defaultValue={model.branchId}>
          {model.branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
        </select>
      </label>}
      <button className="btn" type="submit">Apply filters</button>
      <Link className="btn-ghost" href={base}>Clear</Link>
    </form>
    <div className="mb-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
      <StatCard label="Products matched" value={model.totalProducts} />
      <StatCard label="Variants on this page" value={model.totalVariants} />
      <StatCard label="Active stock locations" value={model.activeLocations} hint={model.branchName} />
      <StatCard label="Usable base quantity" value={quantity(model.totalUsableQuantity)} hint="Current page" />
      <StatCard label="Low / out of stock" value={`${model.lowStockVariants} / ${model.outOfStockVariants}`} hint="Variants on this page" />
    </div>
    {model.products.length === 0 ? <EmptyState title="No inventory products found" text="Try another product name or check the catalogue setup." /> : <>
      <div className="card overflow-x-auto">
        <table className="w-full min-w-[850px] text-left text-sm">
          <thead><tr className="border-b border-line text-muted">
            <th className="py-3 pr-3">Product</th><th className="pr-3">Category</th><th className="pr-3">Variant / SKU</th>
            <th className="pr-3">Base unit</th><th className="pr-3">Usable</th><th className="pr-3">Reorder at</th><th className="pr-3">Status</th><th>Packaging</th>
          </tr></thead>
          <tbody>{rows.map(({ product, variant }) => <tr key={variant?.id ?? product.id} className="border-b border-line last:border-0 align-top">
            <td className="py-3 pr-3"><span className="font-medium">{product.name}</span>{product.brand && <span className="block text-xs text-muted">{product.brand}</span>}</td>
            <td className="pr-3">{product.categoryName}</td>
            <td className="pr-3">{variant ? <><span className="font-medium">{variant.name}</span><span className="block text-xs text-muted">{variant.sku} · {variant.trackingMode} tracking</span></> : <span className="text-muted">No active variants</span>}</td>
            <td className="pr-3">{variant ? variant.unitLabel : '—'}</td>
            <td className="pr-3 tabular-nums">{variant ? quantity(variant.usableQuantity) : '—'}</td>
            <td className="pr-3 tabular-nums">{variant ? quantity(variant.reorderLevel) : '—'}</td>
            <td className="pr-3">{variant ? statusLabel(variant.stockState) : '—'}</td>
            <td>{variant?.packagingLabels.length ? variant.packagingLabels.slice(0, 3).join(', ') : '—'}</td>
          </tr>)}</tbody>
        </table>
      </div>
      <div className="mt-4 flex items-center justify-between text-sm text-muted">
        <span>Page {model.page} of {pageCount}</span>
        <div className="flex gap-2">
          {model.page > 1 && <Link className="btn-ghost" href={`${base}?page=${model.page - 1}&branchId=${model.branchId}&q=${encodeURIComponent(search)}`}>Previous</Link>}
          {model.page < pageCount && <Link className="btn-ghost" href={`${base}?page=${model.page + 1}&branchId=${model.branchId}&q=${encodeURIComponent(search)}`}>Next</Link>}
        </div>
      </div>
    </>}
    {operations ? <InventoryOperations
      branchId={model.branchId}
      variants={operationVariants}
      locations={operations.locations}
      custodyAccounts={operations.custodyAccounts}
      canReceiveDelivery={operations.canReceiveDelivery}
      canRequestAdjustment={operations.canRequestAdjustment}
      canApproveAdjustment={operations.canApproveAdjustment}
      adjustments={operations.adjustments}
      userId={session.userId}
    /> : <p className="mt-8 text-sm text-muted">Inventory operations are temporarily unavailable because branch permissions or operational options could not be loaded.</p>}
    {transferOperations && <InventoryTransferOperations
      branchId={model.branchId}
      variants={operationVariants}
      model={transferOperations}
      userId={session.userId}
    />}
    <p className="mt-5 text-xs text-muted">Inventory quantities are displayed in each variant’s base unit. Stock-changing actions are available only through authorized database RPCs.</p>
  </>;
}
