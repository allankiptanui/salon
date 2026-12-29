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

  it('maps transfer requests to the canonical request RPC with both branch scopes', () => {
    const destinationBranchId = '9f2b8c1e-5d4a-4e6b-9a7c-1b2c3d4e5f66';
    const input = inventoryMutationBody.parse({
      operation: 'request_transfer', sourceBranchId: branchId, destinationBranchId,
      transitLocationId: locationId, transitCustodyAccountId: custodyId,
      reason: 'Replenish the destination branch', idempotencyKey: key,
      lines: [{
        variantId, quantityBase: '4', sourceLocationId: locationId,
        sourceCustodyAccountId: custodyId, destinationLocationId: locationId,
        destinationCustodyAccountId: custodyId
      }, {
        variantId: '4f2b8c1e-5d4a-4e6b-9a7c-1b2c3d4e5f67', quantityBase: '2',
        sourceLocationId: locationId, sourceCustodyAccountId: custodyId,
        destinationLocationId: locationId, destinationCustodyAccountId: custodyId
      }]
    });
    const call = toInventoryRpcCall(input, salonId);
    expect(call.name).toBe('inventory_request_transfer_v1');
    expect(call.requiredBranchIds).toEqual([branchId, destinationBranchId]);
    expect(call.args).toMatchObject({
      p_source_branch_id: branchId, p_destination_branch_id: destinationBranchId,
      p_lines: [
        { variant_id: variantId, quantity_base: '4', source_location_id: locationId },
        { variant_id: '4f2b8c1e-5d4a-4e6b-9a7c-1b2c3d4e5f67', quantity_base: '2', source_location_id: locationId }
      ]
    });
  });

  it('maps approvals and dispatch to distinct transfer RPCs', () => {
    const approval = inventoryMutationBody.parse({
      operation: 'approve_transfer', movementId, branchSide: 'source', decision: 'approve'
    });
    const dispatch = inventoryMutationBody.parse({ operation: 'dispatch_transfer', movementId });
    expect(toInventoryRpcCall(approval, salonId).name).toBe('inventory_approve_transfer_v1');
    expect(toInventoryRpcCall(approval, salonId).args).toMatchObject({
      p_branch_side: 'source', p_decision: 'approve'
    });
    expect(toInventoryRpcCall(dispatch, salonId).name).toBe('inventory_dispatch_transfer_v1');
  });

  it('maps destination receipts and shortage reconciliation to their own RPCs', () => {
    const receipt = inventoryMutationBody.parse({
      operation: 'receive_transfer', movementId,
      receivingLocationId: locationId, receivingCustodyAccountId: custodyId,
      quarantineLocationId: null, quarantineCustodyAccountId: null, idempotencyKey: key,
      lines: [{
        lineNumber: 1, acceptedQuantity: '3', damagedQuantity: '1',
        expiredQuantity: '0', recalledQuantity: '0', wrongItemQuantity: '0',
        discrepancyReason: 'One item was damaged'
      }]
    });
    const reconciliation = inventoryMutationBody.parse({
      operation: 'submit_transfer_reconciliation', movementId,
      reason: 'Carrier confirmed one unit missing', idempotencyKey: key,
      lines: [{ lineNumber: 1, shortageWriteoffQuantity: '1', reason: 'One unit was not received' }]
    });
    expect(toInventoryRpcCall(receipt, salonId).name).toBe('inventory_receive_transfer_v1');
    expect(toInventoryRpcCall(receipt, salonId).args.p_lines).toEqual([{
      line_number: 1, accepted_quantity: '3', damaged_quantity: '1',
      expired_quantity: '0', recalled_quantity: '0', wrong_item_quantity: '0',
      discrepancy_reason: 'One item was damaged'
    }]);
    expect(toInventoryRpcCall(reconciliation, salonId).name).toBe('inventory_submit_transfer_reconciliation_v1');
    expect(toInventoryRpcCall(reconciliation, salonId).args.p_lines).toEqual([{
      line_number: 1, shortage_writeoff_quantity: '1', reason: 'One unit was not received'
    }]);
  });

  it('rejects same-branch transfer requests and incomplete receipt exceptions', () => {
    const request = {
      operation: 'request_transfer', sourceBranchId: branchId, destinationBranchId: branchId,
      transitLocationId: locationId, transitCustodyAccountId: custodyId,
      reason: 'Move stock between branches', idempotencyKey: key,
      lines: [{
        variantId, quantityBase: '1', sourceLocationId: locationId,
        sourceCustodyAccountId: custodyId, destinationLocationId: locationId,
        destinationCustodyAccountId: custodyId
      }]
    };
    expect(inventoryMutationBody.safeParse(request).success).toBe(false);
    const receipt = {
      operation: 'receive_transfer', movementId,
      receivingLocationId: locationId, receivingCustodyAccountId: custodyId,
      idempotencyKey: key,
      lines: [{
        lineNumber: 1, acceptedQuantity: '0', damagedQuantity: '1',
        expiredQuantity: '0', recalledQuantity: '0', wrongItemQuantity: '0'
      }]
    };
    expect(inventoryMutationBody.safeParse(receipt).success).toBe(false);
  });

  it('returns safe transfer authorization and state errors', () => {
    expect(inventoryMutationFailure('inventory_transfer_dual_reviewers_must_be_distinct').status).toBe(403);
    expect(inventoryMutationFailure('inventory_transfer_not_approved').status).toBe(409);
    expect(inventoryMutationFailure('inventory_transfer_receipt_quantity_invalid').status).toBe(400);
  });

  it('maps wrong-item identification and return decisions to dedicated RPCs', () => {
    const wrongItemEventId = '1f2b8c1e-5d4a-4e6b-9a7c-1b2c3d4e5f67';
    const receiptEventId = '2f2b8c1e-5d4a-4e6b-9a7c-1b2c3d4e5f68';
    const identification = inventoryMutationBody.parse({
      operation: 'identify_transfer_wrong_item', transferId: movementId, receiptEventId,
      lineNumber: 1, actualVariantId: variantId, actualBatchId: null,
      quarantineLocationId: locationId, quarantineCustodyAccountId: custodyId,
      reason: 'Received a different product variant', idempotencyKey: key
    });
    const returnRequest = inventoryMutationBody.parse({
      operation: 'submit_wrong_item_return', wrongItemEventId,
      returnTarget: 'supplier', supplierReference: 'SUP-RETURN-001',
      reason: 'Return incorrect item to supplier', idempotencyKey: key
    });
    const review = inventoryMutationBody.parse({
      operation: 'review_dispatch_wrong_item_return', requestEventId: wrongItemEventId,
      decision: 'approve', transitLocationId: locationId, transporterUserId: movementId
    });
    const receipt = inventoryMutationBody.parse({
      operation: 'confirm_wrong_item_return_receipt', requestEventId: wrongItemEventId,
      receiptReference: 'SUPPLIER-POD-001'
    });
    expect(toInventoryRpcCall(identification, salonId).name).toBe('inventory_identify_transfer_wrong_item_v1');
    expect(toInventoryRpcCall(identification, salonId).args).toMatchObject({
      p_transfer_id: movementId, p_receipt_event_id: receiptEventId, p_line_number: 1
    });
    expect(toInventoryRpcCall(returnRequest, salonId).name).toBe('inventory_submit_wrong_item_return_v1');
    expect(toInventoryRpcCall(returnRequest, salonId).args).toMatchObject({
      p_return_target: 'supplier', p_supplier_reference: 'SUP-RETURN-001'
    });
    expect(toInventoryRpcCall(review, salonId).name).toBe('inventory_review_dispatch_wrong_item_return_v1');
    expect(toInventoryRpcCall(receipt, salonId).name).toBe('inventory_confirm_wrong_item_return_receipt_v1');
  });

  it('requires supplier references and a named transporter for approved returns', () => {
    expect(inventoryMutationBody.safeParse({
      operation: 'submit_wrong_item_return', wrongItemEventId: movementId,
      returnTarget: 'supplier', reason: 'Return to supplier', idempotencyKey: key
    }).success).toBe(false);
    expect(inventoryMutationBody.safeParse({
      operation: 'review_dispatch_wrong_item_return', requestEventId: movementId,
      decision: 'approve'
    }).success).toBe(false);
  });

  it('maps wrong-item return authorization, state and quarantine errors safely', () => {
    expect(inventoryMutationFailure('inventory_wrong_item_return_independent_receipt_required').status).toBe(403);
    expect(inventoryMutationFailure('inventory_wrong_item_return_not_dispatched').status).toBe(409);
    expect(inventoryMutationFailure('inventory_wrong_item_return_source_quarantine_required').status).toBe(400);
    expect(inventoryMutationFailure('inventory_wrong_item_return_transit_balance_insufficient').status).toBe(409);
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
