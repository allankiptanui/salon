// Server-render smoke tests for the inventory client components (no browser, no database).
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: () => {}, push: () => {} }) }));
vi.mock('@/components/ui/toast', () => ({ useToast: () => ({ toast: () => {} }) }));

import { ProductForm } from '../components/inventory/product-form';
import { ArchiveProductButton } from '../components/inventory/archive-product-button';
import { StockChangeForm, TransferForm } from '../components/inventory/stock-forms';
import { CategoryManager, LocationManager } from '../components/inventory/setup-manager';
import { StockPill } from '../components/inventory/stock-pill';

const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const products = [{ id: U(1), sku: 'TRT-1', name: 'Repair mask', unit_of_measure: 'ml' }];
const locations = [{ id: U(11), name: 'Main stockroom', branch_name: 'Westlands' }, { id: U(12), name: 'Main stockroom', branch_name: 'Karen' }];

describe('inventory components render', () => {
  it('stock pill labels', () => {
    expect(renderToStaticMarkup(h(StockPill, { status: 'out' }))).toContain('Out of stock');
    expect(renderToStaticMarkup(h(StockPill, { status: 'low' }))).toContain('Low stock');
    expect(renderToStaticMarkup(h(StockPill, { status: 'ok' }))).toContain('In stock');
  });
  it('product form: create shows every field and the valuation note', () => {
    const html = renderToStaticMarkup(h(ProductForm, { categories: [{ id: U(5), name: 'Hair treatments' }] }));
    for (const text of ['Product name', 'SKU', 'Barcode', 'Unit of measure', 'Retail price (KES)', 'Reorder level', 'Hair treatments', 'Create product', 'weighted average cost']) expect(html).toContain(text);
  });
  it('product form: editing a product with stock history locks the unit', () => {
    const product = { id: U(1), sku: 'TRT-1', barcode: null, name: 'Repair mask', description: null, category_id: null, brand: null, unit_of_measure: 'ml', product_type: 'both', purchase_cost_minor: 12550, retail_price_minor: 30000, reorder_level: '5.000' };
    const html = renderToStaticMarkup(h(ProductForm, { categories: [], product, unitLocked: true }));
    expect(html).toContain('Locked because this product already has stock history');
    expect(html).toContain('disabled=""');
    expect(html).toContain('value="125.50"');
    expect(html).toContain('Save changes');
  });
  it('archive button reflects state', () => {
    expect(renderToStaticMarkup(h(ArchiveProductButton, { productId: U(1), name: 'Repair mask', active: true }))).toContain('Archive product');
    expect(renderToStaticMarkup(h(ArchiveProductButton, { productId: U(1), name: 'Repair mask', active: false }))).toContain('Restore product');
  });
  it('stock change form renders operations and requires reason wording', () => {
    const html = renderToStaticMarkup(h(StockChangeForm, { products, locations, available: {} }));
    for (const text of ['Stock adjustment', 'Wastage', 'Damaged stock', 'Opening balance', 'Reason (required, kept in the audit trail)', 'Review and record', 'Westlands']) expect(html).toContain(text);
  });
  it('transfer form offers only the caller\'s locations as sources but every location as destination', () => {
    const html = renderToStaticMarkup(h(TransferForm, { products, locations, sourceLocationIds: [U(11)], available: {} }));
    const fromSelect = html.slice(html.indexOf('From (your branches)'), html.indexOf('>To<') > 0 ? html.indexOf('>To<') : undefined);
    expect(fromSelect).toContain('Westlands');
    expect(fromSelect).not.toContain('Karen');
    expect(html).toContain('Review transfer');
  });
  it('category and location managers render rows with rename and archive controls', () => {
    const cats = renderToStaticMarkup(h(CategoryManager, { categories: [{ id: U(5), name: 'Hair colour', active: true }, { id: U(6), name: 'Old range', active: false }] }));
    expect(cats).toContain('Hair colour'); expect(cats).toContain('Rename'); expect(cats).toContain('Archive'); expect(cats).toContain('Restore');
    const locs = renderToStaticMarkup(h(LocationManager, { locations: [{ id: U(11), branch_id: U(21), name: 'Colour station', location_type: 'backbar', active: true }], branches: [{ id: U(21), name: 'Westlands' }] }));
    expect(locs).toContain('Colour station'); expect(locs).toContain('Westlands'); expect(locs).toContain('Backbar / station');
  });
});
