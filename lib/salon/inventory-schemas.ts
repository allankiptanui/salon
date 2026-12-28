import { z } from 'zod';

const uuid = z.string().uuid();
const nonNegativeDecimal6 = z.string()
  .trim()
  .regex(/^(?:0|[1-9]\d*)(?:\.\d{1,6})?$/, 'Use a non-negative decimal with up to 6 places.');
const decimal6 = z.string()
  .trim()
  .regex(/^(?:0|[1-9]\d*)(?:\.\d{1,6})?$/, 'Use a non-negative decimal with up to 6 places.')
  .refine((value) => /[1-9]/.test(value), 'Quantity must be greater than zero.');
const optionalText = (max: number) => z.string().trim().max(max).optional().nullable();

export const inventoryUnitBody = z.object({
  code: z.string().trim().regex(/^[a-z][a-z0-9_]{0,15}$/),
  label: z.string().trim().min(1).max(40),
  dimension: z.enum(['count','volume','mass','length']),
  precisionScale: z.number().int().min(0).max(6).default(3)
});

export const inventoryCategoryBody = z.object({
  parentId: uuid.nullable().optional(),
  name: z.string().trim().min(2).max(80),
  description: optionalText(500),
  active: z.boolean().default(true)
});

export const inventoryProductBody = z.object({
  categoryId: uuid.nullable().optional(),
  name: z.string().trim().min(2).max(160),
  brand: optionalText(80),
  description: optionalText(2000),
  productType: z.enum(['retail','backbar','both']),
  active: z.boolean().default(true)
});

export const inventoryVariantBody = z.object({
  productId: uuid,
  sku: z.string().trim().min(1).max(64),
  name: z.string().trim().min(1).max(120),
  baseUnitId: uuid,
  trackingMode: z.enum(['none','batch','serial']).default('none'),
  reorderLevel: z.string().trim().regex(/^(?:0|[1-9]\d*)(?:\.\d{1,6})?$/).default('0'),
  active: z.boolean().default(true)
});

export const inventoryPackagingBody = z.object({
  variantId: uuid,
  packageCode: z.string().trim().min(1).max(40),
  packageLabel: z.string().trim().min(1).max(80),
  baseQuantity: decimal6,
  isDefault: z.boolean().default(false),
  active: z.boolean().default(true)
});

export const inventoryBarcodeBody = z.object({
  variantId: uuid,
  packagingId: uuid.nullable().optional(),
  barcode: z.string().trim().min(4).max(128),
  symbology: z.enum(['ean8','ean13','upc_a','upc_e','code128','qr','unknown']).default('unknown'),
  active: z.boolean().default(true)
});

export const inventoryLocationBody = z.object({
  branchId: uuid,
  code: z.string().trim().min(1).max(32),
  name: z.string().trim().min(2).max(80),
  locationType: z.enum(['stockroom','retail_floor','backbar','quarantine','receiving']),
  active: z.boolean().default(true)
});

export const inventoryBatchBody = z.object({
  variantId: uuid,
  batchCode: z.string().trim().min(1).max(100),
  supplierReference: optionalText(160),
  manufacturedAt: z.string().date().nullable().optional(),
  expiresOn: z.string().date().nullable().optional()
}).refine((value) => !value.manufacturedAt || !value.expiresOn || value.expiresOn >= value.manufacturedAt,
  'Expiry date cannot be earlier than manufacture date.');

export const inventoryStockChangeBody = z.object({
  branchId: uuid,
  locationId: uuid,
  variantId: uuid,
  batchId: uuid.nullable().optional(),
  custodyAccountId: uuid,
  quantity: decimal6,
  unitCostMinor: nonNegativeDecimal6.optional(),
  reason: z.string().trim().min(3).max(1000),
  idempotencyKey: z.string().min(16).max(128)
});

export const inventoryTransferRequestBody = z.object({
  sourceBranchId: uuid,
  destinationBranchId: uuid,
  reason: z.string().trim().min(3).max(1000),
  idempotencyKey: z.string().min(16).max(128),
  lines: z.array(z.object({
    variantId: uuid,
    batchId: uuid.nullable().optional(),
    sourceLocationId: uuid,
    destinationLocationId: uuid,
    sourceCustodyAccountId: uuid,
    destinationCustodyAccountId: uuid,
    quantity: decimal6,
    packagingId: uuid.nullable().optional()
  })).min(1).max(100)
}).refine((value) => value.sourceBranchId !== value.destinationBranchId,
  'A transfer must use different source and destination branches.');

export const inventoryQualityEventBody = z.object({
  branchId: uuid,
  variantId: uuid,
  batchId: uuid.nullable().optional(),
  locationId: uuid.nullable().optional(),
  eventType: z.enum(['inspection','quarantine','release','damage','expiry','recall','disposal','condition_change']),
  outcome: z.enum(['pass','fail','pending','not_applicable']),
  quantity: decimal6.nullable().optional(),
  reason: z.string().trim().min(3).max(1000),
  metadata: z.record(z.string(), z.unknown()).default({})
});

export type InventoryUnitInput = z.infer<typeof inventoryUnitBody>;
export type InventoryProductInput = z.infer<typeof inventoryProductBody>;
export type InventoryVariantInput = z.infer<typeof inventoryVariantBody>;
export type InventoryPackagingInput = z.infer<typeof inventoryPackagingBody>;
export type InventoryTransferRequestInput = z.infer<typeof inventoryTransferRequestBody>;
