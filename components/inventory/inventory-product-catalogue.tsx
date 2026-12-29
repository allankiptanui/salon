'use client';

import { useMemo, useState } from 'react';
import { Search, PackageSearch } from 'lucide-react';
import type { InventoryReadModel } from '@/lib/salon/inventory-read';

type Product = InventoryReadModel['products'][number];

function quantity(value: string) {
  const number = Number(value);
  return Number.isFinite(number)
    ? new Intl.NumberFormat('en-KE', { maximumFractionDigits: 6 }).format(number)
    : value;
}

function statusLabel(status: string) {
  if (status === 'out_of_stock') return 'Out of stock';
  if (status === 'low_stock') return 'Low stock';
  return 'In stock';
}

function Status({ status }: { status: string }) {
  const tone = status === 'out_of_stock' ? 'border-danger/25 bg-danger/10 text-danger'
    : status === 'low_stock' ? 'border-gold/40 bg-champagne text-brand'
      : 'border-ok/25 bg-ok/10 text-ok';
  return <span className={'badge border ' + tone}>{statusLabel(status)}</span>;
}

export function InventoryProductCatalogue({ products, categories }: {
  products: Product[];
  categories: InventoryReadModel['categories'];
}) {
  const [term, setTerm] = useState('');
  const [category, setCategory] = useState('all');
  const [stock, setStock] = useState('all');

  const rows = useMemo(() => {
    const search = term.trim().toLowerCase();
    return products.flatMap((product) => {
      const variants = product.variants.length ? product.variants : [null];
      return variants.map((variant) => ({ product, variant }));
    }).filter(({ product, variant }) => {
      const matchesTerm = !search || [
        product.name, product.brand ?? '', product.categoryName,
        variant?.name ?? '', variant?.sku ?? '', variant?.unitLabel ?? ''
      ].some((value) => value.toLowerCase().includes(search));
      const matchesCategory = category === 'all'
        || (category === 'uncategorised' ? !product.categoryId : product.categoryId === category);
      const matchesStock = stock === 'all' || (variant ? variant.stockState === stock : stock === 'no_variant');
      return matchesTerm && matchesCategory && matchesStock;
    });
  }, [products, term, category, stock]);

  return (
    <section aria-labelledby="inventory-catalogue-heading" className="space-y-4">
      <div className="overflow-hidden rounded-2xl border border-line bg-card shadow-sm">
        <div className="border-b border-line bg-[#172B2A] px-4 py-3 text-white sm:px-5"><p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#D8C49B]">Loaded-page filters</p><p className="mt-1 text-sm font-medium">Refine the current product result</p></div>
        <div className="p-4 sm:p-5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-end">
          <label htmlFor="inventory-page-search" className="min-w-0 flex-1 text-sm font-medium">
            Filter this page
            <span className="relative mt-1 block">
              <Search size={17} aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
              <input id="inventory-page-search" type="search" className="field pl-10" value={term}
                onChange={(event) => setTerm(event.target.value)} placeholder="Product, brand, variant, SKU or unit" />
            </span>
          </label>
          <label htmlFor="inventory-category-filter" className="text-sm font-medium">
            Category
            <select id="inventory-category-filter" className="field mt-1 lg:w-48" value={category} onChange={(event) => setCategory(event.target.value)}>
              <option value="all">All categories</option>
              <option value="uncategorised">Uncategorised</option>
              {categories.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </label>
          <label htmlFor="inventory-stock-filter" className="text-sm font-medium">
            Stock state
            <select id="inventory-stock-filter" className="field mt-1 lg:w-48" value={stock} onChange={(event) => setStock(event.target.value)}>
              <option value="all">All stock states</option>
              <option value="in_stock">In stock</option>
              <option value="low_stock">Low stock</option>
              <option value="out_of_stock">Out of stock</option>
              <option value="no_variant">No active variant</option>
            </select>
          </label>
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
          <h2 id="inventory-catalogue-heading" className="text-sm font-semibold" aria-live="polite">{rows.length} matching variant/product rows</h2>
          {(term || category !== 'all' || stock !== 'all') && (
            <button type="button" className="action-link" onClick={() => { setTerm(''); setCategory('all'); setStock('all'); }}>Clear filters</button>
          )}
        </div>
        <p className="mt-2 text-xs text-muted">Category and stock-state filters apply to the currently loaded server page. Use the branch and product search controls above to retrieve another server page. No additional records are fetched by these local filters.</p>
        </div>
      </div>

      {rows.length === 0 ? (
        <div className="card px-6 py-12 text-center">
          <PackageSearch size={30} aria-hidden className="mx-auto text-muted" />
          <h3 className="mt-3 font-semibold">No products match these filters</h3>
          <p className="mt-1 text-sm text-muted">Clear one or more filters or change the product search above.</p>
        </div>
      ) : (
        <>
          <div className="hidden overflow-hidden rounded-2xl border border-line bg-card md:block">
            <div className="table-wrap rounded-none border-0">
              <table className="table-clean min-w-[940px]">
                <caption className="sr-only">Products, variants and usable stock in the selected branch</caption>
                <thead><tr><th scope="col">Product</th><th scope="col">Category</th><th scope="col">Variant / SKU</th><th scope="col">Base unit</th><th scope="col">Usable quantity</th><th scope="col">Reorder at</th><th scope="col">State</th><th scope="col">Packaging</th></tr></thead>
                <tbody>
                  {rows.map(({ product, variant }) => (
                    <tr key={variant?.id ?? product.id}>
                      <td><span className="font-medium">{product.name}</span>{product.brand && <span className="mt-0.5 block text-xs text-muted">{product.brand}</span>}</td>
                      <td>{product.categoryName}</td>
                      <td>{variant ? <><span className="font-medium">{variant.name}</span><span className="mt-0.5 block text-xs text-muted">{variant.sku} · {variant.trackingMode} tracking</span></> : <span className="text-muted">No active variants</span>}</td>
                      <td>{variant ? variant.unitLabel : '—'}</td>
                      <td className="tabular-nums font-medium">{variant ? quantity(variant.usableQuantity) : '—'}</td>
                      <td className="tabular-nums">{variant ? quantity(variant.reorderLevel) : '—'}</td>
                      <td>{variant ? <Status status={variant.stockState} /> : '—'}</td>
                      <td className="max-w-40 whitespace-normal text-xs text-muted">{variant?.packagingLabels.length ? variant.packagingLabels.join(', ') : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <ul className="grid gap-3 md:hidden">
            {rows.map(({ product, variant }) => (
              <li key={variant?.id ?? product.id} className="card !p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="break-words font-semibold">{product.name}</p>
                    <p className="mt-0.5 text-xs text-muted">{product.categoryName}{product.brand ? ' · ' + product.brand : ''}</p>
                  </div>
                  {variant && <Status status={variant.stockState} />}
                </div>
                {variant ? (
                  <>
                    <div className="mt-3 rounded-xl bg-bg p-3">
                      <p className="text-xs text-muted">Usable quantity</p>
                      <p className="mt-0.5 text-2xl font-semibold tabular-nums">{quantity(variant.usableQuantity)} <span className="text-sm font-medium">{variant.unitCode}</span></p>
                      <p className="mt-1 text-xs text-muted">Reorder at {quantity(variant.reorderLevel)} {variant.unitCode}</p>
                    </div>
                    <dl className="mt-3 grid grid-cols-2 gap-3 text-xs">
                      <div><dt className="text-muted">Variant</dt><dd className="mt-0.5 font-medium">{variant.name}</dd></div>
                      <div><dt className="text-muted">SKU</dt><dd className="mt-0.5 break-all font-medium">{variant.sku}</dd></div>
                      <div><dt className="text-muted">Tracking</dt><dd className="mt-0.5 font-medium capitalize">{variant.trackingMode}</dd></div>
                      <div><dt className="text-muted">Locations with usable stock</dt><dd className="mt-0.5 font-medium tabular-nums">{variant.usableLocations}</dd></div>
                    </dl>
                    {variant.packagingLabels.length > 0 && <p className="mt-3 text-xs text-muted">Packaging: {variant.packagingLabels.join(', ')}</p>}
                  </>
                ) : <p className="mt-3 text-sm text-muted">No active variants are configured for this product.</p>}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
