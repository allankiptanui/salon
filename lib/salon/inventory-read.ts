import 'server-only';

import { createClient } from '@/lib/supabase/server';
import { admin } from '@/lib/supabase/admin';
import type { Session } from '@/lib/session';
import { buildInventoryVariantReadRows, type InventoryVariantReadRow } from '@/lib/salon/inventory-read-model';

export type InventoryReadModel = {
  branchId: string;
  branchName: string;
  branches: Array<{ id: string; name: string }>;
  categories: Array<{ id: string; name: string }>;
  products: Array<{
    id: string;
    name: string;
    brand: string | null;
    productType: string;
    categoryId: string | null;
    categoryName: string;
    variants: InventoryVariantReadRow[];
  }>;
  page: number;
  pageSize: number;
  totalProducts: number;
  totalVariants: number;
  activeLocations: number;
  totalUsableQuantity: string;
  lowStockVariants: number;
  outOfStockVariants: number;
};

export class InventoryReadError extends Error {
  constructor(public readonly code: 'inventory_forbidden' | 'inventory_branch_forbidden' | 'inventory_read_failed') {
    super(code);
    this.name = 'InventoryReadError';
  }
}

export async function loadInventoryReadModel(
  session: Session,
  options: { branchId?: string; search?: string; page?: number } = {}
): Promise<InventoryReadModel> {
  const branchId = options.branchId ?? session.branchId;
  const page = options.page ?? 1;
  const pageSize = 50;
  if (!session.branchIds.includes(branchId)) throw new InventoryReadError('inventory_branch_forbidden');

  // Capability decisions run with the caller's authenticated JWT. The service-role
  // client is used only after this branch-scoped authorization succeeds.
  const caller = await createClient();
  const [catalogueAccess, stockAccess] = await Promise.all([
    caller.rpc('has_inventory_capability_v1', {
      p_salon_id: session.salonId, p_branch_id: branchId, p_capability: 'view_catalogue'
    }),
    caller.rpc('has_inventory_capability_v1', {
      p_salon_id: session.salonId, p_branch_id: branchId, p_capability: 'view_stock'
    })
  ]);
  if (catalogueAccess.error || stockAccess.error
    || catalogueAccess.data !== true || stockAccess.data !== true) {
    throw new InventoryReadError('inventory_forbidden');
  }

  const db = admin();
  const [branchResult, categoryResult, productResult, locationResult] = await Promise.all([
    db.from('salon_branches').select('id,name').eq('salon_id', session.salonId)
      .eq('active', true).in('id', session.branchIds).order('name'),
    db.from('inventory_categories').select('id,name').eq('salon_id', session.salonId)
      .eq('active', true).order('name'),
    (() => {
      let query = db.from('inventory_products')
        .select('id,name,brand,product_type,category_id', { count: 'exact' })
        .eq('salon_id', session.salonId).eq('active', true)
        .order('name').range((page - 1) * pageSize, page * pageSize - 1);
      const search = options.search?.trim();
      if (search) query = query.ilike('name', `%${search.replace(/[\\%_]/g, '\\$&')}%`);
      return query;
    })(),
    db.from('inventory_locations').select('id,name,location_type')
      .eq('salon_id', session.salonId).eq('branch_id', branchId).eq('active', true)
      .order('name')
  ]);

  if (branchResult.error || categoryResult.error || productResult.error || locationResult.error) {
    throw new InventoryReadError('inventory_read_failed');
  }
  const branches = (branchResult.data ?? []) as Array<{ id: string; name: string }>;
  const selectedBranch = branches.find((branch) => branch.id === branchId);
  if (!selectedBranch) throw new InventoryReadError('inventory_branch_forbidden');

  const products = productResult.data ?? [];
  const productIds = products.map((product: { id: string }) => product.id);
  const [variantResult,] = await Promise.all([
    productIds.length
      ? db.from('inventory_variants')
        .select('id,product_id,sku,name,base_unit_id,reorder_level,tracking_mode')
        .eq('salon_id', session.salonId).in('product_id', productIds).eq('active', true)
        .order('sku')
      : Promise.resolve({ data: [], error: null })
  ]);
  if (variantResult.error) throw new InventoryReadError('inventory_read_failed');

  const variants = variantResult.data ?? [];
  const variantIds = variants.map((variant: { id: string }) => variant.id);
  const unitIds = [...new Set(variants.map((variant: { base_unit_id: string }) => variant.base_unit_id))];

  const [unitResult, packagingResult, stockResult] = await Promise.all([
    unitIds.length
      ? db.from('inventory_units').select('id,label,code').eq('salon_id', session.salonId).in('id', unitIds)
      : Promise.resolve({ data: [], error: null }),
    variantIds.length
      ? db.from('inventory_packaging').select('variant_id,package_label')
        .eq('salon_id', session.salonId).in('variant_id', variantIds).eq('active', true)
      : Promise.resolve({ data: [], error: null }),
    variantIds.length
      ? db.from('inventory_usable_stock_v1').select('variant_id,location_id,quantity_usable')
        .eq('salon_id', session.salonId).eq('branch_id', branchId).in('variant_id', variantIds)
      : Promise.resolve({ data: [], error: null })
  ]);
  if (unitResult.error || packagingResult.error || stockResult.error) {
    throw new InventoryReadError('inventory_read_failed');
  }

  const variantRows = buildInventoryVariantReadRows({
    variants: variants as never[],
    units: unitResult.data ?? [],
    packaging: packagingResult.data ?? [],
    stock: stockResult.data ?? []
  });
  const variantsByProduct = new Map<string, InventoryVariantReadRow[]>();
  for (const variant of variantRows) {
    const list = variantsByProduct.get(variant.productId) ?? [];
    list.push(variant);
    variantsByProduct.set(variant.productId, list);
  }
  const categories = categoryResult.data ?? [];
  const categoryNames = new Map(categories.map((category: { id: string; name: string }) => [category.id, category.name]));
  const productRows = products.map((product: any) => ({
    id: product.id,
    name: product.name,
    brand: product.brand,
    productType: product.product_type,
    categoryId: product.category_id,
    categoryName: product.category_id ? categoryNames.get(product.category_id) ?? 'Uncategorised' : 'Uncategorised',
    variants: variantsByProduct.get(product.id) ?? []
  }));
  const allVariants = variantRows;
  const totalUsableQuantity = allVariants.reduce((total, variant) => {
    const [whole, fraction = ''] = variant.usableQuantity.split('.');
    const scaled = BigInt(whole) * 1_000_000n + BigInt((fraction + '000000').slice(0, 6));
    return total + scaled;
  }, 0n);
  const totalWhole = totalUsableQuantity / 1_000_000n;
  const totalFraction = (totalUsableQuantity % 1_000_000n).toString().padStart(6, '0').replace(/0+$/, '');

  return {
    branchId,
    branchName: selectedBranch.name,
    branches,
    categories: categories.map((category: { id: string; name: string }) => ({ id: category.id, name: category.name })),
    products: productRows,
    page,
    pageSize,
    totalProducts: productResult.count ?? productRows.length,
    totalVariants: allVariants.length,
    activeLocations: locationResult.data?.length ?? 0,
    totalUsableQuantity: totalFraction ? `${totalWhole}.${totalFraction}` : totalWhole.toString(),
    lowStockVariants: allVariants.filter((variant) => variant.stockState === 'low_stock').length,
    outOfStockVariants: allVariants.filter((variant) => variant.stockState === 'out_of_stock').length
  };
}
