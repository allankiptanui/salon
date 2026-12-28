export type AgeCategory = {
  id: string;
  key: string;
  minAge: number;
  maxAge: number | null;
  active: boolean;
};

export type ServicePriceVariant = {
  branchId: string | null;
  categoryId: string;
  price: number;
  active: boolean;
  startsOn: string;
  endsOn: string | null;
};

export type ResolvedServicePrice = {
  price: number;
  category: AgeCategory;
  source: 'branch_variant' | 'salon_variant' | 'adult_base';
};

export function resolveAgeCategory(age: number, categories: AgeCategory[]): AgeCategory | null {
  if (!Number.isInteger(age) || age < 0 || age > 120) return null;
  const matches = categories.filter((item) =>
    item.active && age >= item.minAge && (item.maxAge === null || age <= item.maxAge)
  );
  return matches.length === 1 ? matches[0] : null;
}

export function validateAgeCategories(categories: AgeCategory[]): string[] {
  const errors: string[] = [];
  const active = categories.filter((item) => item.active).sort((a, b) => a.minAge - b.minAge);
  for (const item of active) {
    if (!item.key.trim() || !Number.isInteger(item.minAge) || item.minAge < 0 ||
      (item.maxAge !== null && (!Number.isInteger(item.maxAge) || item.maxAge < item.minAge))) {
      errors.push(`Invalid age range for ${item.key || item.id}.`);
    }
  }
  for (let index = 1; index < active.length; index += 1) {
    const previous = active[index - 1];
    const current = active[index];
    if (previous.maxAge === null || current.minAge <= previous.maxAge) {
      errors.push(`Age ranges overlap: ${previous.key} and ${current.key}.`);
    }
  }
  return errors;
}

export function resolveServicePrice(input: {
  age: number;
  branchId: string;
  basePrice: number;
  categories: AgeCategory[];
  variants: ServicePriceVariant[];
  today?: string;
}): ResolvedServicePrice | null {
  const category = resolveAgeCategory(input.age, input.categories);
  if (!category || !Number.isSafeInteger(input.basePrice) || input.basePrice < 0) return null;
  const today = input.today ?? new Date().toISOString().slice(0, 10);
  const eligible = input.variants.filter((variant) =>
    variant.active && variant.categoryId === category.id && variant.price >= 0 &&
    Number.isSafeInteger(variant.price) && variant.startsOn <= today &&
    (variant.endsOn === null || variant.endsOn >= today) &&
    (variant.branchId === null || variant.branchId === input.branchId)
  );
  eligible.sort((a, b) => {
    if (a.branchId === input.branchId && b.branchId === null) return -1;
    if (a.branchId === null && b.branchId === input.branchId) return 1;
    return b.startsOn.localeCompare(a.startsOn);
  });
  const selected = eligible[0];
  if (selected) {
    return {
      price: selected.price,
      category,
      source: selected.branchId === null ? 'salon_variant' : 'branch_variant'
    };
  }
  // Backward-compatible fallback is adult-only. Never silently charge a child the adult price.
  if (category.key === 'adult') return { price: input.basePrice, category, source: 'adult_base' };
  return null;
}
