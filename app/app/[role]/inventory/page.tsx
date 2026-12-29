import Link from 'next/link';
import { requireRole } from '@/lib/session';
import { PageHeader } from '@/components/ui/page-header';
import { StatCard } from '@/components/ui/stat-card';
import { EmptyState } from '@/components/ui/empty-state';
import { InventoryProductCatalogue } from '@/components/inventory/inventory-product-catalogue';
import { InventoryOperations } from '@/components/inventory/inventory-operations';
import { InventoryTransferOperations } from '@/components/inventory/inventory-transfer-operations';
import { loadInventoryReadModel, InventoryReadError, type InventoryReadModel } from '@/lib/salon/inventory-read';
import { loadInventoryOperationsReadModel, InventoryOperationsReadError } from '@/lib/salon/inventory-operations-read';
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
    return (
      <div className="mx-auto max-w-6xl">
        <PageHeader title="Inventory" description="Branch-scoped product and usable-stock visibility." />
        <EmptyState title={denied ? 'Inventory access is not enabled' : 'Inventory is temporarily unavailable'}
          text={denied
            ? 'Your current salon membership or branch assignment does not grant inventory viewing access.'
            : 'The inventory view could not be loaded. Refresh the page or contact an administrator.'} />
      </div>
    );
  }

  let operations = null;
  let operationsUnavailable = false;
  try {
    operations = await loadInventoryOperationsReadModel(session, model.branchId);
  } catch (error) {
    operationsUnavailable = true;
    if (!(error instanceof InventoryOperationsReadError)) {
      console.error('[inventory] operations context unavailable');
    }
  }

  const transferEnabled = inventoryTransferMutationsEnabled();
  let transferOperations = null;
  let transferUnavailable = false;
  if (transferEnabled) {
    try {
      transferOperations = await loadInventoryTransferReadModel(session, model.branchId);
    } catch (error) {
      transferUnavailable = true;
      if (!(error instanceof InventoryTransferReadError)) {
        console.error('[inventory] transfer operations context unavailable');
      }
    }
  }

  const operationVariants = model.products.flatMap((product) => product.variants.map((variant) => ({
    id: variant.id,
    name: product.name + ' · ' + variant.name,
    sku: variant.sku,
    trackingMode: variant.trackingMode,
    unitLabel: variant.unitLabel
  })));
  const pageCount = Math.max(1, Math.ceil(model.totalProducts / model.pageSize));
  const base = '/app/' + session.role + '/inventory';
  const params = new URLSearchParams();
  if (model.branchId) params.set('branchId', model.branchId);
  if (search) params.set('q', search);
  const pageHref = (nextPage: number) => {
    const next = new URLSearchParams(params);
    next.set('page', String(nextPage));
    return base + '?' + next.toString();
  };

  return (
    <div className="mx-auto max-w-7xl space-y-7">
      <header className="mb-2 overflow-hidden rounded-3xl border border-[#294441] bg-[#172B2A] p-5 text-white shadow-sm sm:p-7">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#D8C49B]">Lilland · Branch operations</p>
          <span className="inline-flex min-h-9 items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 text-xs font-medium text-white/90"><span className="h-1.5 w-1.5 rounded-full bg-[#3E7770]" /> Server-authorized operations</span>
        </div>
        <div className="mt-4">
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Inventory</h1>
          <p className="mt-3 max-w-3xl text-sm leading-6 text-white/70">Branch-scoped product visibility, supplier receipt, controlled stock adjustments and inter-branch accountability.</p>
        </div>
      </header>

      <section aria-label="Inventory scope and search" className="overflow-hidden rounded-2xl border border-line bg-card shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 bg-[#172B2A] px-4 py-3 text-white sm:px-5">
          <div><p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#D8C49B]">Branch operations</p><p className="mt-1 text-sm font-semibold">{model.branchName}</p></div>
          <span className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1.5 text-[11px] font-medium text-white/90"><span className="h-1.5 w-1.5 rounded-full bg-[#3E7770]" /> Server-validated branch scope</span>
        </div>
        <div className="p-4 sm:p-5">
        <form method="get" action={base} className="grid gap-3 md:grid-cols-[minmax(0,1fr)_minmax(12rem,16rem)_auto] md:items-end">
          <label className="min-w-0 text-sm font-medium">
            Search products
            <input className="field mt-1" type="search" name="q" maxLength={80} defaultValue={search}
              placeholder="Search by product name" />
          </label>
          {model.branches.length > 1 ? (
            <label className="text-sm font-medium">
              Branch
              <select className="field mt-1" name="branchId" defaultValue={model.branchId}>
                {model.branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
              </select>
            </label>
          ) : <input type="hidden" name="branchId" value={model.branchId} />}
          <div className="flex gap-2">
            <button className="btn flex-1 md:flex-none" type="submit">Apply</button>
            <Link className="btn-ghost flex-1 md:flex-none" href={base}>Clear</Link>
          </div>
        </form>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
          <p className="text-xs font-medium text-muted">Search and category filters are limited to the current server page.</p>
          <p className="text-xs text-muted">Branch scope is validated against your assigned branches on the server.</p>
        </div>
        </div>
      </section>

      <section aria-label="Stock summary" className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
        <StatCard label="Products matched" value={model.totalProducts} />
        <StatCard label="Variants on this page" value={model.totalVariants} />
        <StatCard label="Active stock locations" value={model.activeLocations} hint={model.branchName} />
        <StatCard label="Usable base quantity" value={quantity(model.totalUsableQuantity)} hint="Current page only" />
        <StatCard label="Low / out of stock" value={model.lowStockVariants + ' / ' + model.outOfStockVariants} hint="Variants on current page" />
      </section>

      <nav aria-label="Inventory workspaces" className="sticky top-16 z-20 -mx-4 flex gap-2 overflow-x-auto border-y border-line bg-bg/95 px-4 py-2 shadow-sm backdrop-blur sm:-mx-6 sm:px-6 lg:-mx-10 lg:px-10">
        <a href="#catalogue" className="inline-flex min-h-11 shrink-0 items-center rounded-full bg-card px-4 text-sm font-medium text-fg shadow-sm ring-1 ring-line">Products & stock</a>
        <a href="#receiving-adjustments" className="inline-flex min-h-11 shrink-0 items-center rounded-full px-4 text-sm text-muted hover:bg-champagne">Receiving & adjustments</a>
        <a href="#transfers" className="inline-flex min-h-11 shrink-0 items-center rounded-full px-4 text-sm text-muted hover:bg-champagne">Transfers</a>
      </nav>

      <section id="catalogue" aria-labelledby="inventory-products-heading" className="scroll-mt-36 space-y-4">
        <div>
          <p className="eyebrow">Catalogue</p>
          <h2 id="inventory-products-heading" className="mt-1 font-display text-2xl font-semibold">Products and stock position</h2>
          <p className="mt-1 text-sm text-muted">Usable quantities are provided by the inventory read model. Reserved, quarantined, damaged, expired, recalled and in-transit quantities are excluded.</p>
        </div>
        {model.products.length === 0
          ? <EmptyState title="No inventory products found" text="Try another product name or check the catalogue setup." />
          : <InventoryProductCatalogue products={model.products} categories={model.categories} />}
        <div className="flex flex-col gap-3 border-t border-line pt-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-muted">Page {model.page} of {pageCount} · {model.totalProducts} products in the server result</p>
          <div className="flex gap-2">
            {model.page > 1
              ? <Link className="btn-ghost flex-1 sm:flex-none" href={pageHref(model.page - 1)}>Previous page</Link>
              : <span className="btn-ghost flex-1 opacity-40 sm:flex-none" aria-disabled="true">Previous page</span>}
            {model.page < pageCount
              ? <Link className="btn flex-1 sm:flex-none" href={pageHref(model.page + 1)}>Next page</Link>
              : <span className="btn flex-1 opacity-40 sm:flex-none" aria-disabled="true">Next page</span>}
          </div>
        </div>
      </section>

      <section id="receiving-adjustments" aria-labelledby="inventory-operations-heading" className="scroll-mt-36 space-y-4">
        <div>
          <p className="eyebrow">Stock control</p>
          <h2 id="inventory-operations-heading" className="mt-1 font-display text-2xl font-semibold">Receiving and adjustments</h2>
          <p className="mt-1 max-w-3xl text-sm text-muted">Receiving, adjustment requests, independent review and posting are separate operations. Available controls follow the current branch capabilities.</p>
        </div>
        {operations
          ? <InventoryOperations
              branchId={model.branchId}
              variants={operationVariants}
              locations={operations.locations}
              custodyAccounts={operations.custodyAccounts}
              canReceiveDelivery={operations.canReceiveDelivery}
              canRequestAdjustment={operations.canRequestAdjustment}
              canApproveAdjustment={operations.canApproveAdjustment}
              adjustments={operations.adjustments}
              userId={session.userId}
            />
          : <div className="rounded-2xl border border-line bg-card p-5" role="alert">
              <h3 className="font-semibold">Inventory operation context unavailable</h3>
              <p className="mt-1 text-sm text-muted">{operationsUnavailable
                ? 'The branch permissions or operational options could not be loaded. No receiving or adjustment action is available until this context is restored.'
                : 'Inventory operations are not available for this branch.'}</p>
            </div>}
      </section>

      <section id="transfers" aria-labelledby="inventory-transfers-heading" className="scroll-mt-36 space-y-4">
        <div>
          <p className="eyebrow">Branch movement</p>
          <h2 id="inventory-transfers-heading" className="mt-1 font-display text-2xl font-semibold">Inter-branch transfers</h2>
          <p className="mt-1 max-w-3xl text-sm text-muted">Request, independently approve at both branches, dispatch with named custody, record receipt exceptions, and reconcile shortages through the existing transfer workflow.</p>
        </div>
        {!transferEnabled ? (
          <div className="rounded-2xl border border-line bg-card p-5">
            <h3 className="font-semibold">Transfer operations are not enabled</h3>
            <p className="mt-1 text-sm text-muted">The existing transfer feature flag is currently off. No transfer actions are presented as available.</p>
          </div>
        ) : transferOperations ? (
          <InventoryTransferOperations branchId={model.branchId} variants={operationVariants}
            model={transferOperations} userId={session.userId} />
        ) : (
          <div className="rounded-2xl border border-danger/25 bg-card p-5" role="alert">
            <h3 className="font-semibold">Transfer workspace unavailable</h3>
            <p className="mt-1 text-sm text-muted">{transferUnavailable
              ? 'The transfer read model or branch capability context could not be loaded. No transfer mutation controls are shown. Retry after the service is available.'
              : 'Transfer information is currently unavailable.'}</p>
          </div>
        )}
      </section>

      <footer className="border-t border-line pt-4 text-xs text-muted">
        Inventory quantities are displayed in each variant’s base unit. All stock-changing actions remain restricted to the existing authorized database RPCs and idempotency controls. This interface does not write inventory tables directly.
      </footer>
    </div>
  );
}
