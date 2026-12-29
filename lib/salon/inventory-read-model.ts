export type InventoryStockState = 'out_of_stock' | 'low_stock' | 'in_stock';

const SCALE = 1_000_000n;
const DECIMAL = /^(?:0|[1-9]\\d*)(?:\\.\\d{1,6})?$/;

function toScaled(value: string | number): bigint {
  const raw = String(value);
  if (!DECIMAL.test(raw)) throw new Error('invalid_inventory_quantity');
  const [whole, fraction = ''] = raw.split('.');
  return BigInt(whole) * SCALE + BigInt((fraction + '000000').slice(0, 6));
}

export function addInventoryQuantities(values: Array<string | number>): string {
  const total = values.reduce((sum, value) => sum + toScaled(value), 0n);
  const whole = total / SCALE;
  const fraction = (total % SCALE).toString().padStart(6, '0').replace(/0+$/, '');
  return fraction ? `${whole}.${fraction}` : whole.toString();
}

export function inventoryStockState(quantity: string, reorderLevel: string): InventoryStockState {
  const available = toScaled(quantity);
  const reorder = toScaled(reorderLevel);
  if (available === 0n) return 'out_of_stock';
  if (available <= reorder) return 'low_stock';
  return 'in_stock';
}

export type InventoryVariantReadRow = {
  id: string;
  productId: string;
  sku: string;
  name: string;
  baseUnitId: string;
  reorderLevel: string;
  trackingMode: string;
  unitLabel: string;
  unitCode: string;
  usableQuantity: string;
  usableLocations: number;
  packagingLabels: string[];
  stockState: InventoryStockState;
};

export function buildInventoryVariantReadRows(input: {
  variants: Array<{ id: string; product_id: string; sku: string; name: string; base_unit_id: string; reorder_level: string | number; tracking_mode: string }>;
  units: Array<{ id: string; label: string; code: string }>;
  packaging: Array<{ variant_id: string; package_label: string }>;
  stock: Array<{ variant_id: string; location_id: string; quantity_usable: string | number }>;
}): InventoryVariantReadRow[] {
  const units = new Map(input.units.map((unit) => [unit.id, unit]));
  const packaging = new Map<string, string[]>();
  for (const item of input.packaging) {
    const list = packaging.get(item.variant_id) ?? [];
    list.push(item.package_label);
    packaging.set(item.variant_id, list);
  }
  const stock = new Map<string, Array<{ locationId: string; quantity: string }>>();
  for (const item of input.stock) {
    const list = stock.get(item.variant_id) ?? [];
    list.push({ locationId: item.location_id, quantity: String(item.quantity_usable) });
    stock.set(item.variant_id, list);
  }
  return input.variants.map((variant) => {
    const unit = units.get(variant.base_unit_id);
    const rows = stock.get(variant.id) ?? [];
    const quantity = addInventoryQuantities(rows.map((row) => row.quantity));
    const locations = new Set(rows.filter((row) => toScaled(row.quantity) > 0n).map((row) => row.locationId));
    const reorderLevel = String(variant.reorder_level);
    return {
      id: variant.id,
      productId: variant.product_id,
      sku: variant.sku,
      name: variant.name,
      baseUnitId: variant.base_unit_id,
      reorderLevel,
      trackingMode: variant.tracking_mode,
      unitLabel: unit?.label ?? 'Unknown unit',
      unitCode: unit?.code ?? 'unknown',
      usableQuantity: quantity,
      usableLocations: locations.size,
      packagingLabels: packaging.get(variant.id) ?? [],
      stockState: inventoryStockState(quantity, reorderLevel)
    };
  });
}
