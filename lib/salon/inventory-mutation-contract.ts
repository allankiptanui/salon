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

const nonnegativeDecimal = z.string().regex(/^(?:0|[1-9]\d*)(?:\.\d{1,6})?$/);
const transferRequestLine = z.object({
  variantId: uuid,
  batchId: uuid.optional(),
  quantityBase: decimal,
  sourceLocationId: uuid,
  sourceCustodyAccountId: uuid,
  destinationLocationId: uuid,
  destinationCustodyAccountId: uuid
}).strict();
const transferReceiptLine = z.object({
  lineNumber: z.number().int().min(1).max(999999999),
  acceptedQuantity: nonnegativeDecimal,
  damagedQuantity: nonnegativeDecimal,
  expiredQuantity: nonnegativeDecimal,
  recalledQuantity: nonnegativeDecimal,
  wrongItemQuantity: nonnegativeDecimal,
  discrepancyReason: z.string().trim().min(3).max(1000).optional(),
  wrongItemDescription: z.string().trim().min(3).max(500).optional()
}).strict().superRefine((line, ctx) => {
  const exceptionQuantity = Number(line.damagedQuantity) + Number(line.expiredQuantity)
    + Number(line.recalledQuantity) + Number(line.wrongItemQuantity);
  if (exceptionQuantity > 0 && !line.discrepancyReason) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['discrepancyReason'], message: 'A discrepancy reason is required.' });
  }
  if (Number(line.wrongItemQuantity) > 0 && !line.wrongItemDescription) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['wrongItemDescription'], message: 'A wrong-item description is required.' });
  }
  if (Number(line.acceptedQuantity) + exceptionQuantity <= 0) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['acceptedQuantity'], message: 'At least one received quantity is required.' });
  }
});
const transferReconciliationLine = z.object({
  lineNumber: z.number().int().min(1).max(999999999),
  shortageWriteoffQuantity: decimal,
  reason
}).strict();

