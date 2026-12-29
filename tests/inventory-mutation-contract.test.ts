import { describe, expect, it } from 'vitest';
import {
  inventoryMutationBody,
  inventoryMutationFailure,
  toInventoryRpcCall
} from '@/lib/salon/inventory-mutation-contract';

const salonId = '3f2b8c1e-5d4a-4e6b-9a7c-1b2c3d4e5f60';
const branchId = '4f2b8c1e-5d4a-4e6b-9a7c-1b2c3d4e5f61';
const variantId = '5f2b8c1e-5d4a-4e6b-9a7c-1b2c3d4e5f62';
const locationId = '6f2b8c1e-5d4a-4e6b-9a7c-1b2c3d4e5f63';
const custodyId = '7f2b8c1e-5d4a-4e6b-9a7c-1b2c3d4e5f64';
const movementId = '8f2b8c1e-5d4a-4e6b-9a7c-1b2c3d4e5f65';
const key = 'inventory-op-20261229-0001';

describe('authorized inventory mutation contract', () => {
  it('maps goods receipt only to the canonical transactional receipt RPC', () => {
    const input = inventoryMutationBody.parse({
      operation: 'receive_delivery', branchId,
      receivingLocationId: locationId, receivingCustodyAccountId: custodyId,
      supplierReference: 'INV-001', reason: 'Supplier delivery received',
      idempotencyKey: key,
      lines: [{ variantId, quantity: '2.5', unitCostMinor: '1250', batchCode: 'LOT-1' }]
    });
    const call = toInventoryRpcCall(input, salonId);
    expect(call.name).toBe('inventory_receive_delivery_v1');
    expect(call.requiredBranchIds).toEqual([branchId]);
    expect(call.args).toMatchObject({
      p_salon_id: salonId, p_branch_id: branchId, p_idempotency_key: key,
      p_lines: [{ variant_id: variantId, quantity: '2.5', unit_cost_minor: '1250', batch_code: 'LOT-1' }]
    });
  });

  it('rejects malformed, zero and over-precision receipt quantities', () => {
    const base = {
      operation: 'receive_delivery', branchId, receivingLocationId: locationId,
      receivingCustodyAccountId: custodyId, supplierReference: 'INV-001',
      reason: 'Supplier delivery received', idempotencyKey: key,
      lines: [{ variantId, quantity: '1', unitCostMinor: '0' }]
    };
    expect(inventoryMutationBody.safeParse({ ...base, lines: [{ ...base.lines[0], quantity: '0' }] }).success).toBe(false);
    expect(inventoryMutationBody.safeParse({ ...base, lines: [{ ...base.lines[0], quantity: '1.0000001' }] }).success).toBe(false);
    expect(inventoryMutationBody.safeParse({ ...base, extra: true }).success).toBe(false);
  });

  it('maps adjustment requests to a request RPC without any direct table write contract', () => {
    const input = inventoryMutationBody.parse({
      operation: 'request_adjustment', branchId, reason: 'Physical count correction',
      idempotencyKey: key,
      lines: [{ variantId, locationId, custodyAccountId: custodyId, quantityBase: '1.25', direction: 'decrease' }]
    });
    const call = toInventoryRpcCall(input, salonId);
    expect(call.name).toBe('inventory_request_adjustment_v1');
    expect(call.args.p_lines).toEqual([{
      variant_id: variantId, location_id: locationId, custody_account_id: custodyId,
      quantity_base: '1.25', direction: 'decrease'
    }]);
  });

  it('maps review and posting to separate approval and exactly-once posting RPCs', () => {
    const review = inventoryMutationBody.parse({
      operation: 'review_adjustment', movementId, decision: 'approve'
    });
    const post = inventoryMutationBody.parse({ operation: 'post_adjustment', movementId });
    expect(toInventoryRpcCall(review, salonId).name).toBe('inventory_review_adjustment_v1');
    expect(toInventoryRpcCall(post, salonId).name).toBe('inventory_post_approved_adjustment_v1');
    expect(inventoryMutationBody.safeParse({
      operation: 'review_adjustment', movementId, decision: 'reject'
    }).success).toBe(false);
  });

  it('rejects impossible expiry dates before calling the database', () => {
    const base = {
      operation: 'receive_delivery', branchId, receivingLocationId: locationId,
      receivingCustodyAccountId: custodyId, supplierReference: 'INV-001',
      reason: 'Supplier delivery received', idempotencyKey: key,
      lines: [{ variantId, quantity: '1', unitCostMinor: '0', batchCode: 'LOT-1' }]
    };
    expect(inventoryMutationBody.safeParse({
      ...base, lines: [{ ...base.lines[0], expiresOn: '2026-02-30' }]
    }).success).toBe(false);
  });

  it('returns safe client errors for authorization, state and validation failures', () => {
    expect(inventoryMutationFailure('inventory_adjustment_review_forbidden').status).toBe(403);
    expect(inventoryMutationFailure('inventory_adjustment_not_pending').status).toBe(409);
    expect(inventoryMutationFailure('inventory_delivery_quantity_or_cost_invalid').status).toBe(400);
    expect(inventoryMutationFailure('inventory_adjustment_insufficient_stock').status).toBe(409);
    expect(inventoryMutationFailure('inventory_delivery_expiry_in_past').status).toBe(400);
    expect(inventoryMutationFailure('secret database detail').message).not.toContain('secret');
  });
});
