import { describe, it, expect } from 'vitest';
import { can, ROLES, type Role } from '../lib/permissions';
import { NAV } from '../lib/nav';
import { DB_ERRORS } from '../lib/salon-schemas';
import {
  COST_RE, QUANTITY_RE, formatNairobi, kesToMinorString, categoryPatchBody, formatQuantity, locationBody, minorToKes, movementListQuery, parseKesToMinor,
  productCreateBody, productListQuery, productPatchBody, redactCosts, resolveBranchScope, safeSearchTerm, signedDelta,
  stockChangeBody, stockStatus, transferBody, valueMinor, visibleProductTypes
} from '../lib/salon/inventory';

const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const KEY = 'idem-key-0001';

describe('inventory permissions', () => {
  const matrix: Record<Role, Record<string, boolean>> = {
    customer: { view: false, view_cost: false, view_ledger: false, manage: false, adjust: false, transfer: false },
    staff: { view: true, view_cost: false, view_ledger: false, manage: false, adjust: false, transfer: false },
    receptionist: { view: true, view_cost: false, view_ledger: false, manage: false, adjust: false, transfer: false },
    manager: { view: true, view_cost: true, view_ledger: true, manage: true, adjust: true, transfer: true },
    admin: { view: true, view_cost: true, view_ledger: true, manage: true, adjust: true, transfer: true }
  };
  for (const role of ROLES) {
    it(`${role} has exactly the expected inventory capabilities`, () => {
      for (const [cap, expected] of Object.entries(matrix[role])) {
        expect(can(role, `inventory:${cap}` as never), `${role} inventory:${cap}`).toBe(expected);
      }
    });
  }
  it('unknown roles have no inventory access', () => {
    expect(can('owner', 'inventory:view')).toBe(false);
    expect(can(undefined, 'inventory:manage')).toBe(false);
  });
  it('shows the inventory entry to staff, reception, managers and admins but not customers', () => {
    for (const r of ['staff', 'receptionist', 'manager', 'admin'] as Role[]) expect(NAV[r].some((i) => i.path === '/inventory')).toBe(true);
    expect(NAV.customer.some((i) => i.path === '/inventory')).toBe(false);
  });
  it('maps inventory database errors to HTTP statuses ahead of the generic not_found', () => {
    const keys = Object.keys(DB_ERRORS);
    expect(keys.indexOf('location_not_found')).toBeLessThan(keys.indexOf('not_found'));
    expect(keys.indexOf('product_not_found')).toBeLessThan(keys.indexOf('not_found'));
    expect(DB_ERRORS.insufficient_stock.status).toBe(409);
    expect(DB_ERRORS.idempotency_conflict.status).toBe(409);
    expect(DB_ERRORS.reason_required.status).toBe(400);
  });
});

describe('money and quantity helpers', () => {
  it('parses KES to integer minor units without float error', () => {
    expect(parseKesToMinor('1,250.50')).toBe(125050);
    expect(parseKesToMinor('0.1')).toBe(10);
    expect(parseKesToMinor('19.99')).toBe(1999);
    expect(parseKesToMinor(4.5)).toBe(450);
    expect(parseKesToMinor('0')).toBe(0);
  });
  it('rejects negative, malformed or oversized amounts', () => {
    for (const bad of ['-1', '1.234', 'abc', '', '1e3', '1,2,3.5x', '99999999999']) expect(parseKesToMinor(bad)).toBeNull();
  });
  it('formats minor units as KES', () => {
    expect(minorToKes(125050)).toBe('KES 1,250.50');
    expect(minorToKes(10000)).toBe('KES 100');
    expect(minorToKes(null)).toBe('—');
    expect(minorToKes('450', { decimals: 2 })).toBe('KES 4.50');
    expect(minorToKes(99, { decimals: 2 })).toBe('KES 0.99');
  });
  it('values stock at quantity x average cost, rounded to whole minor units', () => {
    expect(valueMinor(20, 11000)).toBe(220000);
    expect(valueMinor('2500.5', 0.8)).toBe(2000);
    expect(valueMinor(5, null)).toBe(0);
  });
  it('accepts at most 3 quantity decimals and 4 cost decimals', () => {
    expect(QUANTITY_RE.test('2.5')).toBe(true);
    expect(QUANTITY_RE.test('2.5555')).toBe(false);
    expect(QUANTITY_RE.test('-1')).toBe(false);
    expect(COST_RE.test('0.3750')).toBe(true);
    expect(COST_RE.test('0.37501')).toBe(false);
    expect(formatQuantity('2500.5')).toBe('2,500.5');
    expect(formatQuantity(null)).toBe('0');
  });
  it('classifies stock status', () => {
    expect(stockStatus(0, 5)).toBe('out');
    expect(stockStatus(-1, 0)).toBe('out');
    expect(stockStatus(5, 5)).toBe('low');
    expect(stockStatus(6, 5)).toBe('ok');
    expect(stockStatus(1, 0)).toBe('ok');
  });
});