const wrongItemIdentification = z.object({
  operation: z.literal('identify_transfer_wrong_item'),
  transferId: uuid,
  receiptEventId: uuid,
  lineNumber: z.number().int().min(1).max(999999999),
  actualVariantId: uuid,
  actualBatchId: uuid.nullable().optional(),
  quarantineLocationId: uuid,
  quarantineCustodyAccountId: uuid,
  reason,
  idempotencyKey
}).strict();
const wrongItemReturnRequest = z.object({
  operation: z.literal('submit_wrong_item_return'),
  wrongItemEventId: uuid,
  returnTarget: z.enum(['source_branch', 'supplier']),
  supplierReference: z.string().trim().min(1).max(160).optional(),
  reason,
  idempotencyKey
}).strict().superRefine((value, ctx) => {
  if (value.returnTarget === 'supplier' && !value.supplierReference) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['supplierReference'], message: 'Supplier reference is required for supplier returns.' });
  }
  if (value.returnTarget === 'source_branch' && value.supplierReference) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['supplierReference'], message: 'Supplier reference is not used for source-branch returns.' });
  }
});
const wrongItemReturnReview = z.object({
  operation: z.literal('review_dispatch_wrong_item_return'),
  requestEventId: uuid,
  decision: z.enum(['approve', 'reject']),
  transitLocationId: uuid.optional(),
  transporterUserId: uuid.optional(),
  reason: z.string().trim().max(1000).optional()
}).strict().superRefine((value, ctx) => {
  if (value.decision === 'approve' && (!value.transitLocationId || !value.transporterUserId)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['transitLocationId'], message: 'Transit location and named transporter are required.' });
  }
  if (value.decision === 'reject' && (!value.reason || value.reason.length < 3)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['reason'], message: 'A rejection reason is required.' });
  }
});
const wrongItemReturnReceipt = z.object({
  operation: z.literal('confirm_wrong_item_return_receipt'),
  requestEventId: uuid,
  receiptReference: z.string().trim().min(1).max(160),
  sourceQuarantineLocationId: uuid.optional(),
  sourceQuarantineCustodyAccountId: uuid.optional(),
  reason: z.string().trim().max(1000).optional()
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
  }).strict(),
  z.object({
    operation: z.literal('request_transfer'),
    sourceBranchId: uuid,
    destinationBranchId: uuid,
    transitLocationId: uuid,
    transitCustodyAccountId: uuid,
    reason,
    lines: z.array(transferRequestLine).min(1).max(100),
    idempotencyKey
  }).strict().superRefine((value, ctx) => {
    if (value.sourceBranchId === value.destinationBranchId) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['destinationBranchId'], message: 'Source and destination branches must differ.' });
    }
  }),
  z.object({
    operation: z.literal('approve_transfer'),
    movementId: uuid,
    branchSide: z.enum(['source', 'destination']),
    decision: z.enum(['approve', 'reject']),
    reason: z.string().trim().max(1000).optional()
  }).strict().superRefine((value, ctx) => {
    if (value.decision === 'reject' && (!value.reason || value.reason.length < 3)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['reason'], message: 'A rejection reason is required.' });
    }
  }),
  z.object({
    operation: z.literal('dispatch_transfer'),
    movementId: uuid
  }).strict(),
  z.object({
    operation: z.literal('receive_transfer'),
    movementId: uuid,
    receivingLocationId: uuid,
    receivingCustodyAccountId: uuid,
    quarantineLocationId: uuid.nullable().optional(),
    quarantineCustodyAccountId: uuid.nullable().optional(),
    lines: z.array(transferReceiptLine).min(1).max(100),
    idempotencyKey
  }).strict(),
  z.object({
    operation: z.literal('submit_transfer_reconciliation'),
    movementId: uuid,
    reason,
    lines: z.array(transferReconciliationLine).min(1).max(100),
    idempotencyKey
  }).strict(),
  z.object({
    operation: z.literal('approve_transfer_reconciliation'),
    movementId: uuid,
    branchSide: z.enum(['source', 'destination']),
    decision: z.enum(['approve', 'reject']),
    reason: z.string().trim().max(1000).optional()
  }).strict().superRefine((value, ctx) => {
    if (value.decision === 'reject' && (!value.reason || value.reason.length < 3)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['reason'], message: 'A rejection reason is required.' });
    }
  }),
  wrongItemIdentification,
  wrongItemReturnRequest,
  wrongItemReturnReview,
  wrongItemReturnReceipt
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
    case 'request_transfer':
      return {
        name: 'inventory_request_transfer_v1',
        args: {
          p_salon_id: salonId,
          p_source_branch_id: input.sourceBranchId,
          p_destination_branch_id: input.destinationBranchId,
          p_transit_location_id: input.transitLocationId,
          p_transit_custody_account_id: input.transitCustodyAccountId,
          p_reason: input.reason,
          p_lines: input.lines.map((line) => ({
            variant_id: line.variantId,
            ...(line.batchId ? { batch_id: line.batchId } : {}),
            quantity_base: line.quantityBase,
            source_location_id: line.sourceLocationId,
            source_custody_account_id: line.sourceCustodyAccountId,
            destination_location_id: line.destinationLocationId,
            destination_custody_account_id: line.destinationCustodyAccountId
          })),
          p_idempotency_key: input.idempotencyKey
        },
        requiredBranchIds: [input.sourceBranchId, input.destinationBranchId]
      };
    case 'approve_transfer':
      return {
        name: 'inventory_approve_transfer_v1',
        args: {
          p_salon_id: salonId, p_movement_id: input.movementId,
          p_branch_side: input.branchSide, p_decision: input.decision, p_reason: input.reason ?? null
        },
        requiredBranchIds: []
      };
    case 'dispatch_transfer':
      return {
        name: 'inventory_dispatch_transfer_v1',
        args: { p_salon_id: salonId, p_movement_id: input.movementId },
        requiredBranchIds: []
      };
    case 'receive_transfer':
      return {
        name: 'inventory_receive_transfer_v1',
        args: {
          p_salon_id: salonId, p_movement_id: input.movementId,
          p_receiving_location_id: input.receivingLocationId,
          p_receiving_custody_account_id: input.receivingCustodyAccountId,
          p_quarantine_location_id: input.quarantineLocationId ?? null,
          p_quarantine_custody_account_id: input.quarantineCustodyAccountId ?? null,
          p_lines: input.lines.map((line) => ({
            line_number: line.lineNumber,
            accepted_quantity: line.acceptedQuantity,
            damaged_quantity: line.damagedQuantity,
            expired_quantity: line.expiredQuantity,
            recalled_quantity: line.recalledQuantity,
            wrong_item_quantity: line.wrongItemQuantity,
            ...(line.discrepancyReason ? { discrepancy_reason: line.discrepancyReason } : {}),
            ...(line.wrongItemDescription ? { wrong_item_description: line.wrongItemDescription } : {})
          })),
          p_idempotency_key: input.idempotencyKey
        },
        requiredBranchIds: []
      };
    case 'submit_transfer_reconciliation':
      return {
        name: 'inventory_submit_transfer_reconciliation_v1',
        args: {
          p_salon_id: salonId, p_movement_id: input.movementId,
          p_lines: input.lines.map((line) => ({
            line_number: line.lineNumber,
            shortage_writeoff_quantity: line.shortageWriteoffQuantity,
            reason: line.reason
          })),
          p_reason: input.reason,
          p_idempotency_key: input.idempotencyKey
        },
        requiredBranchIds: []
      };
    case 'approve_transfer_reconciliation':
      return {
        name: 'inventory_approve_transfer_reconciliation_v1',
        args: {
          p_salon_id: salonId, p_movement_id: input.movementId,
          p_branch_side: input.branchSide, p_decision: input.decision, p_reason: input.reason ?? null
        },
        requiredBranchIds: []
      };
    case 'identify_transfer_wrong_item':
      return {
        name: 'inventory_identify_transfer_wrong_item_v1',
        args: {
          p_salon_id: salonId, p_transfer_id: input.transferId,
          p_receipt_event_id: input.receiptEventId, p_line_number: input.lineNumber,
          p_actual_variant_id: input.actualVariantId, p_actual_batch_id: input.actualBatchId ?? null,
          p_quarantine_location_id: input.quarantineLocationId,
          p_quarantine_custody_account_id: input.quarantineCustodyAccountId,
          p_reason: input.reason, p_idempotency_key: input.idempotencyKey
        },
        requiredBranchIds: []
      };
    case 'submit_wrong_item_return':
      return {
        name: 'inventory_submit_wrong_item_return_v1',
        args: {
          p_salon_id: salonId, p_wrong_item_event_id: input.wrongItemEventId,
          p_return_target: input.returnTarget,
          p_supplier_reference: input.supplierReference ?? null,
          p_reason: input.reason, p_idempotency_key: input.idempotencyKey
        },
        requiredBranchIds: []
      };
    case 'review_dispatch_wrong_item_return':
      return {
        name: 'inventory_review_dispatch_wrong_item_return_v1',
        args: {
          p_salon_id: salonId, p_request_event_id: input.requestEventId,
          p_decision: input.decision,
          p_transit_location_id: input.transitLocationId ?? null,
          p_transporter_user_id: input.transporterUserId ?? null,
          p_reason: input.reason ?? null
        },
        requiredBranchIds: []
      };
    case 'confirm_wrong_item_return_receipt':
      return {
        name: 'inventory_confirm_wrong_item_return_receipt_v1',
        args: {
          p_salon_id: salonId, p_request_event_id: input.requestEventId,
          p_receipt_reference: input.receiptReference,
          p_source_quarantine_location_id: input.sourceQuarantineLocationId ?? null,
          p_source_quarantine_custody_account_id: input.sourceQuarantineCustodyAccountId ?? null,
          p_reason: input.reason ?? null
        },
        requiredBranchIds: []
      };
  }
}

