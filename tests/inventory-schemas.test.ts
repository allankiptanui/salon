import { describe, expect, it } from 'vitest';
import {
  inventoryBatchBody,
  inventoryCategoryBody,
  inventoryPackagingBody,
  inventoryProductBody,
  inventoryStockChangeBody,
  inventoryTransferRequestBody,
  inventoryUnitBody,
  inventoryVariantBody
} from '../lib/salon/inventory-schemas';

const a = '3f2b8c1e-5d4a-4e6b-9a7c-1b2c3d4e5f60';
const b = '4f2b8c1e-5d4a-4e6b-9a7c-1b2c3d4e5f61';

describe('inventory catalogue request schemas', () => {
  it('validates units and rejects unsupported dimensions', () => {
    expect(inventoryUnitBody.safeParse({
      code: 'ml', label: 'Millilitre', dimension: 'volume'
    }).success).toBe(true);
    expect(inventoryUnitBody.safeParse({
      code: 'ml', label: 'Millilitre', dimension: 'currency'
    }).success).toBe(false);
  });

  it('validates categories and product catalogue data', () => {
    expect(inventoryCategoryBody.safeParse({ name: 'Hair care' }).success).toBe(true);
    expect(inventoryCategoryBody.safeParse({ name: 'x' }).success).toBe(false);
    expect(inventoryProductBody.safeParse({
      name: 'Repair treatment', productType: 'backbar'
    }).success).toBe(true);
    expect(inventoryProductBody.safeParse({
      name: 'Repair treatment', productType: 'medicine'
    }).success).toBe(false);
  });

  it('requires a valid variant and base unit', () => {
    expect(inventoryVariantBody.safeParse({
      productId: a, sku: 'TRT-001', name: '500 ml bottle', baseUnitId: b
    }).success).toBe(true);
    expect(inventoryVariantBody.safeParse({
      productId: a, sku: 'TRT-001', name: '500 ml bottle', baseUnitId: 'bad'
    }).success).toBe(false);
  });

  it('accepts zero-cost stock while retaining positive quantity validation', () => {
    expect(inventoryStockChangeBody.safeParse({
      branchId: a, locationId: b, variantId: a, custodyAccountId: b,
      quantity: '1', unitCostMinor: '0', reason: 'Donated stock', idempotencyKey: 'inventory-op-000002'
    }).success).toBe(true);
  });

  it('rejects zero or over-precision package conversion quantities', () => {
    expect(inventoryPackagingBody.safeParse({
      variantId: a, packageCode: 'BOTTLE-500', packageLabel: '500 ml bottle',
      baseQuantity: '500'
    }).success).toBe(true);
    expect(inventoryPackagingBody.safeParse({
      variantId: a, packageCode: 'BOTTLE-0', packageLabel: 'Empty bottle',
      baseQuantity: '0'
    }).success).toBe(false);
    expect(inventoryPackagingBody.safeParse({
      variantId: a, packageCode: 'BOTTLE-X', packageLabel: 'Invalid bottle',
      baseQuantity: '1.0000001'
    }).success).toBe(false);
  });

  it('validates batch date ordering', () => {
    expect(inventoryBatchBody.safeParse({
      variantId: a, batchCode: 'LOT-1', manufacturedAt: '2026-12-01', expiresOn: '2027-01-01'
    }).success).toBe(true);
    expect(inventoryBatchBody.safeParse({
      variantId: a, batchCode: 'LOT-2', manufacturedAt: '2026-12-01', expiresOn: '2026-11-30'
    }).success).toBe(false);
  });
});

describe('inventory operation request schemas', () => {
  it('requires actor-supplied operation context and an idempotency key for stock changes', () => {
    expect(inventoryStockChangeBody.safeParse({
      branchId: a, locationId: b, variantId: a, custodyAccountId: b,
      quantity: '2.5', reason: 'Opening count', idempotencyKey: 'inventory-op-000001'
    }).success).toBe(true);
    expect(inventoryStockChangeBody.safeParse({
      branchId: a, locationId: b, variantId: a, custodyAccountId: b,
      quantity: '0', reason: 'Opening count', idempotencyKey: 'inventory-op-000001'
    }).success).toBe(false);
  });

  it('rejects same-branch transfers and empty transfer line sets', () => {
    expect(inventoryTransferRequestBody.safeParse({
      sourceBranchId: a, destinationBranchId: a, reason: 'Restock',
      idempotencyKey: 'inventory-transfer-001', lines: [{
        variantId: a, sourceLocationId: a, destinationLocationId: b,
        sourceCustodyAccountId: a, destinationCustodyAccountId: b, quantity: '2'
      }]
    }).success).toBe(false);
    expect(inventoryTransferRequestBody.safeParse({
      sourceBranchId: a, destinationBranchId: b, reason: 'Restock',
      idempotencyKey: 'inventory-transfer-001', lines: []
    }).success).toBe(false);
  });
});
