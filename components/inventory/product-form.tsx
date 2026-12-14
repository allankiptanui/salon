'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useToast } from '@/components/ui/toast';
import { PRODUCT_TYPES, QUANTITY_RE, UNITS, parseKesToMinor } from '@/lib/salon/inventory';
import { inventoryApi } from './api';

export type CategoryOption = { id: string; name: string };
export type ProductFormValues = {
  id: string; sku: string; barcode: string | null; name: string; description: string | null; category_id: string | null; brand: string | null;
  unit_of_measure: string; product_type: string; purchase_cost_minor: number; retail_price_minor: number; reorder_level: string | number;
};
const TYPE_LABEL: Record<string, string> = { retail: 'Retail (sold to customers)', backbar: 'Backbar (used in services)', both: 'Both retail and backbar' };
const UNIT_LABEL: Record<string, string> = { each: 'Each (units)', ml: 'Millilitres (ml)', l: 'Litres (l)', g: 'Grams (g)', kg: 'Kilograms (kg)' };
const kes = (minor: number) => (minor / 100).toFixed(2);

export function ProductForm({ categories, product, unitLocked = false, onDone }: { categories: CategoryOption[]; product?: ProductFormValues; unitLocked?: boolean; onDone?: () => void }) {
  const router = useRouter();
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [formKey, setFormKey] = useState(0);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError('');
    const f = new FormData(e.currentTarget);
    const text = (k: string) => String(f.get(k) ?? '').trim();
    const cost = parseKesToMinor(text('cost') || '0');
    const price = parseKesToMinor(text('price') || '0');
    const reorder = text('reorder') || '0';
    if (cost === null) return setError('Enter a purchase cost like 1250 or 1250.50.');
    if (price === null) return setError('Enter a retail price like 2500 or 2500.50.');
    if (!QUANTITY_RE.test(reorder)) return setError('Reorder level must be a number with at most 3 decimals.');
    const body: Record<string, unknown> = {
      sku: text('sku'), barcode: text('barcode') || null, name: text('name'), description: text('description') || null,
      categoryId: text('categoryId') || null, brand: text('brand') || null, productType: text('productType'),
      purchaseCostMinor: cost, retailPriceMinor: price, reorderLevel: reorder
    };
    if (!(product && unitLocked)) body.unitOfMeasure = text('unit');
    setBusy(true);
    const r = product
      ? await inventoryApi('PATCH', `/api/v1/salon/inventory/products/${product.id}`, body)
      : await inventoryApi('POST', '/api/v1/salon/inventory/products', body);
    setBusy(false);
    if (!r.ok) return setError(r.message);
    toast(product ? 'Product updated.' : 'Product created.');
    if (!product) setFormKey((k) => k + 1);
    onDone?.();
    router.refresh();
  }

  return (
    <form key={formKey} onSubmit={submit} className="space-y-4" noValidate>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <label className="text-sm">Product name<input name="name" className="field mt-1" required minLength={2} maxLength={160} defaultValue={product?.name} /></label>
        <label className="text-sm">SKU<input name="sku" className="field mt-1" required maxLength={64} defaultValue={product?.sku} /></label>
        <label className="text-sm">Barcode (optional)<input name="barcode" className="field mt-1" inputMode="numeric" maxLength={64} defaultValue={product?.barcode ?? ''} /></label>
        <label className="text-sm">Brand<input name="brand" className="field mt-1" maxLength={80} defaultValue={product?.brand ?? ''} /></label>
        <label className="text-sm">Category
          <select name="categoryId" className="field mt-1" defaultValue={product?.category_id ?? ''}>
            <option value="">Uncategorised</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
        <label className="text-sm">Product type
          <select name="productType" className="field mt-1" defaultValue={product?.product_type ?? 'retail'}>
            {PRODUCT_TYPES.map((t) => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}
          </select>
        </label>
        <label className="text-sm">Unit of measure
          <select name="unit" className="field mt-1" defaultValue={product?.unit_of_measure ?? 'each'} disabled={Boolean(product && unitLocked)}>
            {UNITS.map((u) => <option key={u} value={u}>{UNIT_LABEL[u]}</option>)}
          </select>
          {product && unitLocked && <span className="mt-1 block text-xs text-muted">Locked because this product already has stock history.</span>}
        </label>
        <label className="text-sm">Purchase cost per unit (KES)<input name="cost" className="field mt-1" inputMode="decimal" defaultValue={product ? kes(product.purchase_cost_minor) : ''} placeholder="0.00" /></label>
        <label className="text-sm">Retail price (KES)<input name="price" className="field mt-1" inputMode="decimal" defaultValue={product ? kes(product.retail_price_minor) : ''} placeholder="0.00" /></label>
        <label className="text-sm">Reorder level<input name="reorder" className="field mt-1" inputMode="decimal" defaultValue={product ? String(Number(product.reorder_level)) : '0'} /></label>
      </div>
      <label className="block text-sm">Description (optional)<textarea name="description" className="field mt-1 min-h-20 py-2" maxLength={2000} defaultValue={product?.description ?? ''} /></label>
      <p className="text-xs text-muted">The purchase cost is a reference price. Inventory is valued at the weighted average cost of stock actually received.</p>
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      <button className="btn" disabled={busy}>{busy ? 'Saving…' : product ? 'Save changes' : 'Create product'}</button>
    </form>
  );
}
