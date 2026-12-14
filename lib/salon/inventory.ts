// Pure inventory helpers (no I/O) so they can be unit tested. Server routes and pages share them.
// Money is KES MINOR UNITS (1 KES = 100) in inventory tables; the rest of the app uses whole shillings.
import { z } from 'zod';
import { can, type Role } from '@/lib/permissions';

export const PRODUCT_TYPES = ['retail', 'backbar', 'both'] as const;
export type ProductType = (typeof PRODUCT_TYPES)[number];
export const UNITS = ['each', 'ml', 'l', 'g', 'kg'] as const;
export type Unit = (typeof UNITS)[number];
export const LOCATION_TYPES = ['stockroom', 'retail_floor', 'backbar', 'quarantine'] as const;
export const MOVEMENT_TYPES = [
  'opening', 'receipt', 'sale', 'service_consumption', 'transfer_in', 'transfer_out',
  'adjustment', 'customer_return', 'supplier_return', 'damaged', 'wastage'
] as const;
export const MANUAL_STOCK_TYPES = ['opening', 'adjustment', 'damaged', 'wastage'] as const;
export type ManualStockType = (typeof MANUAL_STOCK_TYPES)[number];

export const MOVEMENT_LABELS: Record<string, string> = {
  opening: 'Opening balance', receipt: 'Purchase receipt', sale: 'Retail sale', service_consumption: 'Service use',
  transfer_in: 'Transfer in', transfer_out: 'Transfer out', adjustment: 'Adjustment', customer_return: 'Customer return',
  supplier_return: 'Supplier return', damaged: 'Damaged stock', wastage: 'Wastage'
};

// ---------------------------------------------------------------- money
/** "1,250.50" or "1250.5" -> 125050 minor units. Returns null for anything that is not a plain non-negative amount. */
export function parseKesToMinor(input: string | number): number | null {
  const raw = typeof input === 'number' ? String(input) : input.trim().replace(/,/g, '');
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(raw)) return null;
  const [whole, frac = ''] = raw.split('.');
  const minor = Number(whole) * 100 + Number((frac + '00').slice(0, 2));
  return Number.isSafeInteger(minor) && minor <= 2_147_483_647 ? minor : null;
}
export function minorToKes(minor: number | string | null | undefined, opts: { decimals?: number } = {}): string {
  if (minor === null || minor === undefined || minor === '') return '—';
  const n = Number(minor) / 100;
  if (!Number.isFinite(n)) return '—';
  const decimals = opts.decimals ?? (Number.isInteger(n) ? 0 : 2);
  return `KES ${n.toLocaleString('en-KE', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}`;
}
/**
 * "0.8" KES -> "80" minor units; "0.00375" -> "0.375". Pure string arithmetic (no floats) so unit costs per ml/g stay exact.
 * Accepts up to 6 decimal places of KES (the database keeps 4 decimal places of minor units). Returns null if invalid.
 */
export function kesToMinorString(input: string): string | null {
  const raw = input.trim().replace(/,/g, '');
  if (!/^\d{1,10}(\.\d{1,6})?$/.test(raw)) return null;
  const [whole, frac = ''] = raw.split('.');
  const intPart = (whole + frac.slice(0, 2).padEnd(2, '0')).replace(/^0+(?=\d)/, '');
  const decPart = frac.slice(2).replace(/0+$/, '');
  return decPart ? `${intPart}.${decPart}` : intPart;
}
/** Business-facing timestamp in Africa/Nairobi, e.g. "14 Dec 2026, 14:33". */
export function formatNairobi(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-KE', { timeZone: 'Africa/Nairobi', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });
}
/** quantity x average unit cost (minor units, may be fractional) -> whole minor units, rounded half up. */
export function valueMinor(quantity: number | string, avgUnitCostMinor: number | string | null): number {
  if (avgUnitCostMinor === null) return 0;
  return Math.round(Number(quantity) * Number(avgUnitCostMinor));
}