describe('unit cost conversion and time formatting', () => {
  it('converts KES to minor units exactly, including sub-shilling costs per ml', () => {
    expect(kesToMinorString('100')).toBe('10000');
    expect(kesToMinorString('0.8')).toBe('80');
    expect(kesToMinorString('4.50')).toBe('450');
    expect(kesToMinorString('0.00375')).toBe('0.375');
    expect(kesToMinorString('1,250.5')).toBe('125050');
    expect(kesToMinorString('0')).toBe('0');
    expect(kesToMinorString('0.01')).toBe('1');
  });
  it('rejects malformed or over-precise costs', () => {
    for (const bad of ['', '-1', '1.1234567', 'abc', '1e3', '12345678901']) expect(kesToMinorString(bad), bad).toBeNull();
  });
  it('produces strings accepted by the API cost pattern', () => {
    for (const v of ['0.8', '0.00375', '100', '19.99']) expect(COST_RE.test(kesToMinorString(v)!), v).toBe(true);
  });
  it('formats timestamps in Africa/Nairobi (UTC+3)', () => {
    expect(formatNairobi('2026-12-14T11:33:00Z')).toContain('14:33');
    expect(formatNairobi('2026-12-31T22:30:00Z')).toContain('1 Jan 2026'.replace('2026', '2027'));
    expect(formatNairobi(null)).toBe('—');
    expect(formatNairobi('nonsense')).toBe('—');
  });
});

describe('branch scope and visibility', () => {
  it('only allows branches the session is assigned to', () => {
    expect(resolveBranchScope(['a', 'b'], null)).toEqual({ ok: true, branchIds: ['a', 'b'] });
    expect(resolveBranchScope(['a', 'b'], 'b')).toEqual({ ok: true, branchIds: ['b'] });
    expect(resolveBranchScope(['a', 'b'], 'c')).toEqual({ ok: false });
    expect(resolveBranchScope([], null)).toEqual({ ok: false });
  });
  it('limits product types by role', () => {
    expect(visibleProductTypes('staff')).toEqual(['backbar', 'both']);
    expect(visibleProductTypes('receptionist')).toEqual(['retail', 'both']);
    expect(visibleProductTypes('manager')).toEqual(['retail', 'backbar', 'both']);
    expect(visibleProductTypes('customer')).toBeNull();
  });
  it('removes every cost field for roles without cost access', () => {
    const row = { id: 1, purchase_cost_minor: 5, avg_unit_cost_minor: 6, unit_cost_minor: 7, value_minor: 8, retail_price_minor: 9 };
    expect(redactCosts(row, 'receptionist')).toEqual({ id: 1, retail_price_minor: 9 });
    expect(redactCosts(row, 'staff')).toEqual({ id: 1, retail_price_minor: 9 });
    expect(redactCosts(row, 'manager')).toEqual(row);
  });
  it('neutralises PostgREST filter metacharacters in search terms', () => {
    expect(safeSearchTerm('a,b)or(id.eq.1')).not.toMatch(/[,()]/);
    expect(safeSearchTerm('  100%  mask* ')).toBe('100 mask');
    expect(safeSearchTerm(undefined)).toBe('');
    expect(safeSearchTerm('x'.repeat(200)).length).toBe(60);
  });
});

