import { describe, expect, it } from 'vitest';
import {
  addInventoryQuantities,
  buildInventoryVariantReadRows,
  inventoryStockState
} from '@/lib/salon/inventory-read-model';

describe('inventory read model arithmetic', () => {
  it('sums numeric quantities exactly without floating-point drift', () => {
    expect(addInventoryQuantities(['0.1', '0.2', '1.000001'])).toBe('1.300001');
    expect(addInventoryQuantities([])).toBe('0');
    expect(() => addInventoryQuantities(['1.0000001'])).toThrow('invalid_inventory_quantity');
  });

  it('classifies zero, low and healthy stock against the variant reorder threshold', () => {
    expect(inventoryStockState('0', '2')).toBe('out_of_stock');
    expect(inventoryStockState('2', '2')).toBe('low_stock');
    expect(inventoryStockState('2.000001', '2')).toBe('in_stock');
  });

  it('builds variant rows using only supplied branch-usable stock and packaging', () => {
    const rows = buildInventoryVariantReadRows({
      variants: [{
        id: 'variant-1', product_id: 'product-1', sku: 'SKU-1', name: '500ml',
        base_unit_id: 'unit-ml', reorder_level: '100', tracking_mode: 'batch'
      }],
      units: [{ id: 'unit-ml', label: 'Millilitre', code: 'ml' }],
      packaging: [
        { variant_id: 'variant-1', package_label: 'Bottle' },
        { variant_id: 'variant-1', package_label: 'Carton' }
      ],
      stock: [
        { variant_id: 'variant-1', location_id: 'location-1', quantity_usable: '125.25' },
        { variant_id: 'variant-1', location_id: 'location-2', quantity_usable: '25' }
      ]
    });
    expect(rows[0]).toMatchObject({
      sku: 'SKU-1', unitLabel: 'Millilitre', usableQuantity: '150.25',
      usableLocations: 2, packagingLabels: ['Bottle', 'Carton'], stockState: 'in_stock'
    });
  });

  it('does not count a zero-quantity location as a stock location', () => {
    const rows = buildInventoryVariantReadRows({
      variants: [{
        id: 'variant-1', product_id: 'product-1', sku: 'SKU-1', name: '500ml',
        base_unit_id: 'unit-ml', reorder_level: '1', tracking_mode: 'none'
      }],
      units: [{ id: 'unit-ml', label: 'Millilitre', code: 'ml' }],
      packaging: [],
      stock: [{ variant_id: 'variant-1', location_id: 'location-1', quantity_usable: '0' }]
    });
    expect(rows[0].usableLocations).toBe(0);
    expect(rows[0].stockState).toBe('out_of_stock');
  });
});