export function inventoryMutationFailure(errorMessage: string | undefined): {
  status: number; code: string; message: string;
} {
  const message = errorMessage ?? '';
  if (/forbidden|approval_limit_exceeded|threshold_not_met|self_approval|self_review|independent_receipt_required|dual_reviewers_must_be_distinct/i.test(message)) {
    return { status: 403, code: 'inventory_operation_forbidden', message: 'Your inventory permissions do not allow this operation.' };
  }
  if (/not_pending|not_postable|not_found|unavailable|already_posted|not_approved|not_reviewable|not_receivable|not_reconcilable|not_usable|not_dispatched|not_open|missing|already_reviewed|already_received|already_identified|already_open_or_closed|matches_expected|side_already_reviewed|shortage|writeoff|quarantine_mismatch|quantity_changed|idempotency_key_payload_mismatch|processing|insufficient|conflict|race/i.test(message)) {
    return { status: 409, code: 'inventory_operation_conflict', message: 'The inventory operation could not be completed in its current state. Refresh and review it.' };
  }
  if (/invalid|quantity|reason|description_required|required|batch_required|expiry|serial_tracking_not_yet_supported|line_shape/i.test(message)) {
    return { status: 400, code: 'invalid_inventory_operation', message: 'Check the inventory operation details and try again.' };
  }
  return { status: 500, code: 'inventory_operation_failed', message: 'The inventory operation failed. Please try again or contact an administrator.' };
}