describe('request schemas', () => {
  const product = { sku: 'TRT-1', name: 'Repair mask', unitOfMeasure: 'each', productType: 'both' };
  it('accepts a minimal product and applies defaults', () => {
    const r = productCreateBody.parse(product);
    expect(r.purchaseCostMinor).toBe(0);
    expect(r.reorderLevel).toBe('0');
  });
  it('rejects client-supplied ownership fields (strict)', () => {
    expect(productCreateBody.safeParse({ ...product, salon_id: U(1) }).success).toBe(false);
    expect(productCreateBody.safeParse({ ...product, salonId: U(1) }).success).toBe(false);
    expect(stockChangeBody.safeParse({ locationId: U(1), productId: U(2), type: 'wastage', quantity: '1', reason: 'spill', idempotencyKey: KEY, actorId: U(9) }).success).toBe(false);
    expect(locationBody.safeParse({ branchId: U(1), name: 'Stockroom', salonId: U(2) }).success).toBe(false);
  });
  it('rejects bad units, types, negatives and fractional minor units', () => {
    expect(productCreateBody.safeParse({ ...product, unitOfMeasure: 'gallon' }).success).toBe(false);
    expect(productCreateBody.safeParse({ ...product, productType: 'service' }).success).toBe(false);
    expect(productCreateBody.safeParse({ ...product, purchaseCostMinor: -1 }).success).toBe(false);
    expect(productCreateBody.safeParse({ ...product, retailPriceMinor: 10.5 }).success).toBe(false);
    expect(productCreateBody.safeParse({ ...product, reorderLevel: '-2' }).success).toBe(false);
  });
  it('requires at least one field on a patch', () => {
    expect(productPatchBody.safeParse({}).success).toBe(false);
    expect(productPatchBody.safeParse({ active: false }).success).toBe(true);
    expect(categoryPatchBody.safeParse({}).success).toBe(false);
  });
  const base = { locationId: U(1), productId: U(2), quantity: '2', idempotencyKey: KEY };
  it('requires a reason for adjustments, wastage and damaged stock', () => {
    for (const type of ['adjustment', 'wastage', 'damaged'] as const) {
      const extra = type === 'adjustment' ? { direction: 'decrease' as const } : {};
      expect(stockChangeBody.safeParse({ ...base, type, ...extra }).success, type).toBe(false);
      expect(stockChangeBody.safeParse({ ...base, type, ...extra, reason: 'ab' }).success, type).toBe(false);
      expect(stockChangeBody.safeParse({ ...base, type, ...extra, reason: 'Spilled in wash area' }).success, type).toBe(true);
    }
  });
  it('requires direction for adjustments and unit cost when stock increases', () => {
    expect(stockChangeBody.safeParse({ ...base, type: 'adjustment', reason: 'Count' }).success).toBe(false);
    expect(stockChangeBody.safeParse({ ...base, type: 'adjustment', direction: 'increase', reason: 'Count' }).success).toBe(false);
    expect(stockChangeBody.safeParse({ ...base, type: 'adjustment', direction: 'increase', reason: 'Count', unitCostMinor: '12000' }).success).toBe(true);
    expect(stockChangeBody.safeParse({ ...base, type: 'opening' }).success).toBe(false);
    expect(stockChangeBody.safeParse({ ...base, type: 'opening', unitCostMinor: '10000' }).success).toBe(true);
  });
  it('rejects zero, negative or over-precise quantities and weak idempotency keys', () => {
    for (const quantity of ['0', '-1', '1.2345', '', 'abc']) expect(stockChangeBody.safeParse({ ...base, type: 'opening', unitCostMinor: '1', quantity }).success, quantity).toBe(false);
    for (const idempotencyKey of ['short', 'has space key', 'x'.repeat(101)]) expect(stockChangeBody.safeParse({ ...base, type: 'opening', unitCostMinor: '1', idempotencyKey }).success, idempotencyKey).toBe(false);
  });
  it('derives the signed quantity on the server', () => {
    expect(signedDelta({ type: 'opening', quantity: '5' })).toBe('5');
    expect(signedDelta({ type: 'wastage', quantity: '2.5' })).toBe('-2.5');
    expect(signedDelta({ type: 'damaged', quantity: '1' })).toBe('-1');
    expect(signedDelta({ type: 'adjustment', direction: 'decrease', quantity: '3' })).toBe('-3');
    expect(signedDelta({ type: 'adjustment', direction: 'increase', quantity: '3' })).toBe('3');
  });
  it('validates transfers', () => {
    const t = { fromLocationId: U(1), toLocationId: U(2), productId: U(3), quantity: '4', reason: 'Restock', idempotencyKey: KEY };
    expect(transferBody.safeParse(t).success).toBe(true);
    expect(transferBody.safeParse({ ...t, toLocationId: U(1) }).success).toBe(false);
    expect(transferBody.safeParse({ ...t, reason: '' }).success).toBe(false);
    expect(transferBody.safeParse({ ...t, quantity: '0' }).success).toBe(false);
  });
  it('validates list queries', () => {
    expect(productListQuery.parse({}).status).toBe('active');
    expect(productListQuery.safeParse({ pageSize: '500' }).success).toBe(false);
    expect(productListQuery.safeParse({ branch: 'not-a-uuid' }).success).toBe(false);
    expect(movementListQuery.safeParse({ type: 'sale', from: '2026-12-01T00:00:00+03:00' }).success).toBe(true);
    expect(movementListQuery.safeParse({ type: 'refund' }).success).toBe(false);
  });
});