// ------------------------------------------------------------- quantities
export const QUANTITY_RE = /^\d{1,11}(\.\d{1,3})?$/;
export const COST_RE = /^\d{1,12}(\.\d{1,4})?$/;
export function formatQuantity(q: number | string | null | undefined): string {
  if (q === null || q === undefined || q === '') return '0';
  const n = Number(q);
  if (!Number.isFinite(n)) return '0';
  return n.toLocaleString('en-KE', { maximumFractionDigits: 3 });
}
export type StockStatus = 'out' | 'low' | 'ok';
/** Out when nothing is left; low when at or below a positive reorder level. */
export function stockStatus(onHand: number, reorderLevel: number): StockStatus {
  if (onHand <= 0) return 'out';
  if (reorderLevel > 0 && onHand <= reorderLevel) return 'low';
  return 'ok';
}

// --------------------------------------------------------- scope and roles
export type BranchScope = { ok: true; branchIds: string[] } | { ok: false };
/** The requested branch must be one the session is assigned to. Empty/omitted means "all my branches". */
export function resolveBranchScope(sessionBranchIds: readonly string[], requested?: string | null): BranchScope {
  if (!requested) return sessionBranchIds.length ? { ok: true, branchIds: [...sessionBranchIds] } : { ok: false };
  return sessionBranchIds.includes(requested) ? { ok: true, branchIds: [requested] } : { ok: false };
}
/** Which product types a role may see. Stylists see backbar; reception sees retail; managers/admins see all. */
export function visibleProductTypes(role: Role): ProductType[] | null {
  if (role === 'staff') return ['backbar', 'both'];
  if (role === 'receptionist') return ['retail', 'both'];
  if (can(role, 'inventory:manage')) return ['retail', 'backbar', 'both'];
  return null; // no inventory access (customers)
}
const COST_FIELDS = ['purchase_cost_minor', 'avg_unit_cost_minor', 'unit_cost_minor', 'value_minor'] as const;
/** Remove every cost/margin field unless the role may view costs. Applied to every inventory API response. */
export function redactCosts<T extends Record<string, unknown>>(row: T, role: Role): T {
  if (can(role, 'inventory:view_cost')) return row;
  const copy: Record<string, unknown> = { ...row };
  for (const f of COST_FIELDS) delete copy[f];
  return copy as T;
}

