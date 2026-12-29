import { z } from 'zod';

const uuid = z.string().uuid();
const decimal = z.string().regex(/^(?:0|[1-9]\d*)(?:\.\d{1,6})?$/)
  .refine((value) => !/^0(?:\.0{1,6})?$/.test(value), 'quantity must be positive');
const idempotencyKey = z.string().regex(/^[A-Za-z0-9:_-]{16,128}$/);
const reason = z.string().trim().min(3).max(1000);

const receiptLine = z.object({
  variantId: uuid,
  quantity: decimal,
  unitCostMinor: z.string().regex(/^(?:0|[1-9]\d{0,14})$/),
  packagingId: uuid.optional(),
  batchCode: z.string().trim().min(1).max(120).optional(),
  expiresOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
    const date = new Date(`${value}T00:00:00.000Z`);
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
  }).optional()
}).strict();

const adjustmentLine = z.object({
  variantId: uuid,
  locationId: uuid,
  custodyAccountId: uuid,
  quantityBase: decimal,
  direction: z.enum(['increase', 'decrease'])
}).strict();

export const inventoryMutationBody = z.discriminatedUnion('operation', [
  z.object({
    operation: z.literal('receive_delivery'),
    branchId: uuid,
    receivingLocationId: uuid,
    receivingCustodyAccountId: uuid,
    supplierReference: z.string().trim().min(1).max(160),
    reason,
    lines: z.array(receiptLine).min(1).max(100),
    idempotencyKey
  }).strict(),
  z.object({
    operation: z.literal('request_adjustment'),
    branchId: uuid,
    reason,
    lines: z.array(adjustmentLine).min(1).max(100),
    idempotencyKey
  }).strict(),
  z.object({
    operation: z.literal('review_adjustment'),
    movementId: uuid,
    decision: z.enum(['approve', 'reject']),
    reason: z.string().trim().max(1000).optional()
  }).strict(),
  z.object({
    operation: z.literal('post_adjustment'),
    movementId: uuid
  }).strict()
]).superRefine((value, ctx) => {
  if (value.operation === 'review_adjustment' && value.decision === 'reject'
    && (!value.reason || value.reason.length < 3)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['reason'], message: 'A rejection reason is required.' });
  }
});

export type InventoryMutationInput = z.infer<typeof inventoryMutationBody>;

export type InventoryRpcCall = {
  name: string;
  args: Record<string, unknown>;
  requiredBranchIds: string[];
};

export function toInventoryRpcCall(input: InventoryMutationInput, salonId: string): InventoryRpcCall {
  switch (input.operation) {
    case 'receive_delivery':
      return {
        name: 'inventory_receive_delivery_v1',
        args: {
          p_salon_id: salonId,
          p_branch_id: input.branchId,
          p_receiving_location_id: input.receivingLocationId,
          p_receiving_custody_account_id: input.receivingCustodyAccountId,
          p_supplier_reference: input.supplierReference,
          p_reason: input.reason,
          p_lines: input.lines.map((line) => ({
            variant_id: line.variantId,
            quantity: line.quantity,
            unit_cost_minor: line.unitCostMinor,
            ...(line.packagingId ? { packaging_id: line.packagingId } : {}),
            ...(line.batchCode ? { batch_code: line.batchCode } : {}),
            ...(line.expiresOn ? { expires_on: line.expiresOn } : {})
          })),
          p_idempotency_key: input.idempotencyKey
        },
        requiredBranchIds: [input.branchId]
      };
    case 'request_adjustment':
      return {
        name: 'inventory_request_adjustment_v1',
        args: {
          p_salon_id: salonId,
          p_branch_id: input.branchId,
          p_reason: input.reason,
          p_lines: input.lines.map((line) => ({
            variant_id: line.variantId,
            location_id: line.locationId,
            custody_account_id: line.custodyAccountId,
            quantity_base: line.quantityBase,
            direction: line.direction
          })),
          p_idempotency_key: input.idempotencyKey
        },
        requiredBranchIds: [input.branchId]
      };
    case 'review_adjustment':
      return {
        name: 'inventory_review_adjustment_v1',
        args: {
          p_salon_id: salonId,
          p_movement_id: input.movementId,
          p_decision: input.decision,
          p_reason: input.reason ?? null
        },
        requiredBranchIds: []
      };
    case 'post_adjustment':
      return {
        name: 'inventory_post_approved_adjustment_v1',
        args: { p_salon_id: salonId, p_movement_id: input.movementId },
        requiredBranchIds: []
      };
  }
}

export function inventoryMutationFailure(errorMessage: string | undefined): {
  status: number; code: string; message: string;
} {
  const message = errorMessage ?? '';
  if (/forbidden|approval_limit_exceeded|self_approval/i.test(message)) {
    return { status: 403, code: 'inventory_operation_forbidden', message: 'Your inventory permissions do not allow this operation.' };
  }
  if (/not_pending|not_postable|not_found|unavailable|already_posted|idempotency_key_payload_mismatch|processing|insufficient|conflict|race/i.test(message)) {
    return { status: 409, code: 'inventory_operation_conflict', message: 'The inventory operation could not be completed in its current state. Refresh and review it.' };
  }
  if (/invalid|quantity|reason|batch_required|expiry|serial_tracking_not_yet_supported|line_shape/i.test(message)) {
    return { status: 400, code: 'invalid_inventory_operation', message: 'Check the inventory operation details and try again.' };
  }
  return { status: 500, code: 'inventory_operation_failed', message: 'The inventory operation failed. Please try again or contact an administrator.' };
}
