export type InventoryStockCondition =
  | 'usable'
  | 'quarantined'
  | 'damaged'
  | 'expired'
  | 'recalled'
  | 'in_transit';

export type InventoryCustodyType =
  | 'location'
  | 'staff'
  | 'reservation'
  | 'in_transit'
  | 'supplier'
  | 'customer'
  | 'quarantine';

export type InventoryAvailabilityRow = {
  quantity: string;
  condition: InventoryStockCondition;
  custodyType: InventoryCustodyType;
  batchExpiresOn: string | null;
  batchRecalledAt: string | null;
  custodyActive: boolean;
};

const SCALE = 6;
const FACTOR = 10n ** BigInt(SCALE);

function parseScaled(value: string, scale = SCALE): bigint {
  if (typeof value !== 'string' || !/^-?(?:0|[1-9]\d*)(?:\.\d{1,6})?$/.test(value)) {
    throw new Error('invalid_decimal');
  }
  const negative = value.startsWith('-');
  const unsigned = negative ? value.slice(1) : value;
  const [whole, fraction = ''] = unsigned.split('.');
  const scaled = BigInt(whole) * (10n ** BigInt(scale))
    + BigInt((fraction + '0'.repeat(scale)).slice(0, scale) || '0');
  return negative ? -scaled : scaled;
}

function roundDivide(numerator: bigint, denominator: bigint): bigint {
  if (denominator <= 0n) throw new Error('invalid_denominator');
  const negative = numerator < 0n;
  const absolute = negative ? -numerator : numerator;
  const rounded = (absolute + denominator / 2n) / denominator;
  return negative ? -rounded : rounded;
}

export function formatInventoryDecimal(value: bigint, scale = SCALE): string {
  const negative = value < 0n;
  const absolute = negative ? -value : value;
  const factor = 10n ** BigInt(scale);
  const whole = absolute / factor;
  const fraction = (absolute % factor).toString().padStart(scale, '0').replace(/0+$/, '');
  return `${negative ? '-' : ''}${whole.toString()}${fraction ? `.${fraction}` : ''}`;
}

/** Convert a package count to the variant's base unit without floating-point arithmetic. */
export function convertPackagingQuantity(
  packageCount: string,
  baseQuantityPerPackage: string
): string {
  const packages = parseScaled(packageCount);
  const factor = parseScaled(baseQuantityPerPackage);
  if (packages <= 0n || factor <= 0n) throw new Error('quantity_must_be_positive');
  return formatInventoryDecimal(roundDivide(packages * factor, FACTOR));
}

/** Calculate branch weighted-average unit cost. Inputs/outputs are KES minor units per base unit. */
export function calculateWeightedAverageCost(
  rows: Array<{ quantity: string; unitCostMinor: string }>
): string {
  let totalQuantity = 0n;
  let totalExtendedCost = 0n;
  for (const row of rows) {
    const quantity = parseScaled(row.quantity);
    const unitCost = parseScaled(row.unitCostMinor);
    if (quantity < 0n || unitCost < 0n) throw new Error('negative_costing_input');
    totalQuantity += quantity;
    totalExtendedCost += quantity * unitCost;
  }
  if (totalQuantity === 0n) return '0';
  return formatInventoryDecimal(roundDivide(totalExtendedCost, totalQuantity));
}

/** Sum only usable, non-reserved, non-transit, non-expired and non-recalled stock. */
export function calculateUsableQuantity(
  rows: InventoryAvailabilityRow[],
  asOfDate: string
): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(asOfDate)) throw new Error('invalid_as_of_date');
  const parsedDate = new Date(`${asOfDate}T00:00:00.000Z`);
  if (Number.isNaN(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== asOfDate) {
    throw new Error('invalid_as_of_date');
  }
  let total = 0n;
  for (const row of rows) {
    if (!row.custodyActive || row.condition !== 'usable') continue;
    if (['reservation', 'in_transit', 'supplier', 'customer', 'quarantine'].includes(row.custodyType)) continue;
    if (row.batchRecalledAt !== null) continue;
    if (row.batchExpiresOn !== null && row.batchExpiresOn < asOfDate) continue;
    const quantity = parseScaled(row.quantity);
    if (quantity < 0n) throw new Error('negative_stock_quantity');
    total += quantity;
  }
  return formatInventoryDecimal(total);
}

/** Canonicalize JSON-compatible values so request digests are stable across key order. */
export function canonicalInventoryRequest(value: unknown): string {
  const normalize = (input: unknown): unknown => {
    if (input === null || typeof input === 'string' || typeof input === 'boolean') return input;
    if (typeof input === 'number') {
      if (!Number.isFinite(input)) throw new Error('invalid_request_number');
      return input;
    }
    if (Array.isArray(input)) return input.map(normalize);
    if (typeof input === 'object') {
      const prototype = Object.getPrototypeOf(input);
      if (prototype !== Object.prototype && prototype !== null) throw new Error('invalid_request_object');
      const object = input as Record<string, unknown>;
      const output: Record<string, unknown> = {};
      for (const key of Object.keys(object).sort()) {
        if (object[key] === undefined) throw new Error('undefined_request_value');
        output[key] = normalize(object[key]);
      }
      return output;
    }
    throw new Error('invalid_request_value');
  };
  return JSON.stringify(normalize(value));
}