// ------------------------------------------------------------ query safety
/** Strip characters that carry meaning inside a PostgREST .or()/ilike filter. */
export function safeSearchTerm(raw: string | null | undefined): string {
  return (raw ?? '').replace(/[,()%*\\:"'`;]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
}

// ------------------------------------------------------------------ schemas
const uuid = z.string().uuid();
const trimmed = (min: number, max: number) => z.string().trim().min(min).max(max);
const optionalText = (max: number) => z.string().trim().max(max).optional().nullable().transform((v) => (v ? v : null));
const minor = z.number().int().min(0).max(2_147_483_647);
export const idempotencyKey = z.string().min(8).max(100).regex(/^[A-Za-z0-9._:-]+$/);

export const productCreateBody = z.object({
  sku: trimmed(1, 64), barcode: optionalText(64), name: trimmed(2, 160), description: optionalText(2000),
  categoryId: uuid.nullable().optional(), brand: optionalText(80),
  unitOfMeasure: z.enum(UNITS), productType: z.enum(PRODUCT_TYPES),
  purchaseCostMinor: minor.default(0), retailPriceMinor: minor.default(0),
  reorderLevel: z.string().regex(QUANTITY_RE).default('0')
}).strict();

export const productPatchBody = z.object({
  sku: trimmed(1, 64), barcode: optionalText(64), name: trimmed(2, 160), description: optionalText(2000),
  categoryId: uuid.nullable(), brand: optionalText(80),
  unitOfMeasure: z.enum(UNITS), productType: z.enum(PRODUCT_TYPES),
  purchaseCostMinor: minor, retailPriceMinor: minor,
  reorderLevel: z.string().regex(QUANTITY_RE), active: z.boolean()
}).partial().strict().refine((v) => Object.keys(v).length > 0, 'Nothing to update.');

export const categoryBody = z.object({ name: trimmed(2, 80) }).strict();
export const categoryPatchBody = z.object({ name: trimmed(2, 80), active: z.boolean() }).partial().strict()
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update.');

export const locationBody = z.object({
  branchId: uuid, name: trimmed(2, 80), locationType: z.enum(LOCATION_TYPES).default('stockroom')
}).strict();
export const locationPatchBody = z.object({ name: trimmed(2, 80), locationType: z.enum(LOCATION_TYPES), active: z.boolean() })
  .partial().strict().refine((v) => Object.keys(v).length > 0, 'Nothing to update.');

/** Manual stock operations. Clients send a positive quantity; the server decides the sign. */
export const stockChangeBody = z.object({
  locationId: uuid, productId: uuid, type: z.enum(MANUAL_STOCK_TYPES),
  direction: z.enum(['increase', 'decrease']).optional(),
  quantity: z.string().regex(QUANTITY_RE).refine((v) => Number(v) > 0, 'Quantity must be greater than zero.'),
  unitCostMinor: z.string().regex(COST_RE).optional(),
  reason: z.string().trim().max(500).optional().default(''),
  idempotencyKey
}).strict().superRefine((v, ctx) => {
  if (v.type === 'adjustment' && !v.direction) ctx.addIssue({ code: 'custom', path: ['direction'], message: 'Choose increase or decrease.' });
  if ((v.type === 'adjustment' || v.type === 'damaged' || v.type === 'wastage') && v.reason.length < 3)
    ctx.addIssue({ code: 'custom', path: ['reason'], message: 'A reason of at least 3 characters is required.' });
  if (v.type === 'opening' && !v.unitCostMinor) ctx.addIssue({ code: 'custom', path: ['unitCostMinor'], message: 'Unit cost is required for an opening balance.' });
  if (v.type === 'adjustment' && v.direction === 'increase' && !v.unitCostMinor)
    ctx.addIssue({ code: 'custom', path: ['unitCostMinor'], message: 'Unit cost is required when increasing stock.' });
});
/** The signed quantity for the database function. */
export function signedDelta(v: { type: ManualStockType; direction?: 'increase' | 'decrease'; quantity: string }): string {
  const negative = v.type === 'damaged' || v.type === 'wastage' || (v.type === 'adjustment' && v.direction === 'decrease');
  return negative ? `-${v.quantity}` : v.quantity;
}

export const transferBody = z.object({
  fromLocationId: uuid, toLocationId: uuid, productId: uuid,
  quantity: z.string().regex(QUANTITY_RE).refine((v) => Number(v) > 0, 'Quantity must be greater than zero.'),
  reason: trimmed(3, 500), idempotencyKey
}).strict().refine((v) => v.fromLocationId !== v.toLocationId, { path: ['toLocationId'], message: 'Choose two different locations.' });

export const productListQuery = z.object({
  q: z.string().max(80).optional(), category: uuid.optional(), type: z.enum(PRODUCT_TYPES).optional(),
  status: z.enum(['active', 'archived', 'all']).default('active'), branch: uuid.optional(),
  stock: z.enum(['low', 'out']).optional(),
  page: z.coerce.number().int().min(1).max(1000).default(1), pageSize: z.coerce.number().int().min(1).max(100).default(25)
});
export const movementListQuery = z.object({
  branch: uuid.optional(), product: uuid.optional(), location: uuid.optional(), type: z.enum(MOVEMENT_TYPES).optional(),
  from: z.string().datetime({ offset: true }).optional(), to: z.string().datetime({ offset: true }).optional(),
  page: z.coerce.number().int().min(1).max(1000).default(1), pageSize: z.coerce.number().int().min(1).max(100).default(50)
});
export const stockListQuery = z.object({
  branch: uuid.optional(), location: uuid.optional(), product: uuid.optional(), status: z.enum(['low', 'out']).optional()
});
