import { createInventoryRequestSha256 } from '../lib/salon/inventory-idempotency';
import { describe, expect, it } from 'vitest';
import {
  calculateUsableQuantity,
  calculateWeightedAverageCost,
  canonicalInventoryRequest,
  convertPackagingQuantity,
  formatInventoryDecimal
} from '../lib/salon/inventory-domain';

describe('inventory quantity and costing arithmetic', () => {
  it('converts packaging quantities without floating-point arithmetic', () => {
    expect(convertPackagingQuantity('1', '500')).toBe('500');
    expect(convertPackagingQuantity('1.5', '500')).toBe('750');
    expect(convertPackagingQuantity('0.5', '500')).toBe('250');
    expect(convertPackagingQuantity('2', '0.125')).toBe('0.25');
  });

  it('rejects zero, negative and over-precision package quantities', () => {
    expect(() => convertPackagingQuantity('0', '500')).toThrow('quantity_must_be_positive');
    expect(() => convertPackagingQuantity('-1', '500')).toThrow('quantity_must_be_positive');
    expect(() => convertPackagingQuantity('1.0000001', '500')).toThrow('invalid_decimal');
  });

  it('calculates weighted average cost from branch receipt layers', () => {
    expect(calculateWeightedAverageCost([
      { quantity: '10', unitCostMinor: '10000' },
      { quantity: '10', unitCostMinor: '12000' }
    ])).toBe('11000');
    expect(calculateWeightedAverageCost([
      { quantity: '2', unitCostMinor: '0.8' },
      { quantity: '1', unitCostMinor: '1.1' }
    ])).toBe('0.9');
    expect(calculateWeightedAverageCost([])).toBe('0');
  });

  it('rejects negative costing inputs', () => {
    expect(() => calculateWeightedAverageCost([
      { quantity: '-1', unitCostMinor: '100' }
    ])).toThrow('negative_costing_input');
    expect(() => calculateWeightedAverageCost([
      { quantity: '1', unitCostMinor: '-1' }
    ])).toThrow('negative_costing_input');
  });

  it('formats scaled integers without trailing zeroes', () => {
    expect(formatInventoryDecimal(12345000n)).toBe('12.345');
    expect(formatInventoryDecimal(-1000000n)).toBe('-1');
    expect(formatInventoryDecimal(0n)).toBe('0');
  });
});

describe('usable stock projection rules', () => {
  const base = {
    condition: 'usable' as const,
    custodyType: 'location' as const,
    batchExpiresOn: null,
    batchRecalledAt: null,
    custodyActive: true
  };

  it('excludes reservations, transit, quarantine, damage, expiry and recall', () => {
    expect(calculateUsableQuantity([
      { ...base, quantity: '10.5' },
      { ...base, quantity: '5', custodyType: 'reservation' },
      { ...base, quantity: '7', custodyType: 'in_transit' },
      { ...base, quantity: '3', condition: 'damaged' },
      { ...base, quantity: '2', batchExpiresOn: '2026-12-26' },
      { ...base, quantity: '4', batchRecalledAt: '2026-12-27T08:00:00Z' },
      { ...base, quantity: '6', custodyType: 'quarantine' },
      { ...base, quantity: '1', custodyActive: false }
    ], '2026-12-27')).toBe('10.5');
  });

  it('includes stock expiring today but excludes stock expiring before the as-of date', () => {
    expect(calculateUsableQuantity([
      { ...base, quantity: '2', batchExpiresOn: '2026-12-27' },
      { ...base, quantity: '3', batchExpiresOn: '2026-12-26' }
    ], '2026-12-27')).toBe('2');
  });

  it('rejects invalid dates and negative stock', () => {
    expect(() => calculateUsableQuantity([], '27-12-2026')).toThrow('invalid_as_of_date');
    expect(() => calculateUsableQuantity([], '2026-02-30')).toThrow('invalid_as_of_date');
    expect(() => calculateUsableQuantity([
      { ...base, quantity: '-1' }
    ], '2026-12-27')).toThrow('negative_stock_quantity');
  });
});

describe('inventory request canonicalization', () => {
  it('produces identical canonical payloads regardless of object key order', () => {
    expect(canonicalInventoryRequest({ b: 2, a: { y: true, x: 1 } }))
      .toBe(canonicalInventoryRequest({ a: { x: 1, y: true }, b: 2 }));
  });

  it('preserves array order and rejects non-finite or undefined values', () => {
    expect(canonicalInventoryRequest({ items: ['a', 'b'] }))
      .not.toBe(canonicalInventoryRequest({ items: ['b', 'a'] }));
    expect(() => canonicalInventoryRequest({ value: Number.NaN })).toThrow('invalid_request_number');
    expect(() => canonicalInventoryRequest({ value: undefined })).toThrow('undefined_request_value');
  });
});

describe('inventory idempotency SHA-256', () => {
  const actorId = '3f2b8c1e-5d4a-4e6b-9a7c-1b2c3d4e5f60';

  it('binds the digest to actor, operation and canonical payload', () => {
    const first = createInventoryRequestSha256({
      actorId, operation: 'stock.adjust', payload: { quantity: '2.5', variantId: 'v1' }
    });
    const reordered = createInventoryRequestSha256({
      actorId, operation: 'stock.adjust', payload: { variantId: 'v1', quantity: '2.5' }
    });
    const otherActor = createInventoryRequestSha256({
      actorId: '4f2b8c1e-5d4a-4e6b-9a7c-1b2c3d4e5f61',
      operation: 'stock.adjust', payload: { quantity: '2.5', variantId: 'v1' }
    });
    const otherOperation = createInventoryRequestSha256({
      actorId, operation: 'stock.transfer', payload: { quantity: '2.5', variantId: 'v1' }
    });

    expect(first).toMatch(/^[0-9a-f]{64}$/);
    expect(reordered).toBe(first);
    expect(otherActor).not.toBe(first);
    expect(otherOperation).not.toBe(first);
  });

  it('rejects invalid actor and operation identifiers', () => {
    expect(() => createInventoryRequestSha256({
      actorId: 'not-a-uuid', operation: 'stock.adjust', payload: {}
    })).toThrow('invalid_inventory_actor');
    expect(() => createInventoryRequestSha256({
      actorId, operation: 'Upper Case', payload: {}
    })).toThrow('invalid_inventory_operation');
  });
});
